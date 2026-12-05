-- OWNER APPROVAL / EXECUTION ONLY. One-time additive consultation registration patch.
-- Keeps the existing Auth trigger and its function; adds one narrowly scoped WHEN guard.
-- Does not update existing Auth, app User, subscription, checkout or newsletter records.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Run as the trusted SQL Editor database owner';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass
    AND tgname='on_auth_user_created_create_public_user' AND NOT tgisinternal
    AND tgtype=5 AND tgenabled='O' AND tgnargs=0 AND tgqual IS NULL AND tgconstraint=0
    AND tgoldtable IS NULL AND tgnewtable IS NULL
    AND tgfoid='public.handle_new_auth_user()'::regprocedure) THEN
    RAISE EXCEPTION 'Unexpected Auth trigger definition. Nothing changed; review the exact trigger before proceeding.';
  END IF;
END $$;

CREATE TABLE consultation.account_registrations (
  auth_user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email text NOT NULL UNIQUE,
  invitation_id uuid NOT NULL REFERENCES consultation.invitations,
  created_at timestamptz NOT NULL DEFAULT now(), consumed_at timestamptz,
  last_attempt_at timestamptz NOT NULL, window_started_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 5)
);
ALTER TABLE consultation.account_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON consultation.account_registrations FROM PUBLIC,anon,authenticated,service_role;

-- This predicate runs inside the Auth INSERT transaction, before the original AFTER
-- trigger is queued. A malformed/stale reserved insert FAILS; it never falls through
-- to app provisioning. Consumption rolls back if Auth creation fails.
CREATE FUNCTION public.consultation_should_create_app_user_v1(p_id uuid,p_email text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r consultation.account_registrations; i consultation.invitations; BEGIN
  SELECT * INTO r FROM consultation.account_registrations WHERE auth_user_id=p_id;
  IF NOT FOUND THEN RETURN true; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('consultation-registration:'||r.recipient_email,0));
  SELECT * INTO r FROM consultation.account_registrations WHERE auth_user_id=p_id FOR UPDATE;
  SELECT * INTO i FROM consultation.invitations WHERE id=r.invitation_id FOR SHARE;
  IF r.recipient_email IS DISTINCT FROM lower(btrim(p_email)) OR r.consumed_at IS NOT NULL
    OR r.last_attempt_at < clock_timestamp()-interval '5 minutes'
    OR i.id IS NULL OR i.recipient_email IS DISTINCT FROM r.recipient_email
    OR i.revoked_at IS NOT NULL OR i.redeemed_by IS NOT NULL OR i.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'CONSULTATION_REGISTRATION_UNAVAILABLE';
  END IF;
  UPDATE consultation.account_registrations SET consumed_at=clock_timestamp() WHERE auth_user_id=p_id;
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.consultation_should_create_app_user_v1(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.consultation_should_create_app_user_v1(uuid,text) TO supabase_auth_admin;

CREATE OR REPLACE TRIGGER on_auth_user_created_create_public_user
AFTER INSERT ON auth.users FOR EACH ROW
WHEN (public.consultation_should_create_app_user_v1(NEW.id,NEW.email))
EXECUTE FUNCTION public.handle_new_auth_user();

-- Only the website server can reserve a database-generated UUID. No caller supplies
-- an Auth UUID, role, app/user metadata, confirmation flag or entitlement.
CREATE FUNCTION public.consultation_reserve_account_v1(p_token text,p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE i consultation.invitations; r consultation.account_registrations;
  existing_id uuid; confirmed timestamptz; v_email text:=lower(btrim(p_email)); BEGIN
  PERFORM consultation.require_service();
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass
    AND tgname='on_auth_user_created_create_public_user' AND tgenabled='O' AND tgtype=5
    AND tgfoid='public.handle_new_auth_user()'::regprocedure
    AND pg_get_triggerdef(oid) LIKE '% WHEN (consultation_should_create_app_user_v1(new.id, new.email)) %') THEN
    RAISE EXCEPTION 'CONSULTATION_REGISTRATION_NOT_INSTALLED';
  END IF;
  IF p_token IS NULL OR p_token!~'^[0-9a-f]{64}$' OR v_email IS NULL OR length(v_email)>320 THEN
    RAISE EXCEPTION 'CONSULTATION_INVITATION_UNAVAILABLE';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('consultation-registration:'||v_email,0));
  SELECT * INTO i FROM consultation.invitations
    WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') FOR UPDATE;
  IF NOT FOUND OR i.recipient_email IS DISTINCT FROM v_email OR i.revoked_at IS NOT NULL
    OR i.redeemed_by IS NOT NULL OR i.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'CONSULTATION_INVITATION_UNAVAILABLE';
  END IF;
  SELECT id,email_confirmed_at INTO existing_id,confirmed FROM auth.users WHERE lower(btrim(auth.users.email))=v_email LIMIT 1;
  SELECT * INTO r FROM consultation.account_registrations WHERE recipient_email=v_email FOR UPDATE;
  IF existing_id IS NOT NULL AND (r.auth_user_id IS DISTINCT FROM existing_id OR confirmed IS NOT NULL) THEN
    RETURN jsonb_build_object('state','existing');
  END IF;
  IF r.auth_user_id IS NOT NULL AND (r.last_attempt_at>clock_timestamp()-interval '60 seconds'
    OR (r.window_started_at>clock_timestamp()-interval '24 hours' AND r.attempts>=5)) THEN
    RAISE EXCEPTION 'CONSULTATION_REGISTRATION_RATE_LIMIT';
  END IF;
  IF r.auth_user_id IS NOT NULL AND r.consumed_at IS NOT NULL AND existing_id IS NULL THEN
    RAISE EXCEPTION 'CONSULTATION_REGISTRATION_UNAVAILABLE'; -- deleted identities are never recreated
  END IF;
  INSERT INTO consultation.account_registrations(recipient_email,invitation_id,last_attempt_at,window_started_at,attempts)
    VALUES(v_email,i.id,clock_timestamp(),clock_timestamp(),1)
    ON CONFLICT(recipient_email) DO UPDATE SET invitation_id=i.id,last_attempt_at=clock_timestamp(),
      attempts=CASE WHEN account_registrations.window_started_at<=clock_timestamp()-interval '24 hours' THEN 1 ELSE account_registrations.attempts+1 END,
      window_started_at=CASE WHEN account_registrations.window_started_at<=clock_timestamp()-interval '24 hours' THEN clock_timestamp() ELSE account_registrations.window_started_at END
    RETURNING * INTO r;
  RETURN jsonb_build_object('state',CASE WHEN existing_id IS NULL THEN 'create' ELSE 'verify' END,'userId',r.auth_user_id,'email',r.recipient_email);
END $$;
REVOKE ALL ON FUNCTION public.consultation_reserve_account_v1(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.consultation_reserve_account_v1(text,text) TO service_role;
COMMIT;
