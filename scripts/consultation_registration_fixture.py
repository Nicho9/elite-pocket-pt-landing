"""Synthetic Auth/app/newsletter fixtures only; invoked by the isolated PG runner.
The legacy function is deliberately opaque to the patch. It is NOT a copy of live SQL.
"""
import concurrent.futures
import json
import urllib.parse
import uuid

def install_and_test(sql, literal, owner, root):
    patch=(root/'docs/sql/consultation-auth-registration.sql').read_text()
    sql('''SET ROLE postgres;
CREATE ROLE supabase_auth_admin NOLOGIN;
GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
GRANT SELECT,INSERT,UPDATE ON auth.users TO supabase_auth_admin;
ALTER TABLE auth.users ADD COLUMN raw_user_meta_data jsonb NOT NULL DEFAULT '{}';
ALTER TABLE auth.users ADD COLUMN raw_app_meta_data jsonb NOT NULL DEFAULT '{}';
CREATE TABLE public."User"(id uuid PRIMARY KEY,email text,legacy_default text NOT NULL DEFAULT 'unchanged');
CREATE TABLE public.synthetic_newsletter(user_id uuid PRIMARY KEY,email text,subscribed boolean NOT NULL DEFAULT true);
CREATE FUNCTION public.synthetic_enrol() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN
 INSERT INTO public.synthetic_newsletter(user_id,email) VALUES(NEW.id,NEW.email); RETURN NEW; END $$;
CREATE TRIGGER synthetic_existing_newsletter AFTER INSERT ON public."User" FOR EACH ROW EXECUTE FUNCTION public.synthetic_enrol();
CREATE FUNCTION public.handle_new_auth_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN
 INSERT INTO public."User"(id,email) VALUES(NEW.id,NEW.email); RETURN NEW; END $$;
CREATE TRIGGER on_auth_user_created_create_public_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
''')
    old=sql("SELECT pg_get_functiondef('public.handle_new_auth_user()'::regprocedure);").stdout
    sql('SET ROLE postgres;ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created_create_public_user;')
    assert sql('SET ROLE postgres;'+patch,False).returncode!=0
    assert sql("SELECT to_regclass('consultation.account_registrations') IS NULL;").stdout.strip()=='t'
    sql('SET ROLE postgres;ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created_create_public_user;')
    sql('SET ROLE postgres;'+patch)
    assert sql("SELECT pg_get_functiondef('public.handle_new_auth_user()'::regprocedure);").stdout==old
    print('PASS: SQL fails closed for unexpected trigger shape; original shared function byte-for-byte unchanged.',flush=True)
    def service(source):return "BEGIN;SET LOCAL ROLE service_role;SET LOCAL request.jwt.claim.role='service_role';"+source+';COMMIT;'
    def invite(email):
        result=sql(f"BEGIN;SET LOCAL ROLE authenticated;SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL request.jwt.claim.sub={literal(owner)};SELECT public.consultation_issue_invitation_v1(gen_random_uuid(),{literal(email)},now()+interval '1 day','complimentary',0);COMMIT;")
        return json.loads(result.stdout.strip().splitlines()[-1])
    def reserve(token,email,check=True):
        p=sql(service(f'SELECT public.consultation_reserve_account_v1({literal(token)},{literal(email)})'),check)
        return json.loads(p.stdout.strip().splitlines()[-1]) if p.returncode==0 else p
    def insert(uid,email,metadata=None):return sql(f"SET ROLE supabase_auth_admin;INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES({literal(uid)},{literal(email)},{literal(metadata or {})}::jsonb);",False)
    for role in ['anon','authenticated','service_role']:
        assert sql(f'SET ROLE {role};SELECT * FROM consultation.account_registrations;',False).returncode!=0
        assert sql(f'SET ROLE {role};INSERT INTO consultation.account_registrations DEFAULT VALUES;',False).returncode!=0
        assert sql(f"SET ROLE {role};SELECT public.consultation_should_create_app_user_v1(gen_random_uuid(),'x@example.test');",False).returncode!=0
    for role in ['anon','authenticated']:
        assert sql(f"SET ROLE {role};SELECT public.consultation_reserve_account_v1('x','x@example.test');",False).returncode!=0
    print('PASS: reservation table inaccessible to all API roles; only service RPC can reserve; clients cannot invoke trigger predicate.',flush=True)
    for n,meta in enumerate([{}, {'consultation':True,'account_type':'consultation','skip_app_user':True,'role':'admin'}, {'app_metadata':{'consultation':True}}, {'id':str(uuid.uuid4())}]):
        uid=str(uuid.uuid4());assert insert(uid,f'ordinary-{n}@example.test',meta).returncode==0
        assert sql(f"SELECT count(*) FROM public.\"User\" u JOIN public.synthetic_newsletter n ON n.user_id=u.id WHERE u.id={literal(uid)} AND u.legacy_default='unchanged' AND n.subscribed;").stdout.strip()=='1'
    print('PASS: ordinary signup still creates original app/newsletter rows; spoofed metadata never bypasses shared behavior.',flush=True)
    rollback_email='rollback@example.test';rollback_invite=invite(rollback_email);rollback=reserve(rollback_invite['token'],rollback_email)
    assert sql(f"BEGIN;SET LOCAL ROLE supabase_auth_admin;INSERT INTO auth.users(id,email) VALUES({literal(rollback['userId'])},{literal(rollback_email)});SELECT 1/0;COMMIT;",False).returncode!=0
    assert sql(f"SELECT consumed_at IS NULL FROM consultation.account_registrations WHERE auth_user_id={literal(rollback['userId'])};").stdout.strip()=='t'
    assert sql(f"SELECT count(*) FROM auth.users WHERE id={literal(rollback['userId'])};").stdout.strip()=='0'
    print('PASS: later Auth transaction failure rolls back both identity and reservation consumption.',flush=True)
    email='reserved@example.test';i=invite(email);r=reserve(i['token'],email);uid=r['userId'];assert r['state']=='create'
    assert insert(uid,'substitution@example.test').returncode!=0
    assert sql(f"SELECT consumed_at IS NULL FROM consultation.account_registrations WHERE auth_user_id={literal(uid)};").stdout.strip()=='t'
    assert insert(uid,email).returncode==0
    assert sql(f"SELECT count(*) FROM public.\"User\" WHERE id={literal(uid)};").stdout.strip()=='0'
    assert sql(f"SELECT count(*) FROM public.synthetic_newsletter WHERE user_id={literal(uid)};").stdout.strip()=='0'
    assert sql(f"SELECT count(*) FROM consultation.clients WHERE auth_user_id={literal(uid)};").stdout.strip()=='0'
    assert sql(f"BEGIN;SET LOCAL ROLE authenticated;SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL request.jwt.claim.sub={literal(uid)};SELECT public.consultation_redeem_invitation_v1(gen_random_uuid(),{literal(i['token'])});COMMIT;",False).returncode!=0
    assert reserve(i['token'],email,False).returncode!=0
    sql(f"UPDATE consultation.account_registrations SET last_attempt_at=now()-interval '61 seconds' WHERE auth_user_id={literal(uid)};")
    assert reserve(i['token'],email)['state']=='verify'
    sql(f"UPDATE auth.users SET email_confirmed_at=now() WHERE id={literal(uid)};")
    assert reserve(i['token'],email)['state']=='existing'
    print('PASS: reserved Auth-only account skips app/newsletter, rejects substitution; unverified redemption denied; retry reuses identity.',flush=True)
    for state in ['revoked','expired','stale','consumed']:
        address=f'{state}@example.test';iv=invite(address);rv=reserve(iv['token'],address)
        if state=='revoked':sql(f"UPDATE consultation.invitations SET revoked_at=now() WHERE id={literal(iv['invitationId'])};")
        elif state=='expired':sql(f"UPDATE consultation.invitations SET expires_at=now()-interval '1 second' WHERE id={literal(iv['invitationId'])};")
        elif state=='stale':sql(f"UPDATE consultation.account_registrations SET last_attempt_at=now()-interval '6 minutes' WHERE auth_user_id={literal(rv['userId'])};")
        else:sql(f"UPDATE consultation.account_registrations SET consumed_at=now() WHERE auth_user_id={literal(rv['userId'])};")
        assert insert(rv['userId'],address).returncode!=0
        assert sql(f"SELECT count(*) FROM auth.users WHERE id={literal(rv['userId'])};").stdout.strip()=='0'
    print('PASS: revoked, expired, stale or previously consumed reservations abort Auth INSERT without falling into app signup.',flush=True)
    iv=invite('concurrent@example.test')
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        outcomes=list(pool.map(lambda _:reserve(iv['token'],'concurrent@example.test',False),range(4)))
    assert sum(isinstance(x,dict) for x in outcomes)==1
    for _ in range(4):
        sql("UPDATE consultation.account_registrations SET last_attempt_at=now()-interval '61 seconds' WHERE recipient_email='concurrent@example.test';")
        reserve(iv['token'],'concurrent@example.test')
    sql("UPDATE consultation.account_registrations SET last_attempt_at=now()-interval '61 seconds' WHERE recipient_email='concurrent@example.test';")
    assert reserve(iv['token'],'concurrent@example.test',False).returncode!=0
    assert reserve(iv['token'],'other@example.test',False).returncode!=0
    assert reserve('f'*64,'concurrent@example.test',False).returncode!=0
    print('PASS: concurrent reservations serialize; one-minute and five/day limits, token and recipient binding enforced.',flush=True)
    sql('SET ROLE postgres;ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created_create_public_user;')
    assert reserve(i['token'],email,False).returncode!=0
    sql('SET ROLE postgres;ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created_create_public_user;')
    # A stale/replaced guard cannot be treated as approval to call Auth admin.
    sql('''SET ROLE postgres;CREATE OR REPLACE TRIGGER on_auth_user_created_create_public_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();''')
    assert reserve(i['token'],email,False).returncode!=0
    sql('''SET ROLE postgres;CREATE OR REPLACE TRIGGER on_auth_user_created_create_public_user AFTER INSERT ON auth.users FOR EACH ROW WHEN (public.consultation_should_create_app_user_v1(NEW.id,NEW.email)) EXECUTE FUNCTION public.handle_new_auth_user();''')
    print('PASS: service reservation refuses disabled or removed guard; no unsafe signup fallback.',flush=True)

class RegistrationAuth:
    def __init__(self,sql,literal,users,tokens,jwt):
        self.sql=sql;self.literal=literal;self.users=users;self.tokens=tokens;self.jwt=jwt
        self.passwords={};self.unconfirmed=set();self.confirmations=[];self.created=[]
    def handle(self,method,path,payload,token):
        route=urllib.parse.urlsplit(path).path
        if method=='GET' and route=='/test/registration-state':return {'created':self.created,'confirmations':self.confirmations},200
        if method=='POST' and route=='/auth/v1/admin/users':
            assert token=='synthetic-service-role'
            assert set(payload)=={'id','email','password','email_confirm'} and payload['email_confirm'] is False
            email=payload['email'];uid=payload['id']
            if email in self.users:return {'code':'email_exists','message':'Email exists'},422
            p=self.sql(f"SET ROLE supabase_auth_admin;INSERT INTO auth.users(id,email) VALUES({self.literal(uid)},{self.literal(email)});",False)
            if p.returncode:return {'code':'unexpected_failure','message':'Synthetic Auth trigger rejection'},500
            self.users[email]=uid;self.tokens[self.jwt(uid)]=email;self.passwords[email]=payload['password'];self.unconfirmed.add(email);self.created.append({'id':uid,'email':email})
            return {'id':uid,'email':email,'aud':'authenticated','role':'authenticated','created_at':'2026-01-01T00:00:00Z'},200
        if method=='POST' and route=='/auth/v1/resend':
            assert payload['type']=='signup' and payload['email'] in self.unconfirmed
            redirect=urllib.parse.parse_qs(urllib.parse.urlsplit(path).query)['redirect_to'][0]
            self.confirmations.append({'email':payload['email'],'redirect':redirect,'token':str(uuid.uuid4())})
            return {},200
        if method=='POST' and route=='/test/confirm-registration':
            entry=next(x for x in self.confirmations if x['token']==payload['token']);email=entry['email'];self.unconfirmed.discard(email)
            self.sql(f"UPDATE auth.users SET email_confirmed_at=now() WHERE id={self.literal(self.users[email])};")
            access=next(k for k,v in self.tokens.items() if v==email)
            fragment=urllib.parse.urlencode({'access_token':access,'refresh_token':'synthetic-refresh','expires_in':21600,'token_type':'bearer','type':'signup'})
            return {'redirect':entry['redirect']+'#'+fragment},200
        if method=='POST' and route=='/test/registration-clock':
            assert payload['email'] in self.passwords
            self.sql(f"UPDATE consultation.account_registrations SET last_attempt_at=now()-interval '61 seconds' WHERE recipient_email={self.literal(payload['email'])};")
            return {},200
        return None
