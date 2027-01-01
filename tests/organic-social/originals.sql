-- Run against a local database with the organic originals migration installed.
-- No account rows, provider requests or writes are required.
begin read only;
set local search_path = marketing_attribution, pg_catalog;
set local plpgsql.check_asserts = on;
do $$
declare
  p content_publications;
  a jsonb;
  b jsonb;
  caption text := repeat('A detailed account of the route, the terrain and the climb before sunrise. ', 6);
  url text := 'https://media.zernio.com/media/1798000000000_abcd0123456789ff_original.mp4';
begin
  p.asset_id:=gen_random_uuid();
  p.account_id:=gen_random_uuid();
  p.platform:='instagram';
  p.published_at:='2026-12-01 03:00:00Z';
  p.status:='published';
  p.provider_metadata:=jsonb_build_object('provider','zernio','contentType','reel',
    'videoDurationSeconds',39,'caption',caption);
  a:=organic_video_evidence(p);
  p.account_id:=gen_random_uuid();
  p.asset_id:=gen_random_uuid();
  p.platform:='facebook';
  p.published_at:=p.published_at+interval '8 seconds';
  p.provider_metadata:=p.provider_metadata-'videoDurationSeconds';
  b:=organic_video_evidence(p);
  assert organic_video_match(a,b)='Meta cross-post';
  p.platform:='youtube';
  p.published_at:=p.published_at+interval '12 days';
  p.provider_metadata:=p.provider_metadata||jsonb_build_object('videoDurationSeconds',40,
    'caption',E'A different title\n\n'||caption||' #walking','zernioPostId','batch-B');
  b:=organic_video_evidence(p);
  assert organic_video_match(a||'{"batch":"batch-A"}',b)='text and runtime';
  assert organic_video_match(a,b||'{"seconds":51}') is null;
  assert organic_video_match(a,b-'published') is null;
  p.provider_metadata:=p.provider_metadata||jsonb_build_object('caption','Another video entirely');
  assert organic_video_match(a,organic_video_evidence(p)) is null;
  assert organic_video_match(a||'{"batch":"batch-B"}',organic_video_evidence(p)) is null;
  p.provider_metadata:=p.provider_metadata||jsonb_build_object('caption',left(caption,215)||repeat('An unrelated finish. ',20));
  assert organic_video_match(a,organic_video_evidence(p)) is null;
  p.provider_metadata:=p.provider_metadata||jsonb_build_object('previewUrl',url||'?signature=old');
  b:=organic_video_evidence(p);
  p.published_at:=p.published_at+interval '5 months';
  p.asset_id:=gen_random_uuid();
  p.provider_metadata:=p.provider_metadata||jsonb_build_object('caption','An edited title',
    'zernioPostId','another-batch','previewUrl',url||'?signature=new');
  assert organic_video_match(b,organic_video_evidence(p))='source media';
  p.provider_metadata:=p.provider_metadata||'{"contentType":"story"}';
  assert organic_video_evidence(p) is null;
  p.provider_metadata:=p.provider_metadata||'{"contentType":"video","isAd":true}';
  assert organic_video_evidence(p) is null;
  p.provider_metadata:=p.provider_metadata||'{"isAd":false,"isOwner":false}';
  assert organic_video_evidence(p) is null;
end $$;
rollback;
