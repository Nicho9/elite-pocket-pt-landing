-- REVIEW PROPOSAL ONLY. Not applied to any shared or production database.
-- Dependency for /admin/newsletter sorting and registration filters.
-- Replaces only audience filter validation/matching and the paginated directory.
-- Eligibility, contact/date authority, campaign processing, delivery, scheduling,
-- commercial/marketing reporting, grants, and stored selections remain unchanged.
-- Existing SECURITY DEFINER and ACLs are retained by CREATE OR REPLACE.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF to_regprocedure('public.newsletter_directory_v1(jsonb)') IS NULL
 OR to_regprocedure('newsletter_delivery.validate_filters(jsonb)') IS NULL
 OR to_regprocedure('newsletter_delivery.matches_filters(jsonb,jsonb)') IS NULL
 THEN RAISE EXCEPTION 'audience_prerequisites_missing'; END IF;
END $$;

CREATE OR REPLACE FUNCTION newsletter_delivery.validate_filters(f jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
BEGIN
 IF f IS NULL OR jsonb_typeof(f)<>'object' OR EXISTS(SELECT FROM jsonb_each(f) x WHERE x.key NOT IN('search','source','membership','commercial','status','registeredFrom','registeredThrough') OR jsonb_typeof(x.value)<>'string')
 OR length(coalesce(f->>'search',''))>150 OR length(coalesce(f->>'source',''))>150
 OR coalesce(f->>'membership','') NOT IN('','lead_only','active_member','trial_member','app_user_no_clear_membership','expired_or_inactive_member','complimentary','partnership','internal_test','vip','lifting_zone')
 OR coalesce(f->>'commercial','') NOT IN('','paying','introductory_trial','free_voucher','discounted','full_price','cancelled','expired','unverified')
 OR coalesce(f->>'status','') NOT IN('','subscribed','unsubscribed','suppressed','eligible') THEN RAISE EXCEPTION 'invalid_audience_filters'; END IF;
 IF f ? 'registeredFrom' OR f ? 'registeredThrough' THEN
  IF NOT (f ? 'registeredFrom' AND f ? 'registeredThrough')
   OR (f->>'registeredFrom') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   OR (f->>'registeredThrough') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   OR (f->>'registeredFrom')<'0001-01-01' OR (f->>'registeredThrough')>'9999-12-31'
   OR (f->>'registeredFrom')>(f->>'registeredThrough') THEN RAISE EXCEPTION 'invalid_registration_range'; END IF;
  BEGIN
   IF to_char((f->>'registeredFrom')::date,'YYYY-MM-DD')<>f->>'registeredFrom'
    OR to_char((f->>'registeredThrough')::date,'YYYY-MM-DD')<>f->>'registeredThrough'
    THEN RAISE EXCEPTION 'invalid_registration_range'; END IF;
  EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'invalid_registration_range'; END;
 END IF;
 RETURN f;
END $$;

CREATE OR REPLACE FUNCTION newsletter_delivery.matches_filters(r jsonb,f jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT (coalesce(f->>'search','')='' OR strpos(lower(concat(r->>'name',' ',r->>'email')),lower(f->>'search'))>0)
 AND (coalesce(f->>'source','')='' OR (r->'newsletterSources') ? (f->>'source'))
 AND (coalesce(f->>'membership','')='' OR r->>'audienceSegment'=f->>'membership' OR (r->'designations') ? (f->>'membership'))
 AND (coalesce(f->>'commercial','')='' OR (r->>'commercialAvailable'='true' AND
  CASE WHEN f->>'commercial'='unverified' THEN r->>'hasAppAccount'='true' AND r->'commercial'='[]'::jsonb ELSE (r->'commercial') ? (f->>'commercial') END))
 AND (coalesce(f->>'status','')='' OR CASE f->>'status'
  WHEN 'subscribed' THEN r->>'newsletterActive'='true' WHEN 'unsubscribed' THEN r->>'newsletterActive'='false'
  WHEN 'suppressed' THEN r->>'suppressed'='true' WHEN 'eligible' THEN r->>'eligible'='true' ELSE false END)
 -- registeredAt is the unchanged contact_rows() authority: earliest signup.created_date.
 -- An exclusive next-midnight upper bound includes the entire final day, even microseconds.
 AND (NOT (f ? 'registeredFrom') OR (
  (r->>'registeredAt')::timestamptz >= ((f->>'registeredFrom')::date::timestamp AT TIME ZONE 'Asia/Dubai')
  AND (r->>'registeredAt')::timestamptz < (((f->>'registeredThrough')::date + 1)::timestamp AT TIME ZONE 'Asia/Dubai')
 ))
$$;

CREATE OR REPLACE FUNCTION public.newsletter_directory_v1(p jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f jsonb:=CASE WHEN p ? 'audience' THEN newsletter_delivery.resolve_filters(p->>'audience') ELSE newsletter_delivery.validate_filters(coalesce(p->'filters','{}')) END; rows jsonb; filtered jsonb; off_at integer:=coalesce((p->>'offset')::int,0); result jsonb; sort_at text:=coalesce(p->>'sort','date_newest');
BEGIN
 IF sort_at NOT IN('date_newest','date_oldest','name_asc','name_desc') THEN RAISE EXCEPTION 'invalid_audience_sort'; END IF;
 IF off_at<0 THEN RAISE EXCEPTION 'invalid_page'; END IF;
 SELECT coalesce(jsonb_agg(r ORDER BY r->>'email'),'[]') INTO rows FROM newsletter_delivery.contact_rows() r;
 IF coalesce(f->>'commercial','')<>'' AND EXISTS(SELECT FROM jsonb_array_elements(rows) r WHERE r->>'commercialAvailable'<>'true') THEN RAISE EXCEPTION 'commercial_unavailable'; END IF;
 SELECT coalesce(jsonb_agg(r ORDER BY
  CASE WHEN sort_at='date_newest' THEN (r->>'registeredAt')::timestamptz END DESC NULLS LAST,
  CASE WHEN sort_at='date_oldest' THEN (r->>'registeredAt')::timestamptz END ASC NULLS LAST,
  CASE WHEN sort_at='name_asc' THEN lower(nullif(btrim(r->>'name'),'')) END COLLATE "C" ASC NULLS LAST,
  CASE WHEN sort_at='name_desc' THEN lower(nullif(btrim(r->>'name'),'')) END COLLATE "C" DESC NULLS LAST,
  (r->>'email') COLLATE "C" ASC),'[]') INTO filtered FROM jsonb_array_elements(rows) r WHERE newsletter_delivery.matches_filters(r,f);
 result:=jsonb_build_object('schemaVersion',1,'filters',f,'sort',sort_at,'registrationDateFilters',true,'totalContacts',jsonb_array_length(rows),
  'totalActive',(SELECT count(*) FROM jsonb_array_elements(rows) r WHERE r->>'newsletterActive'='true' AND r->>'internal'='false'),
  'totalEligible',(SELECT count(*) FROM jsonb_array_elements(rows) r WHERE r->>'eligible'='true'),
  'filteredCount',jsonb_array_length(filtered),'eligibleCount',(SELECT count(*) FROM jsonb_array_elements(filtered) r WHERE r->>'eligible'='true'),
  'commercialAvailable',NOT EXISTS(SELECT FROM jsonb_array_elements(rows) r WHERE r->>'commercialAvailable'<>'true'),
  'pageSize',50,'offset',off_at,
  'sources',(SELECT coalesce(jsonb_agg(DISTINCT s ORDER BY s),'[]') FROM jsonb_array_elements(rows) r CROSS JOIN LATERAL jsonb_array_elements_text(r->'newsletterSources') s WHERE s IS NOT NULL),
  'rows',(SELECT coalesce(jsonb_agg(r ORDER BY ordinal),'[]') FROM(SELECT r,ordinal FROM jsonb_array_elements(filtered) WITH ORDINALITY AS entries(r,ordinal) ORDER BY ordinal OFFSET off_at LIMIT 50)x));
 RETURN result;
END $$;
COMMIT;
