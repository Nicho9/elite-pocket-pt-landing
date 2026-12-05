#!/usr/bin/env python3
"""Local production-build gate: real newsletter routes, disposable PostgreSQL,
synthetic Auth/PostgREST transport and localhost Resend. Never reads .env files.
Pass an isolated source candidate directory; its source is never rewritten.
"""
import hashlib, http.server, json, os, re, signal, socket, subprocess, sys, tempfile, threading, time, urllib.parse, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PG=Path('/opt/homebrew/opt/postgresql@17/bin')
ENV={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LOGNAME','TMPDIR','SHELL','LANG','LC_ALL','TERM')}
def literal(value):
 if value is None:return 'NULL'
 if isinstance(value,(list,dict)):value=json.dumps(value)
 return "'"+str(value).replace("'","''")+"'"
def main():
 app=Path(sys.argv[1]).resolve();assert app!=ROOT and (app/'src').is_dir() and not list(app.glob('.env*')), 'Use a source-only isolated candidate without environment files'
 evidence=app.parent/'validation';evidence.mkdir(exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='newsletter-delivery-db-',dir='/private/tmp') as td:
  temp=Path(td);data=temp/'pg';sock=temp/'sock';sock.mkdir();started=False;server=None;web=None
  try:
   subprocess.run([str(PG/'initdb'),'-D',str(data),'--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8'],env=ENV,check=True,stdout=subprocess.DEVNULL)
   subprocess.run([str(PG/'pg_ctl'),'-D',str(data),'-l',str(temp/'postgres.log'),'-o',f"-h '' -k {sock} -p 55489 -c fsync=off",'-w','start'],env=ENV,check=True,stdout=subprocess.DEVNULL);started=True
   def sql(source,check=True):
    p=subprocess.run([str(PG/'psql'),'-XqAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(sock),'-p','55489','-d','postgres'],input=source,text=True,capture_output=True,env=ENV,timeout=20)
    if check and p.returncode:raise RuntimeError(p.stderr)
    return p
   # Local fixture mirrors the deployed API's columns/statuses and timestamp trigger.
   # This is test setup, not a migration intended for any existing database.
   backend=Path.home()/'elite-pocket-pt-backend'
   sql((backend/'supabase/tests/newsletter_delivery/fixture.sql').read_text())
   sql((backend/'supabase/migrations/20261204170000_newsletter_delivery.sql').read_text())
   sql("UPDATE newsletter_delivery.control SET enqueue_enabled=true,enabled=true,legacy_blocked=true,rate_verified=true,request_interval_ms=100;")
   sql("INSERT INTO marketing_email_draft(id,created_by,subject,body,campaign_type,target_audience,status,sent_count) VALUES ('10000000-0000-4000-8000-000000000001','fixture','Historical sent','<p>Sent content</p>','newsletter','[\"lead_only\"]','sent',25),('10000000-0000-4000-8000-000000000002','fixture','Historical queued','<p>Queued content</p>','newsletter','[\"lead_only\"]','queued',0);")
   sql("INSERT INTO email_list_signup(email,name)VALUES('synthetic@example.test','Synthetic');")

   def rows():return json.loads(sql("SELECT coalesce(jsonb_agg(t ORDER BY created_date),'[]') FROM marketing_email_draft t;").stdout)
   history=rows();state={'failWrites':False,'failMail':False,'mails':[],'writes':[]}
   class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,payload,status=200):
     raw=json.dumps(payload).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
    def do_GET(self):self.handle_request()
    def do_POST(self):self.handle_request()
    def do_PATCH(self):self.handle_request()
    def handle_request(self):
     u=urllib.parse.urlsplit(self.path);q=urllib.parse.parse_qs(u.query);payload=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))) or b'{}');token=self.headers.get('Authorization','').removeprefix('Bearer ')
     if u.path=='/test/state':self.reply({**state,'rows':rows(),'campaigns':json.loads(sql("SELECT coalesce(jsonb_agg(c),'[]')FROM newsletter_delivery.campaigns c").stdout),'deliveries':json.loads(sql("SELECT coalesce(jsonb_agg(d),'[]')FROM newsletter_delivery.deliveries d").stdout)});return
     if u.path=='/test/control':
      assert set(payload)<= {'failWrites','failMail'};state.update(payload);self.reply({});return
     if u.path=='/auth/v1/user':
      if not token.endswith('.fixture'):self.reply({'message':'Invalid synthetic session'},401);return
      self.reply({'id':'00000000-0000-4000-8000-000000000001','email':'admin@example.test','aud':'authenticated','role':'authenticated','app_metadata':{},'user_metadata':{}});return
     if u.path=='/rest/v1/User':self.reply({'role':'admin'});return
     if u.path=='/emails':
      assert token=='synthetic-resend' and payload['to'] in ['synthetic@example.test',['synthetic@example.test']]
      if state['failMail']:self.reply({'name':'application_error','message':'Synthetic provider unavailable'},500);return
      state['mails'].append(payload);self.reply({'id':f'mock-{len(state["mails"])}'});return
     if u.path.startswith('/rest/v1/rpc/'):
      assert token=='synthetic-service-role'
      name=u.path.split('/')[-1];assert name in ['newsletter_service_v1','newsletter_report_v1','newsletter_legacy_track_v1']
      assert all(re.fullmatch('[a-z_]+',k)for k in payload)
      query='SELECT public.'+name+'('+','.join(k+'=>'+literal(v) for k,v in payload.items())+');'
      result=sql(query,False)
      if result.returncode:self.reply({'code':'P0001','message':result.stderr},409);return
      self.reply(json.loads(result.stdout));return
     assert u.path=='/rest/v1/marketing_email_draft'  and token=='synthetic-service-role',(u.path,token=='synthetic-service-role')
     if self.command!='GET' and state['failWrites']:self.reply({'code':'08006','message':'Synthetic database unavailable'},503);return
     allowed={'id','created_by','subject','preview_text','body','campaign_type','target_audience','status','sent_count','updated_date','created_date','scheduled_date','sent_date'}
     filters=[]
     for k,values in q.items():
      if k in ('select','order','limit'):continue
      assert k in allowed
      op,_,value=values[0].partition('.')
      assert op in ('eq','is','gt')
      filters.append('"'+k+'"'+(' IS NULL' if op=='is' and value=='null' else ('>' if op=='gt' else '=')+literal(value)))
     where=' AND '.join(filters) or 'true'
     if self.command=='GET':query='SELECT * FROM marketing_email_draft WHERE '+where+' ORDER BY created_date DESC'
     else:
      assert set(payload)<=allowed
      state['writes'].append({'method':self.command,'id':payload.get('id'),'filters':q})
      if self.command=='POST':query='INSERT INTO marketing_email_draft ('+','.join('"'+k+'"' for k in payload)+') VALUES ('+','.join(literal(v) for v in payload.values())+') RETURNING *'
      else:query='UPDATE marketing_email_draft SET '+','.join('"'+k+'"='+literal(v) for k,v in payload.items())+' WHERE '+where+' RETURNING *'
     result=sql("WITH result AS ("+query+") SELECT coalesce(jsonb_agg(result),'[]') FROM result;",False)
     if result.returncode:
      code=re.search(r'ERROR:\s+([A-Z0-9]{5}):',result.stderr);self.reply({'code':code.group(1) if code else 'P0001','message':'Synthetic database rejection'},409);return
     records=json.loads(result.stdout);single='application/vnd.pgrst.object+json' in self.headers.get('Accept','')
     self.reply((records[0] if records else None) if single else records,201 if self.command=='POST' else 200)
   server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();api=f'http://127.0.0.1:{server.server_port}'
   with socket.socket() as free:free.bind(('127.0.0.1',0));webport=free.getsockname()[1]
   env={**ENV,'SB_URL':api,'SB_ANON_KEY':'synthetic-anon','SB_SERVICE_ROLE_KEY':'synthetic-service-role','NEXT_PUBLIC_SUPABASE_URL':'https://newsletter-fixture.supabase.co','NEXT_PUBLIC_SUPABASE_ANON_KEY':'synthetic-anon','NEWSLETTER_CAMPAIGNS_ENABLED':'true','NEWSLETTER_DELIVERY_ENABLED':'true','NEWSLETTER_WORKER_SECRET':'synthetic-worker-token-'+'x'*43,'NEWSLETTER_RESEND_WEBHOOK_SECRET':'whsec_c3ludGhldGljLXdlYmhvb2sta2V5LTMyLWNoYXJhY3RlcnM=','RESEND_API_KEY':'synthetic-resend','RESEND_BASE_URL':api,'NEXT_TELEMETRY_DISABLED':'1','PORTAL_BASE_URL':f'http://127.0.0.1:{webport}','NEWSLETTER_FIXTURE_API':api,'NEWSLETTER_OUTPUT':str(evidence/'browser'),'PLAYWRIGHT_MODULE':str(Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),'CHROME_EXECUTABLE':'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}
   font=evidence/'font-mock.cjs';font.write_text("module.exports=new Proxy({}, {get:(_,url)=>{const family=new URL(url).searchParams.get('family').split(':')[0];return `/* latin */\\n@font-face {font-family: '${family}';font-style: normal;font-weight: 100 900;src: url("+str(app/'public/fonts/Geist-Regular.ttf')+") format('truetype');}`;}});")
   env['NEXT_FONT_GOOGLE_MOCKED_RESPONSES']=str(font)
   def run(args,name,timeout=240):
    with (evidence/name).open('w') as log:subprocess.run(args,cwd=app,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=timeout)
    print('PASS:',name,flush=True)
   source_paths=sorted([p for p in (app/'src').rglob('*') if p.is_file()]+[p for p in app.iterdir() if p.is_file()])
   source_hash=hashlib.sha256(b''.join(str(p.relative_to(app)).encode()+p.read_bytes() for p in source_paths if p.name not in ['next-env.d.ts','tsconfig.tsbuildinfo'])).hexdigest()
   build_hash=evidence/'build-source.sha256'
   if '--reuse-build' in sys.argv and build_hash.exists() and build_hash.read_text()==source_hash:
    print('Reusing unchanged, verified production build.',flush=True)
   else:
    run(['node',str(ROOT/'node_modules/typescript/bin/tsc'),'--noEmit','--incremental','false'],'typescript.log')
    run(['node',str(ROOT/'node_modules/next/dist/bin/next'),'build','--webpack'],'production-build.log')
    build_hash.write_text(source_hash)
   log=(evidence/'server.log').open('w');web=subprocess.Popen(['node',str(ROOT/'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',str(webport)],cwd=app,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   for _ in range(100):
    if web.poll() is not None:raise RuntimeError('Local Next server exited')
    try:
     urllib.request.urlopen(env['PORTAL_BASE_URL']+'/login',timeout=2).close();break
    except (OSError,urllib.error.URLError):time.sleep(.2)
   else:raise RuntimeError('Local Next server did not become ready')
   if '--database-only' not in sys.argv:
    run(['node',str(ROOT/'tests/newsletter-editor.browser.cjs')],'editor-browser.log')
    run(['node',str(ROOT/'tests/newsletter-auth.browser.cjs')],'auth-browser.log')
   run(['node',str(ROOT/'tests/newsletter-database.browser.cjs')],'database-browser.log')
   run(['node',str(ROOT/'tests/newsletter-delivery-integration.mjs')],'delivery-integration.log')
   assert [r for r in rows() if r['id']in {x['id']for x in history}]==history
   (evidence/'database-result.json').write_text(json.dumps({'rows':rows(),'mockEmails':len(state['mails']),'writes':state['writes'],'historyUnchanged':True},indent=2))
   print('PASS: real local PostgreSQL persistence, actual Next routes, mocked email and unchanged historical records.',flush=True)
  finally:
   if web and web.poll() is None:os.killpg(web.pid,signal.SIGTERM);web.wait(timeout=15)
   if server:server.shutdown()
   if started:subprocess.run([str(PG/'pg_ctl'),'-D',str(data),'-m','immediate','-w','stop'],env=ENV,stdout=subprocess.DEVNULL,check=True)
if __name__=='__main__':main()
