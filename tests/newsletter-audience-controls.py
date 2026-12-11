#!/usr/bin/env python3
"""Disposable PostgreSQL + local Next/Chromium acceptance. Never reads env files.
Requires the sibling backend's existing newsletter fixture/migrations and host Playwright.
Usage: python3 tests/newsletter-audience-controls.py [--browser] [--regressions]
"""
import datetime as dt
import functools
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import runpy
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
BACKEND = Path(os.environ.get('NEWSLETTER_BACKEND', ROOT.parent / 'elite-pocket-pt-backend'))
OUT = ROOT / 'output/newsletter-audience-review'
PROPOSAL = ROOT / 'docs/sql/newsletter-audience-controls.proposed.sql'
spec = importlib.util.spec_from_file_location('delivery_fixture', BACKEND / 'supabase/tests/newsletter_delivery/run_tests.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
OUT.mkdir(parents=True, exist_ok=True)
results = []

def build_inputs():
    return sorted([p for p in (ROOT/'src').rglob('*') if p.is_file()]+[ROOT/name for name in ['package.json','package-lock.json','next.config.ts','tsconfig.json','postcss.config.mjs','public/fonts/Geist-Regular.ttf']])

def build_hash():
    return hashlib.sha256(b''.join(str(p.relative_to(ROOT)).encode()+p.read_bytes() for p in build_inputs())).hexdigest()

def check(name, assertion):
    assertion()
    results.append(name)
    print('PASS', name, flush=True)

def setup(db):
    db.sql(base.MIGRATION.read_text())
    db.sql('''ALTER TABLE email_list_signup ADD COLUMN created_date timestamptz, ADD COLUMN updated_date timestamptz DEFAULT now();
    CREATE TABLE public."User"(id uuid PRIMARY KEY,email text,full_name text,role text DEFAULT 'user',subscription_status text,subscription_tier text,subscription_end_date timestamptz,onboarding_completed boolean DEFAULT true,created_date timestamptz DEFAULT now(),partnership_program text DEFAULT 'none',is_lifting_zone_member boolean DEFAULT false);
    CREATE SCHEMA commercial_reporting;
    CREATE TABLE commercial_reporting.current(lineage_key text PRIMARY KEY,user_id uuid,environment text,body jsonb,updated_at timestamptz DEFAULT now());
    CREATE OR REPLACE VIEW newsletter_audience_v1 AS SELECT lower(btrim(s.email)) email,max(s.name) newsletter_name,max(u.full_name) app_full_name,
    CASE WHEN max(u.role)='admin' THEN 'admin' WHEN max(u.id::text) IS NULL THEN 'lead_only' WHEN max(u.subscription_status)='active' THEN 'active_member' ELSE 'app_user_no_clear_membership' END audience_segment,
    array_agg(DISTINCT s.source) newsletter_sources,bool_or(u.id IS NOT NULL) has_app_account,max(u.subscription_status) subscription_status,max(u.subscription_tier) subscription_tier,bool_or(u.onboarding_completed) onboarding_completed,bool_or(coalesce(s.is_active,true)) newsletter_active
    FROM email_list_signup s LEFT JOIN "User" u ON lower(btrim(u.email))=lower(btrim(s.email)) GROUP BY lower(btrim(s.email));
    INSERT INTO email_list_signup(email,name,source,is_active,created_date)
    SELECT 'person'||lpad(n::text,3,'0')||'@example.test',CASE WHEN n%13=0 THEN '  ' ELSE 'Person '||lpad((131-n)::text,3,'0') END,
    CASE WHEN n%2=0 THEN 'instagram' ELSE 'manual_import' END,n%19<>0,
    CASE WHEN n%17=0 THEN NULL ELSE '2026-12-11T00:00:00+04'::timestamptz-(n%40)*interval '1 day'+n*interval '1 second' END FROM generate_series(1,130)n;
    INSERT INTO "User"(id,email,role,subscription_status) SELECT md5(n::text)::uuid,'person'||lpad(n::text,3,'0')||'@example.test',CASE WHEN n%29=0 THEN 'admin' ELSE 'user' END,CASE WHEN n%31=0 THEN 'testing' ELSE 'active' END FROM generate_series(1,130)n;
    INSERT INTO newsletter_delivery.suppressions(email,reason) SELECT 'person'||lpad(n::text,3,'0')||'@example.test','complained' FROM generate_series(1,130)n WHERE n%23=0;
    INSERT INTO email_list_signup(email,name,source,created_date) VALUES
    ('edge-before@example.test','Boundary before','boundary','2026-12-10T19:59:59.999999Z'),
    ('edge-start@example.test','Boundary start','boundary','2026-12-10T20:00:00Z'),
    ('edge-end@example.test','Boundary end','boundary','2026-12-11T19:59:59.999999Z'),
    ('edge-after@example.test','Boundary after','boundary','2026-12-11T20:00:00Z'),
    ('tie-a@example.test','  Alex  ','tie','2026-12-01T00:00:00Z'),
    ('tie-b@example.test','alex','tie','2026-12-01T04:00:00+04'),
    ('missing@example.test',NULL,'missing',NULL),
    ('original@example.test','Original signup','original','2020-01-01T00:00:00Z'),
    (' ORIGINAL@EXAMPLE.TEST ','Original signup','original','2026-12-11T00:00:00Z');
    ''')
    commercial = (BACKEND / 'supabase/migrations/20261203150000_commercial_subscription_contracts.sql').read_text()
    start = commercial.index('CREATE FUNCTION public.commercial_subscription_report_v1(')
    db.sql(commercial[start:commercial.index('CREATE FUNCTION public.commercial_events_v1(', start)])
    for n in range(2, 131, 2):
        body = {'schema_version':1,'verification':'verified','environment':'Production','provider':'stripe','lineage_key':str(n).zfill(64),'user_id':db.sql(f"SELECT md5('{n}')::uuid"),'kind':'full_price','payment_status':'paid','period_end':'2099-01-01T00:00:00Z','provider_access_active':True,'paying':True,'transaction_refunded':False,'auto_renew':True}
        db.sql(f"INSERT INTO commercial_reporting.current VALUES({base.lit(body['lineage_key'])},{base.lit(body['user_id'])},'Production',{base.lit(body)}::jsonb,now())")
    db.sql((BACKEND / 'supabase/migrations/20261205130000_newsletter_audience_management.sql').read_text())


def browser(db):
    calls = []
    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_): pass
        def reply(self, data, status=200):
            raw = json.dumps(data).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        def do_GET(self):
            if self.path == '/auth/v1/user' and self.headers.get('Authorization','').endswith('.fixture'):
                return self.reply({'id':'00000000-0000-4000-8000-000000000001','email':'admin@example.test','aud':'authenticated','role':'authenticated'})
            if self.path.startswith('/rest/v1/User?'): return self.reply({'role':'admin'})
            self.reply({'error':'Unsupported synthetic auth operation'}, 401)
        def do_POST(self):
            payload = json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))))
            assert self.headers.get('Authorization') == 'Bearer synthetic-service-role'
            calls.append({'path':self.path,'payload':payload})
            if self.path == '/rest/v1/rpc/newsletter_directory_v1':
                return self.reply(json.loads(db.sql('SET ROLE service_role;SELECT public.newsletter_directory_v1('+base.lit(payload['p'])+'::jsonb)')))
            if self.path == '/rest/v1/rpc/newsletter_save_audience_v1':
                return self.reply(db.sql('SET ROLE service_role;SELECT public.newsletter_save_audience_v1('+base.lit(payload['p_filters'])+'::jsonb)'))
            raise AssertionError('Unexpected RPC: '+self.path)
    server = http.server.ThreadingHTTPServer(('127.0.0.1',0), Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with socket.socket() as free:
        free.bind(('127.0.0.1',0))
        port = free.getsockname()[1]
    env = {**base.ENV,'SB_URL':f'http://127.0.0.1:{server.server_port}','SB_ANON_KEY':'synthetic-anon','SB_SERVICE_ROLE_KEY':'synthetic-service-role','NEXT_PUBLIC_SUPABASE_URL':'https://newsletter-fixture.supabase.co','NEXT_PUBLIC_SUPABASE_ANON_KEY':'synthetic-anon','NEXT_TELEMETRY_DISABLED':'1','PORTAL_BASE_URL':f'http://127.0.0.1:{port}','NEWSLETTER_OUTPUT':str(OUT),'PLAYWRIGHT_MODULE':str(Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),'CHROME_EXECUTABLE':'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}
    font = OUT / 'font-mock.cjs'
    font.write_text("module.exports=new Proxy({}, {get:(_,url)=>{const family=new URL(url).searchParams.get('family').split(':')[0];return `/* latin */\\n@font-face {font-family: '${family}';font-style: normal;font-weight: 100 900;src: url("+str(ROOT/'public/fonts/Geist-Regular.ttf')+") format('truetype');}`;}});")
    env['NEXT_FONT_GOOGLE_MOCKED_RESPONSES'] = str(font)
    web = None
    try:
        stamp=OUT/'build-source.sha256'
        fingerprint=build_hash()
        if '--reuse-build' in sys.argv and stamp.exists() and stamp.read_text()==fingerprint and (ROOT/'.next/BUILD_ID').exists():
            print('PASS reuse of unchanged verified production build', flush=True)
        else:
            with (OUT/'build.log').open('w') as log:
                subprocess.run(['node','node_modules/next/dist/bin/next','build','--webpack'],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=240)
            stamp.write_text(fingerprint)
            print('PASS isolated production build', flush=True)
        with (OUT/'server.log').open('w') as log:
            web = subprocess.Popen(['node','node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',str(port)],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
            for _ in range(100):
                if web.poll() is not None: raise RuntimeError('Local Next exited')
                try:
                    urllib.request.urlopen(env['PORTAL_BASE_URL']+'/login',timeout=2).close()
                    break
                except OSError: time.sleep(.2)
            with (OUT/'browser.log').open('w') as browser_log:
                subprocess.run(['node','tests/newsletter-audience-controls.browser.cjs'],cwd=ROOT,env=env,stdout=browser_log,stderr=subprocess.STDOUT,check=True,timeout=240)
            print('PASS real Next + PostgreSQL browser acceptance', flush=True)
    finally:
        if web and web.poll() is None:
            os.killpg(web.pid,signal.SIGTERM)
            web.wait(timeout=15)
        server.shutdown()
        (OUT/'local-rpc-calls.json').write_text(json.dumps(calls,indent=2))

with base.DB() as db:
    setup(db)
    protected_sql = "SELECT jsonb_agg(jsonb_build_object('oid',p.oid,'definition',pg_get_functiondef(p.oid),'acl',p.proacl) ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('newsletter_delivery','public') AND p.prokind='f' AND p.proname NOT IN('validate_filters','matches_filters','newsletter_directory_v1')"
    protected, controls = db.sql(protected_sql), db.sql('SELECT to_jsonb(c) FROM newsletter_delivery.control c')
    db.sql(PROPOSAL.read_text())
    check('only the three proposed selection functions change; eligibility, reporting, delivery and controls unchanged', lambda: (base.eq(db.sql(protected_sql),protected),base.eq(db.sql('SELECT to_jsonb(c) FROM newsletter_delivery.control c'),controls)))
    def directory(filters=None, sort='date_newest', offset=0):
        return json.loads(db.sql('SET ROLE service_role;SELECT public.newsletter_directory_v1('+base.lit({'filters':filters or {},'sort':sort,'offset':offset})+'::jsonb)'))
    contacts = json.loads(db.sql("SELECT jsonb_agg(r) FROM newsletter_delivery.contact_rows() r"))
    (OUT/'contacts.json').write_text(json.dumps(contacts,indent=2))
    def stamp(row): return dt.datetime.fromisoformat(row['registeredAt']) if row['registeredAt'] else None
    def expected_order(rows, sort):
        def compare(a,b):
            av,bv = (stamp(a),stamp(b)) if sort.startswith('date_') else ((a['name'] or '').strip().lower() or None,(b['name'] or '').strip().lower() or None)
            if av is None or bv is None: order = (av is None)-(bv is None)
            else: order = ((av>bv)-(av<bv))*(-1 if sort in ('date_newest','name_desc') else 1)
            return order or ((a['email']>b['email'])-(a['email']<b['email']))
        return sorted(rows,key=functools.cmp_to_key(compare))
    for sort in ['date_newest','date_oldest','name_asc','name_desc']:
        actual = [r for offset in range(0,len(contacts),50) for r in directory(sort=sort,offset=offset)['rows']]
        check(sort+' orders the entire 138-contact audience across three non-overlapping pages, missing values last', lambda: (base.eq([r['email']for r in actual],[r['email']for r in expected_order(contacts,sort)]),base.eq(len({r['email']for r in actual}),len(contacts))))
        check(sort+' gives identical names/dates a stable email tie-breaker', lambda: base.eq([r['email'] for r in directory({'source':'tie'},sort)['rows']],['tie-a@example.test','tie-b@example.test']))
    ranges = [('All time',None,None),('Today','2026-12-11','2026-12-11'),('Yesterday','2026-12-10','2026-12-10'),('Last 7 days','2026-12-05','2026-12-11'),('Last 30 days','2026-11-12','2026-12-11'),('Custom date range','2026-11-20','2026-12-10')]
    for name,start,end in ranges:
        filters = {'registeredFrom':start,'registeredThrough':end} if start else {}
        lower = dt.datetime.fromisoformat(start+'T00:00:00+04:00') if start else None
        upper = dt.datetime.fromisoformat(end+'T00:00:00+04:00')+dt.timedelta(days=1) if end else None
        expected = [r for r in contacts if not lower or (stamp(r) and lower<=stamp(r)<upper)]
        pages = [r for offset in range(0,max(1,len(expected)),50) for r in directory(filters,offset=offset)['rows']]
        check(name+' counts, eligibility and full-page membership',lambda:(base.eq(directory(filters)['filteredCount'],len(expected)),base.eq(directory(filters)['eligibleCount'],sum(r['eligible']for r in expected)),base.eq([r['email']for r in pages],[r['email']for r in expected_order(expected,'date_newest')])) )
    day={'registeredFrom':'2026-12-11','registeredThrough':'2026-12-11'}
    check('Dubai midnight is inclusive at start, exclusive next midnight, with final-day microseconds retained', lambda:base.eq([r['email']for r in directory({**day,'source':'boundary'},'date_oldest')['rows']],['edge-start@example.test','edge-end@example.test']))
    for zone in ['UTC','America/Los_Angeles']:
        check('Dubai range ignores database session timezone '+zone,lambda:base.eq([r['email'] for r in json.loads(db.sql('SET TIME ZONE '+base.lit(zone)+'; SELECT public.newsletter_directory_v1('+base.lit({'filters':{**day,'source':'boundary'},'sort':'date_oldest'})+'::jsonb)'))['rows']],['edge-start@example.test','edge-end@example.test']))
    check('first registration wins over duplicate signup and last modification',lambda:(base.eq(stamp(directory({'search':'original@example.test'})['rows'][0]),dt.datetime.fromisoformat('2020-01-01T00:00:00+00:00')),base.eq(directory({**day,'search':'original@example.test'})['filteredCount'],0)))
    combined={'search':'Person','source':'instagram','membership':'active_member','commercial':'paying','status':'eligible','registeredFrom':'2026-11-12','registeredThrough':'2026-12-11'}
    expected=[r for r in contacts if r['email'].startswith('person') and 'instagram'in r['newsletterSources'] and r['audienceSegment']=='active_member' and 'paying'in r['commercial'] and r['eligible'] and stamp(r) and dt.datetime.fromisoformat('2026-11-12T00:00:00+04:00')<=stamp(r)<dt.datetime.fromisoformat('2026-12-12T00:00:00+04:00')]
    check('all five existing filters AND registration range preserve eligible recipient counts',lambda:base.eq(directory(combined)['eligibleCount'],len(expected)))
    segment = db.sql('SET ROLE service_role;SELECT public.newsletter_save_audience_v1('+base.lit(combined)+'::jsonb)')
    draft = db.draft()
    db.sql('UPDATE marketing_email_draft SET target_audience='+base.lit([segment])+"::jsonb WHERE id="+base.lit(draft['id']))
    preview=db.rpc('preview',{'draft_id':draft['id']})
    check('saved date selection reopens exactly and existing campaign preview excludes suppressed, unsubscribed and internal contacts',lambda:(base.eq(preview['total'],len(expected)),base.eq(sorted(r['email']for r in preview['recipients']),sorted(r['email']for r in expected)),base.eq(json.loads(db.sql('SELECT public.newsletter_directory_v1('+base.lit({'audience':segment})+'::jsonb)'))['filters'],combined)))
    check('creating a saved audience/draft never queues campaign deliveries',lambda:base.eq(db.sql('SELECT count(*) FROM newsletter_delivery.deliveries'),'0'))
    for role in ['anon','authenticated']:
        check(role+' cannot read the directory or save audience filters',lambda: (db.sql('SET ROLE '+role+';SELECT public.newsletter_directory_v1()',expect='permission denied'),db.sql('SET ROLE '+role+";SELECT public.newsletter_save_audience_v1('{}')",expect='permission denied')))
    for f in [{'registeredFrom':'2026-12-11'},{'registeredFrom':'2026-12-12','registeredThrough':'2026-12-11'},{'registeredFrom':'2026-02-30','registeredThrough':'2026-03-01'},{'registeredFrom':'','registeredThrough':''}]:
        db.sql('SELECT public.newsletter_directory_v1('+base.lit({'filters':f})+'::jsonb)',expect='invalid_registration_range')
    check('invalid ranges and sort fail closed in SQL',lambda:db.sql('SELECT public.newsletter_directory_v1(\'{"sort":"random"}\')',expect='invalid_audience_sort'))
    if '--browser' in sys.argv: browser(db)

if '--regressions' in sys.argv:
    # Run the backend's unchanged baseline acceptance with the proposal installed in
    # each disposable fixture. No backend files or shared database are modified.
    original = Path.read_text
    def candidate_read(path,*args,**kwargs):
        content=original(path,*args,**kwargs)
        return content+'\n'+original(PROPOSAL) if path.name=='20261205130000_newsletter_audience_management.sql' else content
    Path.read_text=candidate_read
    try: runpy.run_path(str(BACKEND/'supabase/tests/newsletter_audience/run_tests.py'),run_name='__main__')
    finally: Path.read_text=original
(OUT/'database-results.json').write_text(json.dumps({'passed':results,'productionConnections':0,'realEmails':0},indent=2))
print(json.dumps({'focusedDatabaseChecks':len(results),'productionConnections':0,'realEmails':0}),flush=True)
