"""Synthetic database fixture using the captured prerequisite schema and exact migrations."""
import concurrent.futures
import json
from pathlib import Path
import subprocess
import uuid
from bootstrap import install


def install_and_test(sql,literal,owner,website):
    backend=website.parent/'elite-pocket-pt-backend'
    install(sql,literal,website)
    def run(source,ok=True):return sql('SET ROLE postgres;'+source,ok)
    run((backend/'supabase/migrations/20261202120000_consultation_account_free.sql').read_text())
    # Model the already completed production cutover, in this disposable DB only.
    run("UPDATE consultation.account_free_cutover SET public_enabled=true,app_trigger_restored_at=now();")
    run((backend/'supabase/migrations/20261204120000_consultation_pdf_attachment_delivery.sql').read_text())
    def scalar(q):return run(q).stdout.strip()
    def rpc(name,args,role='service_role',uid='',ok=True):
        p=run(f"BEGIN;SET LOCAL ROLE {role};SET LOCAL request.jwt.claim.role={literal(role)};SET LOCAL request.jwt.claim.sub={literal(uid)};SELECT public.consultation_{name}_v1({args});COMMIT;",ok)
        return json.loads(p.stdout.strip()) if p.returncode==0 else p
    def invite(email):return rpc('issue_invitation',f"gen_random_uuid(),{literal(email)},now()+interval '1 day','complimentary',0",'authenticated',owner)
    profile={'firstName':'Alex','surname':'Synthetic','phone':'','dateOfBirth':'1996-06-15','equationSex':'male','occupation':'','dailyActivity':'','trainingFrequency':None,'trainingExperience':'','trainingType':'','dietaryHabits':'','goals':[],'healthScreening':'No','medications':'No','recentIllness':'No','preparation':''}
    consents={k:True for k in ['privacy','assessment_processing','physical_assessment','metabolic_assessment']};consents['marketing']=False
    def register(iv,email,key=None,p=None,c=None,ok=True):return rpc('register_without_account',','.join(map(literal,[key or str(uuid.uuid4()),iv['token'],email,p or profile,c or consents])),ok=ok)
    before=scalar('SELECT md5((SELECT jsonb_agg(to_jsonb(a) ORDER BY id)::text FROM auth.users a)||(SELECT jsonb_agg(to_jsonb(u) ORDER BY id)::text FROM public."User" u));')
    for failure in ['expired','revoked','email','consent','profile']:
        email=f'{failure}@example.test';iv=invite(email);p=profile;c=consents
        if failure=='expired':run(f"UPDATE consultation.invitations SET expires_at=now()-interval '1 second' WHERE id={literal(iv['invitationId'])};")
        if failure=='revoked':run(f"UPDATE consultation.invitations SET revoked_at=now() WHERE id={literal(iv['invitationId'])};")
        if failure=='email':email='wrong@example.test'
        if failure=='consent':c={**consents,'privacy':False}
        if failure=='profile':p={**profile,'role':'admin'}
        assert register(iv,email,p=p,c=c,ok=False).returncode!=0
        assert scalar(f'SELECT count(*) FROM consultation.clients WHERE verified_email={literal(email)};')=='0'
    iv=invite('idempotent@example.test');key=str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda _:register(iv,'idempotent@example.test',key),range(2)))
    assert results[0]==results[1]
    assert register(iv,'idempotent@example.test',ok=False).returncode!=0
    assert register(iv,'idempotent@example.test',key,p={**profile,'surname':'Changed'},ok=False).returncode!=0
    assert scalar("SELECT count(*) FROM consultation.consents c JOIN consultation.clients x ON x.id=c.client_id WHERE x.verified_email='idempotent@example.test';")=='7'
    for role in ['anon','authenticated']:
        for fn,args in [('register_without_account',','.join(map(literal,[str(uuid.uuid4()),iv['token'],'idempotent@example.test',profile,consents]))),('delivery_pdf','gen_random_uuid(),gen_random_uuid()')]:
            assert rpc(fn,args,role,owner,False).returncode!=0
    assert rpc('admin_overview','','authenticated','10000000-0000-4000-8000-000000000003',False).returncode!=0
    assert len(rpc('admin_overview','','authenticated',owner)['clients'])==1
    assert before==scalar('SELECT md5((SELECT jsonb_agg(to_jsonb(a) ORDER BY id)::text FROM auth.users a)||(SELECT jsonb_agg(to_jsonb(u) ORDER BY id)::text FROM public."User" u));')
    opt=invite('optional-newsletter@example.test');register(opt,'optional-newsletter@example.test',c={**consents,'marketing':True})
    assert scalar("SELECT count(*) FROM public.email_list_signup WHERE email='optional-newsletter@example.test';")=='1'
    run("INSERT INTO public.email_list_signup(email,source,is_active,created_by) VALUES('unsubscribed@example.test','manual_import',false,'synthetic');")
    unsub=invite('unsubscribed@example.test');register(unsub,'unsubscribed@example.test',c={**consents,'marketing':True})
    assert scalar("SELECT is_active FROM public.email_list_signup WHERE email='unsubscribed@example.test';")=='f'
    print('PASS: SQL registration validates token/email, expiry, revocation, questionnaire and consent; concurrent replay is idempotent; public RPC and admin access denied to clients; Auth/app rows unchanged; optional newsletter uses the existing trigger and preserves unsubscribe.',flush=True)
    code="""import {loadIntegration} from './scripts/load-consultation-integration.mjs';const a=loadIntegration('fixtures').newSyntheticAssessment();console.log(JSON.stringify({...loadIntegration('database').newDocument({},a.assessedOn),body:a.body,metabolic:a.metabolic,interpretation:a.interpretation,privateNotes:'PRIVATE_SENTINEL',provenance:{equipmentId:'SYNTHETIC CALIPER',calibrationRecordId:'SYNTHETIC CALIBRATION',landmarkProtocolVersion:'jp7-seven-site',repeatabilityProtocolVersion:a.versions.repeatability,instrumentMaximumMm:80,measuredAt:'2026-11-27T08:00:00Z',unitSystem:'kg_cm_mm_kcal'}}));"""
    document=json.loads(subprocess.check_output(['node','--input-type=module','-e',code],cwd=website,text=True))
    return {'auth_count':scalar('SELECT count(*) FROM auth.users;'),'profile_count':scalar('SELECT count(*) FROM public."User";'),'browser':{'invitation':invite('new-client@example.test'),'document':document}}


def verify_delivery_migration(sql,literal,website):
    # Test conversion against historical delivery states inside a rollback transaction.
    migration=(website.parent/'elite-pocket-pt-backend/supabase/migrations/20261204120000_consultation_pdf_attachment_delivery.sql').read_text()
    migration=migration.replace('BEGIN;','',1).removesuffix('COMMIT;\n')
    setup="""BEGIN;SET LOCAL ROLE postgres;
DROP FUNCTION public.consultation_delivery_pdf_v1(uuid,uuid);
ALTER TABLE consultation.deliveries DROP CONSTRAINT deliveries_content_mode_check;
UPDATE consultation.deliveries SET content_mode='secure_links';
ALTER TABLE consultation.deliveries ADD CONSTRAINT deliveries_content_mode_check CHECK(content_mode='secure_links');
INSERT INTO consultation.deliveries(report_id,recipient_email,intent,status,attempt)
 SELECT report_id,recipient_email,'migration-never-attempted','queued',0 FROM consultation.deliveries LIMIT 1;
INSERT INTO consultation.deliveries(report_id,recipient_email,intent,status,attempt)
 SELECT report_id,recipient_email,'migration-attempted','queued',1 FROM consultation.deliveries LIMIT 1;
"""
    # Default temporarily matches the original schema.
    setup=setup.replace('INSERT INTO consultation.deliveries',"ALTER TABLE consultation.deliveries ALTER COLUMN content_mode SET DEFAULT 'secure_links';\nINSERT INTO consultation.deliveries",1)
    checks="""
DO $$ BEGIN
 IF (SELECT content_mode FROM consultation.deliveries WHERE intent='migration-never-attempted')<>'pdf_attachment' THEN RAISE EXCEPTION 'untouched queue conversion failed'; END IF;
 IF (SELECT content_mode FROM consultation.deliveries WHERE intent='migration-attempted')<>'secure_links' THEN RAISE EXCEPTION 'attempted payload changed'; END IF;
 IF EXISTS(SELECT 1 FROM consultation.deliveries WHERE attempt>0 AND content_mode<>'secure_links') THEN RAISE EXCEPTION 'historical delivery changed'; END IF;
END $$;ROLLBACK;
"""
    sql(setup+migration+checks)
    print('PASS: migration converts only never-attempted queued messages and preserves historical provider payload modes.',flush=True)
