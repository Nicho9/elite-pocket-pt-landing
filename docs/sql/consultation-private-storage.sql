-- Owner execution only. No app tables, shared Auth behavior or existing shared policies are changed.
BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
     OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='storage.buckets'::regclass AND relrowsecurity) THEN
    RAISE EXCEPTION 'Storage RLS must already be enabled. No shared setting was changed.';
  END IF;
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='consultation-reports' AND name<>'consultation-reports') THEN
    RAISE EXCEPTION 'Consultation bucket identity conflict';
  END IF;
END $$;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('consultation-reports','consultation-reports',false,20000000,ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public=false, file_size_limit=20000000, allowed_mime_types=ARRAY['application/pdf'];

-- Restrictive fences apply only to this bucket, including when older permissive
-- policies grant broad access elsewhere. The server service role bypasses RLS;
-- clients and consultation admins must use the authenticated website gateway.
DROP POLICY IF EXISTS consultation_private_objects ON storage.objects;
CREATE POLICY consultation_private_objects ON storage.objects
  AS RESTRICTIVE FOR ALL TO anon,authenticated
  USING (bucket_id IS DISTINCT FROM 'consultation-reports')
  WITH CHECK (bucket_id IS DISTINCT FROM 'consultation-reports');

DROP POLICY IF EXISTS consultation_private_bucket ON storage.buckets;
CREATE POLICY consultation_private_bucket ON storage.buckets
  AS RESTRICTIVE FOR ALL TO anon,authenticated
  USING (id IS DISTINCT FROM 'consultation-reports')
  WITH CHECK (id IS DISTINCT FROM 'consultation-reports');

COMMIT;
