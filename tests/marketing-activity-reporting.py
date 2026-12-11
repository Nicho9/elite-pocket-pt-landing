"""Run only against an empty, explicitly named local test database; always roll back."""
import argparse
from pathlib import Path
import re
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('--socket', required=True)
parser.add_argument('--port', required=True, type=int)
parser.add_argument('--database', required=True)
parser.add_argument('--psql', default='/opt/homebrew/opt/postgresql@17/bin/psql')
args = parser.parse_args()
assert Path(args.socket).is_absolute() and Path(args.socket).is_dir(), 'Local Unix socket directory required'
assert args.database.startswith('eppt_d2_'), 'Dedicated eppt_d2_ test database required'
root = Path(__file__).resolve().parents[1]
proposal = (root / 'docs/sql/marketing-activity-reporting.proposed.sql').read_text()
assert len(re.findall(r'^BEGIN;$', proposal, re.M)) == len(re.findall(r'^COMMIT;$', proposal, re.M)) == 1
body = re.sub(r'^(BEGIN|COMMIT);$', '', proposal, flags=re.M)
fixture = Path(__file__).with_suffix('.sql').read_text().replace('-- PROPOSAL_INSERTION_POINT', body)
command = [args.psql, '-X', '-v', 'ON_ERROR_STOP=1', '-h', args.socket, '-p', str(args.port), '-U', 'postgres', '-d', args.database]
subprocess.run(command, input='BEGIN;\n'+fixture+'\nROLLBACK;\n', text=True, check=True)
result = subprocess.check_output(command + ['-Atc', "SELECT count(*) FROM pg_proc WHERE proname IN ('marketing_webinar_activity_v1','marketing_consultation_activity_v1','marketing_historical_payments_v1')"], text=True).strip()
assert result == '0', 'Proposed functions unexpectedly retained after rollback'
print('PASS: all three proposed functions executed read-only as service_role; rollback left no proposed functions installed')
