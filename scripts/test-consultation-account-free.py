#!/usr/bin/env python3
"""Real consultation SQL + local Next application + fictional Auth HTTP adapter.
No production URL, DSN or environment configuration is used. Provider endpoints are localhost mocks.
"""
import base64
import http.server
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import urllib.parse
import uuid

ROOT=Path(__file__).resolve().parents[1]
TEST_ROOT=ROOT/'tests'
BACKEND=ROOT.parent/'elite-pocket-pt-backend'
sys.path.insert(0,str(BACKEND/'supabase/tests/consultation_account_free'))
sys.path.insert(0,str(ROOT/'scripts'))
PG=Path('/opt/homebrew/opt/postgresql@17/bin')
MIGRATION=ROOT.parent/'elite-pocket-pt-backend/supabase/migrations/20261128120000_consultation_foundation.sql'
ENV={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LOGNAME','TMPDIR','SHELL','LANG','LC_ALL','TERM')}
ENV['PYTHONDONTWRITEBYTECODE']='1'
sys.dont_write_bytecode=True
USERS={
 'owner@example.test':'10000000-0000-4000-8000-000000000001',
 'alex@example.test':'10000000-0000-4000-8000-000000000002',
 'other@example.test':'10000000-0000-4000-8000-000000000003',
}
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
def literal(value):
 if value is None:return 'NULL'
 if isinstance(value,bool):return 'true' if value else 'false'
 if isinstance(value,(int,float)):return str(value)
 if isinstance(value,(dict,list)):value=json.dumps(value,separators=(',',':'))
 return "'"+str(value).replace("'","''")+"'"
def jwt(uid):
 def encode(value):return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip('=')
 return encode({'alg':'HS256','typ':'JWT'})+'.'+encode({'sub':uid,'aud':'authenticated','role':'authenticated','exp':int(time.time())+21600})+'.synthetic-signature'

def main():
 registration_mode=False
 with tempfile.TemporaryDirectory(prefix='ept-consult-',dir='/private/tmp') as folder:
  temp=Path(folder);data=temp/'pg';sock=temp/'socket';sock.mkdir();app=temp/'app';app.mkdir()
  pg_started=False;next_process=None;httpd=None;unexpected=[];objects={};mail_calls=[];emails={};mail_mode={'next':'ok'};storage_mode={'next':'ok'}
  try:
   subprocess.run([str(PG/'initdb'),'-D',str(data),'--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8'],check=True,stdout=subprocess.DEVNULL,env=ENV)
   subprocess.run([str(PG/'pg_ctl'),'-D',str(data),'-l',str(temp/'postgres.log'),'-o',f"-h '' -k {sock} -p 55484 -c fsync=off",'-w','start'],check=True,stdout=subprocess.DEVNULL,env=ENV);pg_started=True
   psql=[str(PG/'psql'),'-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(sock),'-p','55484','-d','postgres']
   def sql(source,check=True):
    p=subprocess.run(psql,input=source,text=True,capture_output=True,env=ENV,timeout=20)
    if check and p.returncode:raise RuntimeError(p.stderr)
    return p
   sql("""CREATE ROLE postgres SUPERUSER NOLOGIN; CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
SET ROLE postgres; CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
""")
   sql('SET ROLE postgres;\n'+MIGRATION.read_text())
   sql("""SET ROLE postgres;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text NOT NULL,public boolean NOT NULL DEFAULT false,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text NOT NULL);
ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon,authenticated,service_role;
GRANT ALL ON storage.buckets,storage.objects TO anon,authenticated,service_role;
CREATE POLICY fixture_existing_buckets ON storage.buckets FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY fixture_existing_objects ON storage.objects FOR ALL USING (true) WITH CHECK (true);
INSERT INTO storage.buckets(id,name,public) VALUES ('unrelated-public','unrelated-public',true);
INSERT INTO storage.objects(bucket_id,name) VALUES ('unrelated-public','public-test.txt');
INSERT INTO storage.objects(bucket_id,name) VALUES (NULL,'unrelated-orphan-fixture.txt');
""")
   sql('SET ROLE postgres;\n'+(ROOT/'docs/sql/consultation-private-storage.sql').read_text())
   sql("SET ROLE postgres;INSERT INTO storage.objects(bucket_id,name) VALUES ('consultation-reports','policy-fixture.pdf');")
   for role in ['anon','authenticated']:
    assert sql(f"SET ROLE {role};SELECT count(*) FROM storage.objects WHERE bucket_id='consultation-reports';").stdout.strip()=='0'
    assert sql(f"SET ROLE {role};SELECT count(*) FROM storage.objects WHERE bucket_id='unrelated-public';").stdout.strip()=='1'
    assert sql(f"SET ROLE {role};SELECT count(*) FROM storage.objects WHERE bucket_id IS NULL;").stdout.strip()=='1'
    assert sql(f"SET ROLE {role};INSERT INTO storage.objects(bucket_id,name) VALUES('consultation-reports','forbidden');",False).returncode!=0
    assert sql(f"SET ROLE {role};UPDATE storage.buckets SET public=true WHERE id='consultation-reports' RETURNING id;").stdout.strip()==''
   print('PASS: exact private-storage SQL fences anonymous/authenticated access despite permissive legacy policies; unrelated bucket access preserved.',flush=True)
   for email,uid in USERS.items():sql(f"SET ROLE postgres;INSERT INTO auth.users VALUES({literal(uid)},{literal(email)},now());")
   sql(f"SET ROLE postgres;SELECT consultation.provision_admin({literal(USERS['owner@example.test'])},true);")
   tokens={jwt(uid):email for email,uid in USERS.items()}
   registration=None
   from consultation_account_free_fixture import install_and_test
   fixture_state=install_and_test(sql,literal,USERS['owner@example.test'],ROOT)
   if '--sql-only' in sys.argv:return
   def user(email):
    confirmed=None if registration and email in registration.unconfirmed else '2026-01-01T00:00:00Z'
    return {'id':USERS[email],'email':email,'aud':'authenticated','role':'authenticated','email_confirmed_at':confirmed,'confirmed_at':confirmed,'is_anonymous':False,'app_metadata':{},'user_metadata':{},'created_at':'2026-01-01T00:00:00Z'}
   class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args):
     if self.path.startswith('/rest/v1/rpc/consultation_resume') or self.path.startswith('/auth/v1/user'):
      print('Local mock request:',self.command,urllib.parse.urlsplit(self.path).path,args[1:] if len(args)>1 else '',flush=True)
    def reply(self,payload,status=200):
     raw=json.dumps(payload).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Access-Control-Allow-Origin','*');self.send_header('Access-Control-Allow-Headers','authorization,apikey,content-type,x-client-info,x-supabase-api-version,content-profile,accept-profile,prefer');self.send_header('Access-Control-Allow-Methods','GET,POST,PATCH,OPTIONS');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
    def do_OPTIONS(self):self.reply({})
    def do_GET(self):
     parsed=urllib.parse.urlsplit(self.path);route=parsed.path;token=self.headers.get('Authorization','').removeprefix('Bearer ')
     if registration:
      result=registration.handle('GET',self.path,{},token)
      if result is not None:self.reply(*result);return
     if route=='/test/mail-state':self.reply({'calls':mail_calls,'emails':list(emails.values())});return
     if route.startswith('/emails/') and token=='synthetic-resend':
      result=emails.get(route.rsplit('/',1)[1]);self.reply(result or {'message':'Not found'},200 if result else 404);return
     if route=='/storage/v1/bucket/consultation-reports' and token=='synthetic-service-role':self.reply({'id':'consultation-reports','name':'consultation-reports','public':False});return
     if route.startswith('/storage/v1/object/'):
      if token!='synthetic-service-role' or '/public/' in route:self.reply({'message':'Private storage'},403);return
      key=route.split('consultation-reports/',1)[-1];raw=objects.get(key)
      mode=storage_mode['next'];storage_mode['next']='ok'
      if mode=='missing':raw=None
      if mode=='corrupt' and raw:raw=raw[:-1]+bytes([raw[-1]^1])
      if raw is None:self.reply({'statusCode':'404','message':'Object not found','error':'not_found'},404);return
      self.send_response(200);self.send_header('Content-Type','application/pdf');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw);return
     if route=='/rest/v1/newsletter_audience_v1' and token=='synthetic-service-role':
      query=urllib.parse.parse_qs(parsed.query);assert query.get('select')==['newsletter_active'];self.reply([]);return
     if route=='/rest/v1/User':
      email=tokens.get(token)
      if not email:self.reply({'message':'Unauthorized'},401);return
      uid=USERS[email];params=urllib.parse.parse_qs(parsed.query)
      requested=params.get('id',[''])[0].removeprefix('eq.')
      if requested!=uid:self.reply([]);return
      rows=sql(f"BEGIN;SET LOCAL ROLE authenticated;SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL request.jwt.claim.sub={literal(uid)};SELECT coalesce(jsonb_agg(to_jsonb(u)),'[]') FROM public.\"User\" u WHERE id={literal(requested)};COMMIT;")
      self.reply(json.loads(rows.stdout.strip().splitlines()[-1]));return
     email=tokens.get(self.headers.get('Authorization','').removeprefix('Bearer '))
     if self.path=='/auth/v1/user' and email:self.reply(user(email));return
     unexpected.append(self.path);self.reply({'message':'Synthetic route unavailable'},404)
    def do_POST(self):
     raw=self.rfile.read(int(self.headers.get('Content-Length','0')));token=self.headers.get('Authorization','').removeprefix('Bearer ')
     if self.path.startswith('/storage/v1/object/consultation-reports/'):
      if token!='synthetic-service-role':self.reply({'message':'Private storage'},403);return
      key=self.path.split('consultation-reports/',1)[1]
      if not re.fullmatch(r'consultation/[a-f0-9-]{36}/approved.pdf',key):raise ValueError('Unexpected object key')
      if key in objects:self.reply({'statusCode':'409','message':'The resource already exists','error':'Duplicate'},409);return
      assert raw.startswith(b'%PDF-');objects[key]=raw;sql(f"SET ROLE service_role;INSERT INTO storage.objects(bucket_id,name) VALUES('consultation-reports',{literal(key)});")
      self.reply({'Key':'consultation-reports/'+key});return
     payload=json.loads(raw or '{}') or {}
     if self.path.startswith('/auth/v1/admin') or self.path.startswith('/auth/v1/signup') or self.path.startswith('/auth/v1/resend') or self.path.startswith('/auth/v1/verify'):
      unexpected.append(self.path);self.reply({'message':'Customer Auth forbidden'},403);return
     if registration:
      result=registration.handle('POST',self.path,payload,token)
      if result is not None:self.reply(*result);return
     if self.path=='/test/storage-control':storage_mode['next']=payload['mode'];self.reply({});return
     if self.path=='/test/mail-control':mail_mode['next']=payload['mode'];self.reply({});return
     if self.path=='/emails' and token=='synthetic-resend':
      key=self.headers.get('Idempotency-Key');assert key and key.startswith(('consultation/','consultation-invitation/'));mail_calls.append({'key':key,'payload':payload});mode=mail_mode['next'];mail_mode['next']='ok'
      if mode=='reject':self.reply({'name':'validation_error','statusCode':422,'message':'Synthetic rejection'},422);return
      existing=next((x for x in emails.values() if x['key']==key),None)
      if existing:self.reply({'id':existing['id']});return
      provider=str(uuid.uuid4());emails[provider]={**payload,'id':provider,'to':payload['to'] if isinstance(payload['to'],list) else [payload['to']],'key':key,'last_event':'delivered'}
      if mode=='unknown':self.reply({'name':'application_error','statusCode':500,'message':'Synthetic response lost after acceptance'},500);return
      self.reply({'id':provider});return
     if self.path.startswith('/auth/v1/token'):
      email=payload.get('email')
      password=registration.passwords.get(email,'synthetic-password') if registration else 'synthetic-password'
      if email not in USERS or payload.get('password')!=password or registration and email in registration.unconfirmed:self.reply({'message':'Synthetic login denied'},400);return
      access=next(t for t,e in tokens.items() if e==email);self.reply({'access_token':access,'refresh_token':'synthetic-refresh','expires_in':21600,'expires_at':int(time.time())+21600,'token_type':'bearer','user':user(email)});return
     if self.path.startswith('/auth/v1/logout'):self.reply({});return
     if not re.fullmatch(r'/rest/v1/rpc/(consultation_[a-z_]+_v1|get_my_date_of_birth|user_has_app_access)',self.path):unexpected.append(self.path);self.reply({'message':'Synthetic route unavailable'},404);return
     email=tokens.get(token);role='service_role' if token=='synthetic-service-role' else 'authenticated' if email else 'anon';uid=USERS[email] if email else ''
     if not all(re.fullmatch(r'p_[a-z0-9_]+|uid',k) for k in payload):self.reply({'message':'Invalid parameter'},400);return
     name=self.path.rsplit('/',1)[1];args=','.join(k+'=>'+literal(v) for k,v in payload.items())
     expression=f'public.{name}({args})' if name=='consultation_list_reports_v1' else f"coalesce(to_jsonb(public.{name}({args})),'null'::jsonb)"
     query=f"BEGIN;SET LOCAL ROLE {role};SET LOCAL request.jwt.claim.role={literal(role)};SET LOCAL request.jwt.claim.sub={literal(uid)};SELECT {expression};COMMIT;"
     p=sql(query,False)
     if p.returncode:
      print('Synthetic SQL rejection:',name,p.stderr.splitlines()[0][:300],flush=True)
      code=re.search(r'ERROR:\s+([A-Z0-9]{5}):',p.stderr);message=re.search(r'CONSULTATION_[A-Z_]+',p.stderr);detail=re.search(r'DETAIL:\s+(.*)',p.stderr)
      self.reply({'code':code.group(1) if code else 'P0001','message':message.group(0) if message else 'Synthetic database rejection','details':detail.group(1) if detail else None},403 if code and code.group(1)=='42501' else 400);return
     lines=[line for line in p.stdout.splitlines() if line.strip()];result=[json.loads(x) for x in lines] if name=='consultation_list_reports_v1' else json.loads(lines[-1]) if lines else None
     self.reply(result)
   httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=httpd.serve_forever,daemon=True).start();api=f'http://127.0.0.1:{httpd.server_port}';webport=port()
   shutil.copytree(ROOT/'src',app/'src')
   for filename in ('package.json','tsconfig.json','next-env.d.ts','next.config.ts','next.config.mjs','postcss.config.mjs'):
    if (ROOT/filename).exists():shutil.copy2(ROOT/filename,app/filename)
   (app/'node_modules').symlink_to(ROOT/'node_modules',target_is_directory=True);(app/'public').symlink_to(ROOT/'public',target_is_directory=True)
   # Keep application sources exact. Only the Google font HTTP response is mocked.
   font_mock=temp/'font-mock.cjs'
   font_mock.write_text("module.exports=new Proxy({}, {get:(_,url)=>{const family=new URL(url).searchParams.get('family').split(':')[0];return `/* latin */\\n@font-face {font-family: '${family}';font-style: normal;font-weight: 100 900;src: url("+str(ROOT/'public/fonts/Geist-Regular.ttf')+") format('truetype');}`;}});")
   env={**ENV,'SB_URL':api,'NEXT_PUBLIC_SUPABASE_URL':api,'SB_ANON_KEY':'synthetic-anon','NEXT_PUBLIC_SUPABASE_ANON_KEY':'synthetic-anon','SB_SERVICE_ROLE_KEY':'synthetic-service-role','NEXT_TELEMETRY_DISABLED':'1','CONSULTATION_TEST_BASE':f'http://127.0.0.1:{webport}','CONSULTATION_TEST_API':api,'CONSULTATION_TEST_OUTPUT':str(temp/'screenshots'),'RESEND_API_KEY':'synthetic-resend','RESEND_BASE_URL':api,'CONSULTATION_SITE_ORIGIN':f'http://127.0.0.1:{webport}','CONSULTATION_RESEND_WEBHOOK_SECRET':'whsec_'+base64.b64encode(b'synthetic-webhook-secret-only-12345').decode(),'CONSULTATION_WORKER_SECRET':'synthetic-worker-secret-only-12345678'}
   env['NEXT_FONT_GOOGLE_MOCKED_RESPONSES']=str(font_mock)
   env['CONSULTATION_TEST_FIXTURE']=json.dumps(fixture_state['browser'])
   log=(temp/'next.log').open('w')
   # Exercise production rendering/lifecycle, avoiding development HMR/StrictMode callbacks.
   subprocess.run(['node',str(ROOT/'node_modules/typescript/bin/tsc'),'--noEmit','--incremental','false'],cwd=app,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=120)
   subprocess.run(['node',str(ROOT/'node_modules/next/dist/bin/next'),'build','--webpack'],cwd=app,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=180)
   next_process=subprocess.Popen(['node',str(ROOT/'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',str(webport)],cwd=app,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   deadline=time.time()+90
   while time.time()<deadline:
    if next_process.poll() is not None:raise RuntimeError('Isolated Next exited: '+(temp/'next.log').read_text()[-3000:])
    try:
     with urllib.request.urlopen(env['CONSULTATION_TEST_BASE']+'/consultations/register',timeout=2) as result:
      if result.status==200:break
    except Exception:time.sleep(.5)
   else:raise RuntimeError('Isolated Next failed to become ready')
   env['PLAYWRIGHT_MODULE']=str(Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
   env['CHROME_EXECUTABLE']='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
   registering='--registration' in sys.argv
   suite='consultation-registration.browser.cjs' if registering else 'consultation-account-free.browser.cjs'
   subprocess.run(['node',str(TEST_ROOT/suite)],cwd=ROOT,env=env,check=True,timeout=240)
   assert not unexpected,unexpected
   assert sql("SET ROLE postgres;SELECT count(*) FROM auth.users;").stdout.strip()==fixture_state['auth_count']
   assert sql('SET ROLE postgres;SELECT count(*) FROM public."User";').stdout.strip()==fixture_state['profile_count']
   assert sql("SELECT count(*) FROM consultation.clients WHERE verified_email='new-client@example.test' AND auth_user_id IS NULL;").stdout.strip()=='1'
   assert sql("SELECT count(*) FROM consultation.consents c JOIN consultation.clients x ON c.client_id=x.id WHERE x.verified_email='new-client@example.test';").stdout.strip()=='7'
   assert sql("SELECT count(*) FROM public.email_list_signup WHERE email='new-client@example.test';").stdout.strip()=='0'
   if registering:
    assert len(emails)==2 and len(mail_calls)==2
    assert all(c['key'].startswith('consultation-invitation/') for c in mail_calls)
    assert sql("SELECT count(*) FROM consultation.clients WHERE verified_email='alex@example.test' AND auth_user_id IS NULL;").stdout.strip()=='1'
    assert sql("SELECT count(*) FROM consultation.deliveries;").stdout.strip()=='0'
    print('PASS: two recipient-specific mocked invitations, no new Auth identity or app profile, no marketing enrolment or report delivery.')
    return
   assert sql("SELECT count(*) FROM consultation.deliveries WHERE intent='initial';").stdout.strip()=='1'
   assert sql("SELECT count(*) FROM consultation.deliveries WHERE recipient_user_id IS NOT NULL OR content_mode<>'pdf_attachment';").stdout.strip()=='0'
   evidence=Path(tempfile.mkdtemp(prefix='eppt-consult-account-free-'))
   shutil.copytree(temp/'screenshots',evidence/'browser',dirs_exist_ok=True)
   shutil.copy2(temp/'next.log',evidence/'production-build.log')
   from consultation_account_free_fixture import verify_delivery_migration
   verify_delivery_migration(sql,literal,ROOT)
   print('PASS: production build + browser + real SQL + private storage + mocked Resend; no new Auth identities, app profiles or newsletter enrolment for the client.',flush=True)
  except Exception:
   if pg_started:
    print('Synthetic delivery diagnostics:',sql("SET ROLE postgres;SELECT jsonb_build_object('status',status,'attempt',attempt,'provider',provider_id IS NOT NULL) FROM consultation.deliveries;",False).stdout)
    print('Mocked provider calls:',len(mail_calls),'accepted:',len(emails))
   if (temp/'next.log').exists():print((temp/'next.log').read_text()[-6000:])
   raise
  finally:
   if next_process and next_process.poll() is None:os.killpg(next_process.pid,signal.SIGTERM);next_process.wait(timeout=15)
   if httpd:httpd.shutdown();httpd.server_close()
   if pg_started:subprocess.run([str(PG/'pg_ctl'),'-D',str(data),'-m','immediate','-w','stop'],stdout=subprocess.DEVNULL,check=True,env=ENV)
if __name__=='__main__':main()
