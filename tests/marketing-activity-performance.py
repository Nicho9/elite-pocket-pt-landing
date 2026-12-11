"""Local-only benchmark of the proposed functions; all database work rolls back.

Fixtures reproduce the saved aggregate production profile, not customer records.
A second workload multiplies it 100 times and adds saved webinar progress.
First-call measurements use a fresh backend; fixture loading has warmed pages.
This does not claim cold OS caches or production hardware equivalence.
"""
import argparse
from collections import Counter
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import re
import statistics
import subprocess
import uuid

ROOT = Path(__file__).resolve().parents[1]
FUNCTIONS = {'webinars': 'marketing_webinar_activity_v1', 'consultations': 'marketing_consultation_activity_v1', 'payments': 'marketing_historical_payments_v1'}
TABLES = {'auth_users': 'auth.users', 'app_users': 'public."User"', 'exclusions': 'marketing_attribution.reporting_exclusions', 'signups': 'public.email_list_signup', 'webinars': 'public.vip_webinars', 'progress': 'public.vip_webinar_user_progress', 'clients': 'consultation.clients', 'appointments': 'consultation.appointments', 'assessments': 'consultation.assessments', 'reports': 'consultation.reports', 'deliveries': 'consultation.deliveries', 'delivery_events': 'consultation.delivery_events', 'current': 'commercial_reporting.current', 'transactions': 'commercial_reporting.transactions'}
parser = argparse.ArgumentParser()
parser.add_argument('--socket', required=True)
parser.add_argument('--port', type=int, required=True)
parser.add_argument('--database', required=True)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--psql', default='/opt/homebrew/opt/postgresql@17/bin/psql')
args = parser.parse_args()
assert Path(args.socket).is_absolute() and Path(args.socket).is_dir(), 'Local Unix socket required'
assert args.database.startswith('eppt_d2_'), 'Dedicated local test database required'
profile = json.loads((ROOT / 'tests/marketing-activity-scale-profile.json').read_text())
proposal = (ROOT / 'docs/sql/marketing-activity-reporting.proposed.sql').read_text()
assert len(re.findall(r'^BEGIN;$', proposal, re.M)) == len(re.findall(r'^COMMIT;$', proposal, re.M)) == 1
function_sql = re.sub(r'^(BEGIN|COMMIT);$', '', proposal, flags=re.M)
schema = (ROOT / 'tests/marketing-activity-reporting.sql').read_text().split('INSERT INTO auth.users SELECT')[0]
command = [args.psql, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-h', args.socket, '-p', str(args.port), '-U', 'postgres', '-d', args.database]


def quote(value):
    if value is None:
        return 'NULL'
    if isinstance(value, bool):
        return 'true' if value else 'false'
    return "'" + str(value).replace("'", "''") + "'"


def uid(n):
    return str(uuid.UUID(int=n))


def insert(table, rows):
    return '\n'.join('INSERT INTO ' + table + ' VALUES ' + ','.join('(' + ','.join(map(quote, row)) + ')' for row in rows[i:i+1000]) + ';' for i in range(0, len(rows), 1000))


def partition_counts(capacities, records, users):
    """Assign whole synthetic users to a bucket, preserving both histograms."""
    keys = sorted(capacities, reverse=True)
    def choose(pos, remaining, people):
        if pos == len(keys):
            return [] if remaining == people == 0 else None
        count = keys[pos]
        for take in range(min(capacities[count], people, remaining // count), -1, -1):
            rest = choose(pos + 1, remaining - take * count, people - take)
            if rest is not None:
                return [count] * take + rest
        return None
    found = choose(0, records, users)
    assert found is not None, 'Profile cardinalities need a revised synthetic assignment'
    capacities.subtract(found)
    return found


def amounts(bucket):
    n = bucket['records']
    total, low, high = map(Decimal, (bucket['amount_sum'], bucket['amount_min'], bucket['amount_max']))
    if n == 1:
        values = [total]
    elif n == 2:
        values = [low, high]
    else:
        middle = ((total - low - high) / (n - 2)).quantize(Decimal('0.000000001'))
        values = [low, high] + [middle] * (n - 3)
        values.append(total - sum(values))
    assert sum(values) == total and min(values) == low and max(values) == high
    return values


# Verify the independent read-only ledger aggregate still matches the accepted snapshot.
accepted = {r['currency']: (r['transactions'], Decimal(r['verified_transaction_value']), r['transactions_marked_refunded']) for r in profile['accepted_payments']}
observed = {r['currency']: (r['transactions'], Decimal(r['value']), r['refunded_transactions']) for r in profile['eligible_payments']}
assert accepted == observed, 'Production ledger differs from the accepted figures; review before benchmarking'
assert profile['accounts'] == {'eligible': 99, 'missing_auth': 8, 'non_customer_role': 1}
assert profile['table_counts']['progress'] == 0 and profile['table_counts']['exclusions'] == 0
capacities = Counter({r['n']: r['users'] for r in profile['transaction_user_cardinality']})
assigned = []
next_user = 1
for bucket in sorted(profile['ledger_buckets'], key=lambda b: (b['users'] != 1, -b['records'])):
    assert bucket['eligibility'] == 'eligible' and bucket['money_status'] == 'verified'
    distribution = partition_counts(capacities, bucket['records'], bucket['users'])
    users = []
    for n in distribution:
        users.extend([next_user] * n)
        next_user += 1
    assigned.extend((bucket, user, amount) for user, amount in zip(users, amounts(bucket)))
assert not +capacities and len(assigned) == profile['table_counts']['transactions']


def fixture(scale):
    rows = {table: [] for table in TABLES.values()}
    slugs = ['an-introduction-to-performance-nutrition', 'post-workout-nutrition', 'insulin-resistance-what-it-is-and-what-does-it-affect']
    for n, slug in enumerate(slugs, 1):
        rows['public.vip_webinars'].append((uid(n), slug, 'Synthetic webinar ' + str(n), 'vip' if n == 3 else 'free', True))
    for batch in range(scale):
        offset = batch * 1000
        for n in range(1, 109):
            rows['public."User"'].append((uid(offset+n), f'synthetic-{offset+n}@example.invalid', 'admin' if n == 100 else 'user', '2026-02-01'))
        for n in list(range(1, 101)) + [109, 110, 111]:
            rows['auth.users'].append((uid(offset+n), None, False))
        counter = 0
        for group in profile['signup_sources']:
            for n in range(group['n']):
                counter += 1
                email = f'synthetic-{offset+n+1}@example.invalid' if group['source'] == 'app_signup' else f'signup-{batch}-{counter}@example.invalid'
                rows['public.email_list_signup'].append((uid(offset+counter), email, group['source'], '2026-01-01'))
        for n in range(1, 13):
            email = f'synthetic-{offset+n}@example.invalid' if n <= 6 else f'guest-{batch}-{n}@example.invalid'
            rows['consultation.clients'].append((uid(offset+n), email, '2026-01-01'))
        for n in range(1, 12):
            rows['consultation.appointments'].append((uid(offset+n), uid(offset+n), 'scheduled', '2026-01-03'))
            rows['consultation.assessments'].append((uid(offset+n), uid(offset+n), '2026-01-03'))
        for n in range(1, 16):
            rows['consultation.reports'].append((uid(offset+n), uid(offset+(n-1)%12+1), '2026-01-04' if n <= 14 else None, '2026-01-03'))
        for n in range(1, 15):
            rows['consultation.deliveries'].append((uid(offset+n), uid(offset+n), 'delivered', f'synthetic-provider-{batch}-{n}'))
            for e in range(5):
                rows['consultation.delivery_events'].append((uid(offset+(n-1)*5+e+1), uid(offset+n), 'delivered' if e == 4 else 'accepted', f'synthetic-provider-{batch}-{n}'))
        for n in range(1, 29):
            rows['commercial_reporting.current'].append((uid(offset+n), 'Production', json.dumps({'paying': n <= 5 or 7 <= n <= 16, 'period_end': '2099-01-01T00:00:00Z'})))
        for n, (bucket, user, amount) in enumerate(assigned, 1):
            money = {'status': bucket['money_status'], 'currency': bucket['currency'], 'amount': str(amount), 'basis': 'verified_provider_transaction', 'reason': None}
            rows['commercial_reporting.transactions'].append((f'synthetic-lineage-{batch}-{user}', f'synthetic-transaction-{batch}-{n}', uid(offset+user), bucket['environment'], bucket['kind'], json.dumps(money), bucket['refunded'], '2026-12-10T08:00:00Z'))
        if scale > 1:
            for n in range(1, 4):
                rows['public.vip_webinar_user_progress'].append((uid(offset+n), uid(offset+n), uid(1 if n <= 2 else 2), n == 1, '2026-01-01', '2026-01-02', '2026-01-02' if n == 1 else None))
    counts = {key: len(rows[table]) for key, table in TABLES.items()}
    expected = {key: value * scale for key, value in profile['table_counts'].items()}
    expected['webinars'] = 3
    expected['progress'] = 0 if scale == 1 else 3 * scale
    assert counts == expected, (counts, expected)
    return '\n'.join(insert(table, values) for table, values in rows.items()), counts


def captured(name, sql):
    return f'\\echo __START_{name}__\n{sql}\n\\echo __END_{name}__\n'


def parse(text, name):
    return json.loads(text.split(f'__START_{name}__\n', 1)[1].split(f'__END_{name}__', 1)[0].strip())


results = {'proposal_sha256': hashlib.sha256(proposal.encode()).hexdigest(), 'production_profile_as_of': profile['as_of'], 'measurement_note': 'EXPLAIN ANALYZE function calls execute as service_role with statement_timeout=8s. First execution in a fresh backend after fixture loading; database pages are warm. Five additional warm executions. SQL body plans collected separately as owner. No claim of cold OS caches or production hardware equivalence.', 'accepted_ledger_reconciliation': 'All currency counts, exact values and refund counts equal the independently read production ledger aggregate.', 'workloads': []}
for scale in [1, 100]:
    fixture_sql, counts = fixture(scale)
    sql = 'BEGIN;\n' + schema + fixture_sql + '\n' + function_sql
    sql += '\n' + '\n'.join('ANALYZE ' + table + ';' for table in TABLES.values())
    sql += "\nSET LOCAL statement_timeout='8s';\nSET TRANSACTION READ ONLY;\nSET LOCAL ROLE service_role;\n"
    sql += captured('settings', "SELECT json_build_object('version',version(),'statement_timeout',current_setting('statement_timeout'),'work_mem',current_setting('work_mem'),'shared_buffers',current_setting('shared_buffers'),'jit',current_setting('jit'),'role',current_user,'read_only',current_setting('transaction_read_only'));" )
    for section, function in FUNCTIONS.items():
        for repeat in range(6):
            sql += captured(f'{section}_{repeat}', f'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT public.{function}();')
        sql += captured(section + '_result', f'SELECT public.{function}();')
    sql += '\nRESET ROLE;\n'
    for section in FUNCTIONS:
        body = proposal.split('$' + section + '$')[1].strip().rstrip(';')
        sql += captured(section + '_body', 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + body + ';')
    sql += '\nROLLBACK;\n'
    completed = subprocess.run(command, input=sql, text=True, capture_output=True, check=True, timeout=120)
    settings = parse(completed.stdout, 'settings')
    assert settings['statement_timeout'] == '8s' and settings['role'] == 'service_role' and settings['read_only'] == 'on'
    workload = {'scale': scale, 'table_rows': counts, 'settings': settings, 'functions': {}}
    for section in FUNCTIONS:
        plans = [parse(completed.stdout, f'{section}_{i}')[0] for i in range(6)]
        timings = [plan['Execution Time'] for plan in plans]
        assert max(timings) < 2000, (section, timings)
        body = parse(completed.stdout, section + '_body')[0]
        result = parse(completed.stdout, section + '_result')
        workload['functions'][section] = {'first_execution_ms': timings[0], 'warm_execution_ms': timings[1:], 'warm_median_ms': statistics.median(timings[1:]), 'max_ms': max(timings), 'function_call_plans': plans, 'body_plan': body, 'result': result}
    consultation = workload['functions']['consultations']['result']
    assert [consultation[k] for k in ['clients','appointments','assessments','reports_approved','reports_released','reports_delivered','subsequent_app_registrations','subsequent_registrations_currently_paying']] == [n * scale for n in [12,11,11,15,14,14,6,5]]
    payments = workload['functions']['payments']['result']
    actual = {r['currency']: (r['transactions'], Decimal(r['verified_transaction_value']), r['transactions_marked_refunded']) for r in payments['currencies']}
    assert actual == {currency: (n * scale, value * scale, refunded * scale) for currency, (n, value, refunded) in accepted.items()}
    assert payments['verified_payment_transactions'] == 50 * scale and payments['non_payment_transactions'] == scale
    assert payments['unavailable_value_transactions'] == payments['zero_value_transactions'] == 0
    webinars = workload['functions']['webinars']['result']['webinars']
    assert len(webinars) == len({w['id'] for w in webinars}) == 3
    intro = next(w for w in webinars if w['slug'] == 'an-introduction-to-performance-nutrition')
    assert intro['recorded_registrations'] == intro['identifiable_registrants'] == 9 * scale
    assert intro['server_participants'] == (0 if scale == 1 else 2 * scale)
    assert intro['server_completions'] == (0 if scale == 1 else scale)
    assert all(w['recorded_registrations'] is None for w in webinars if w != intro)
    results['workloads'].append(workload)
    print(json.dumps({'scale': scale, 'rows': counts, 'milliseconds': {k: {f: v[f] for f in ['first_execution_ms','warm_median_ms','max_ms']} for k,v in workload['functions'].items()}}), flush=True)
remaining = subprocess.check_output(command + ['-c', "SELECT count(*) FROM pg_proc WHERE proname IN ('marketing_webinar_activity_v1','marketing_consultation_activity_v1','marketing_historical_payments_v1')"], text=True).strip()
assert remaining == '0', 'Proposed functions unexpectedly retained'
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(results, indent=2) + '\n')
print('PASS: both workloads meet the 2-second target; accepted currency totals match; all local changes rolled back')
