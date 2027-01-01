-- Private publication -> original assignment. Never rewrite assets, campaigns,
-- metrics or provider payloads. Run in one transaction with the normal migrator.
create table marketing_attribution.organic_video_links (
  publication_id uuid primary key references marketing_attribution.content_publications(id) on delete cascade,
  original_id uuid not null,
  reason text not null,
  evidence jsonb not null
);
alter table marketing_attribution.organic_video_links enable row level security;
revoke all on marketing_attribution.organic_video_links from public, anon, authenticated, service_role;
create index organic_video_original on marketing_attribution.organic_video_links(original_id);

-- Store signatures, not raw captions, expiring URLs or engagement. A signed
-- CDN thumbnail or common poster alone is never an original video identifier.
create function marketing_attribution.organic_video_evidence(p marketing_attribution.content_publications)
returns jsonb language plpgsql stable set search_path=pg_catalog set timezone='UTC' as $$
declare
  meta jsonb := p.provider_metadata;
  body text := coalesce(nullif(trim(p.caption),''),meta->>'caption','');
  runtime text := meta->>'videoDurationSeconds';
  source text := split_part(split_part(meta->>'previewUrl','?',1),'#',1);
begin
  if p.status is distinct from 'published' or meta->>'provider' is distinct from 'zernio'
    or coalesce(nullif(meta->>'contentType',''),p.publication_format,'') not in ('video','reel')
    or meta->>'isAd'='true' or meta->>'isOwner'='false' then return null; end if;
  if p.platform='youtube' then body:=regexp_replace(body,E'^[^\\n]+\\r?\\n\\s*\\n',''); end if;
  body:=regexp_replace(lower(normalize(body,NFKC)),'https?://\S+|[#@]\S+','','g');
  body:=trim(regexp_replace(translate(body,'’''',''),'[^[:alnum:]]+',' ','g'));
  return jsonb_strip_nulls(jsonb_build_object(
    'asset',p.asset_id, 'account',p.account_id, 'network',p.platform,
    'published',extract(epoch from p.published_at),
    'batch',nullif(meta->>'zernioPostId',''),
    'source',case when source ~ '^https://media\.zernio\.com/media/[0-9]{10,}_[a-f0-9]{12,}_.+\.mp4$' then source end,
    'seconds',case when runtime ~ '^[0-9]{1,6}(\.[0-9]+)?$' then nullif(runtime::numeric,0) end,
    'caption',case when length(body)>=10 then md5(body) end,
    'lead',case when length(body)>=100 then md5(left(body,100)) end,
    'middle',case when length(body)>=300 then md5(substring(body from 101 for 100)) end,
    'tail',case when length(body)>=200 then md5(right(body,100)) end
  ));
end $$;

-- A provider post references one publishing operation. Require independent
-- compatibility for its videos. A native cross-post can lack a batch or runtime.
create function marketing_attribution.organic_video_match(a jsonb,b jsonb)
returns text language sql immutable strict set search_path=pg_catalog as $$
  with signals as (select
    abs((a->>'published')::numeric-(b->>'published')::numeric) as gap,
    abs((a->>'seconds')::numeric-(b->>'seconds')::numeric) as delta,
    a->>'account'<>b->>'account' as different,
    a->>'caption'=b->>'caption' as exact,
    a->>'lead'=b->>'lead' as opening,
    a->>'middle'=b->>'middle' as middle_part,
    a->>'tail'=b->>'tail' as ending)
  select case
    when a->>'asset'=b->>'asset' then 'shared asset'
    when a->>'source'=b->>'source' then 'source media'
    when delta>1.5 then null
    when a->>'batch'=b->>'batch' and different and
      (exact or opening or ending or (gap<=900 and not (a ? 'caption' and b ? 'caption'))) then 'provider publication'
    when different and gap<=30 and (exact or (opening and middle_part)) and
      array[a->>'network',b->>'network'] @> array['instagram','facebook'] then 'Meta cross-post'
    when not different and exact and opening and ending and delta<=1.5 and gap<=36*3600
      and (a ? 'batch' or b ? 'batch') then 'text and runtime'
    when different and gap<=30*86400 and delta<=1.5 and
      (opening and exact or ending and (opening or middle_part)) then 'text and runtime'
    when different and gap<=36*3600 and opening and (exact or ending) and
      (a ? 'batch' or b ? 'batch' or gap<=120 or
       (exact and array[a->>'network',b->>'network'] @> array['instagram','facebook'])) then 'publication sequence'
    end from signals
$$;

-- Serialise only association changes, including concurrent account imports.
-- Links are sticky when later observations lose a duration, batch or caption.
create function marketing_attribution.resolve_organic_video(p marketing_attribution.content_publications)
returns void language plpgsql set search_path=pg_catalog as $$
declare
  e jsonb := marketing_attribution.organic_video_evidence(p);
  prior marketing_attribution.organic_video_links%rowtype;
  roots uuid[];
  root uuid;
  why text;
begin
  if e is null then return; end if;
  select * into prior from marketing_attribution.organic_video_links where publication_id=p.id;
  -- Preserve the original source and text signatures through sparse refreshes.
  if prior.evidence is not null then
    e:=e || prior.evidence;
    if prior.evidence=e then return; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('marketing_attribution.organic_video_links',0));
  -- Match against all publications, including both copies on the same Page.
  -- Do not infer an edge between competing originals on weak evidence.
  with matches as materialized (
    select original_id,marketing_attribution.organic_video_match(e,evidence) as basis
    from marketing_attribution.organic_video_links where publication_id<>p.id
  ), ranked as (
    select *,case when basis in ('source media','shared asset') then 1
                  when basis in ('provider publication','Meta cross-post') then 2 else 3 end as priority
    from matches where basis is not null
  )
  select array_agg(distinct original_id), (array_agg(basis order by priority,basis))[1]
    into roots,why from ranked;
  if cardinality(roots)>1 then
    -- Authoritative sources outrank text. Never merge different candidate
    -- originals solely because an incoming post resembles both.
    select array_agg(distinct original_id) into roots
    from marketing_attribution.organic_video_links l
    where l.original_id=any(roots)
      and (marketing_attribution.organic_video_match(e,l.evidence) in
        ('shared asset','source media','provider publication','Meta cross-post')
        -- A direct cross-post can arrive after a second copy on its Page.
        -- Bridge only with a confirmed source edge plus an independent
        -- full-length text and runtime match to the other publication.
        or (why in ('shared asset','source media','provider publication','Meta cross-post')
            and e->>'caption'=l.evidence->>'caption' and e ? 'tail'
            and marketing_attribution.organic_video_match(e,l.evidence)='text and runtime'));
    if roots is null then why:='ambiguous'; end if;
  end if;
  -- A copy with no reported runtime must not bridge contradictory runtimes.
  if why not in ('shared asset','source media') and roots is not null and (
    select max(seconds)-min(seconds)>1.5 from (
      select (l.evidence->>'seconds')::numeric seconds
      from marketing_attribution.organic_video_links l where l.original_id=any(roots) or l.original_id=prior.original_id
      union all select (e->>'seconds')::numeric
    ) known
  ) then roots:=null; why:='runtime conflict'; end if;
  if prior.original_id is not null and roots is not null and not prior.original_id=any(roots)
    and why not in ('shared asset','source media','text and runtime','provider publication','Meta cross-post')
    then roots:=null; end if;
  roots:=array_append(roots,prior.original_id);
  select l.original_id into root from marketing_attribution.organic_video_links l
    join marketing_attribution.content_publications q on q.id=l.publication_id
    where l.original_id=any(roots) order by q.created_at,q.id limit 1;
  -- The original has its own identity even for a single direct upload.
  root:=coalesce(root,gen_random_uuid());
  update marketing_attribution.organic_video_links set original_id=root
    where original_id=any(roots) and original_id<>root;
  insert into marketing_attribution.organic_video_links(publication_id,original_id,reason,evidence)
  values(p.id,root,coalesce(why,'independent'),e)
  on conflict (publication_id) do update set original_id=excluded.original_id,evidence=excluded.evidence,
    reason=case when prior.original_id=root then prior.reason else excluded.reason end;
end $$;

create function marketing_attribution.associate_organic_video()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  perform marketing_attribution.resolve_organic_video(new);
  return new;
end $$;
revoke all on function marketing_attribution.organic_video_evidence(marketing_attribution.content_publications),
  marketing_attribution.organic_video_match(jsonb,jsonb),
  marketing_attribution.resolve_organic_video(marketing_attribution.content_publications),
  marketing_attribution.associate_organic_video() from public, anon, authenticated, service_role;

create trigger organic_video_association after insert or update of provider_metadata, asset_id,
  published_at, caption, status, publication_format on marketing_attribution.content_publications
  for each row when (new.provider_metadata->>'provider'='zernio')
  execute function marketing_attribution.associate_organic_video();

-- Backfill once, oldest source publication first. Replaying an unchanged row is a no-op.
do $$
declare p marketing_attribution.content_publications%rowtype;
begin
  for p in select * from marketing_attribution.content_publications
    where provider_metadata->>'provider'='zernio' order by published_at,id
  loop perform marketing_attribution.resolve_organic_video(p); end loop;
end $$;

-- Reviewed historic media, including the three existing editorial links.
-- These UUIDs are publication records, never analytics values or caption rules.
-- Only reconcile pairs present in this catalogue. All source rows stay intact.
do $$
declare pair record;
begin
  for pair in select * from (values
    ('d0cf246d-d560-4439-9738-7549e77b4f99','301155a2-91bf-4a17-8820-edaefdde64c1'), -- Protein myths
    ('228546ce-f6a2-41f5-b939-ea376b588f15','1ba9fe19-73da-44bb-881e-ebd5efb2577b'), -- Nutrition timing
    ('e2f57376-856f-4b74-b975-bb9c0dae4c09','e737920e-eebd-4440-8ea1-438a76a17ab9'), -- Apple pie shake
    ('80d4b73e-8e67-44c3-8229-7dcb86a62bd7','b44abc14-a1f3-4e9c-bc8f-b140b252a2cd'), -- Christmas carry
    ('5e4e4175-2e42-452f-9a62-915f174df6e0','92e2cddc-e1e7-4844-ab6e-c2985fdab8d4'), -- Planning for 70
    ('7f19b6cd-546e-4570-bfa6-ab8047148eda','77ff088b-6055-4558-92e2-d84e9817e062'), -- Landmine press
    ('543614b2-6887-4ee5-bf18-28c4f112c569','13440398-dcb5-4271-83bb-294239ba06f2'), -- Plant-based protein
    ('97314529-d8ea-42f9-9d14-bb5b3cc1f8db','13440398-dcb5-4271-83bb-294239ba06f2'),
    ('3114c888-33a3-4551-9bc6-ef010b3f2db8','3ad121aa-c434-4319-9083-7cafd2b5d03e'), -- Three strength exercises
    ('007c8e81-2624-476c-8c56-5a65aa0cbd46','3ad121aa-c434-4319-9083-7cafd2b5d03e'),
    ('e241d3c4-d0b4-4ee1-93ba-cbf302133132','4e75006c-7e16-4107-8408-e396512719f1'), -- Protein quality
    ('b8eff27e-5910-4834-a1da-90df73574549','aab82f98-d3e2-4bc0-8d00-cfde66a345f9')  -- Nutrition habits
  ) as reviewed(copy_id,anchor_id)
  loop
    update marketing_attribution.organic_video_links l
      set original_id=anchor.original_id, reason='reviewed media'
      from marketing_attribution.organic_video_links c, marketing_attribution.organic_video_links anchor
      where c.publication_id=pair.copy_id::uuid and anchor.publication_id=pair.anchor_id::uuid
        and l.original_id=c.original_id and l.original_id<>anchor.original_id;
  end loop;
end $$;

CREATE OR REPLACE FUNCTION public.marketing_organic_posts_v1()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
 SET "TimeZone" TO 'UTC'
AS $function$
WITH rows AS (
  SELECT p.id, p.account_id, p.asset_id, p.platform, p.published_at,
    p.external_publication_id AS native_id, p.provider_metadata->>'permalink' AS permalink,
    CASE WHEN coalesce(nullif(p.provider_metadata->>'contentType',''),p.publication_format) IN ('video','reel')
      THEN l.original_id END AS original_content_id,
    nullif(p.provider_metadata->>'zernioPostId','') AS post_id,
    coalesce(nullif(p.provider_metadata->>'contentType',''), p.publication_format) AS format,
    CASE WHEN c.title NOT LIKE 'Imported % publication %' THEN nullif(trim(c.title),'') END AS title,
    coalesce(nullif(trim(p.caption),''), nullif(trim(p.provider_metadata->>'caption'),'')) AS caption,
    p.provider_metadata->>'thumbnailUrl' AS thumbnail_url,
    p.provider_metadata->'videoDurationSeconds' AS duration_seconds,
    p.provider_metadata->>'thumbnailAlternate' AS thumbnail_alternate,
    CASE WHEN p.platform='linkedin' OR p.provider_metadata->>'thumbnailUrl' IS NULL
      THEN p.provider_metadata->>'previewUrl' END AS preview_url,
    m.views, m.view_reason, m.source_as_of, m.observed_at, m.stale
  FROM marketing_attribution.content_publications p
  LEFT JOIN marketing_attribution.organic_video_links l ON l.publication_id=p.id
  JOIN marketing_attribution.content_assets c ON c.id=p.asset_id
  JOIN marketing_attribution.integrations i ON i.social_account_id=p.account_id
    AND i.provider='zernio' AND i.integration_type='organic_social'
  LEFT JOIN LATERAL (
    -- Match the detailed report's latest valid lifetime value. Never add snapshots.
    SELECT CASE WHEN availability='available' THEN metric_value END AS views,
      CASE WHEN availability <> 'available' THEN provenance->>'unavailableReason' END AS view_reason,
      source_as_of, observed_at, coalesce(provenance->>'stale'='true',false)
        OR provenance->>'staleSince' IS NOT NULL AS stale
    FROM marketing_attribution.performance_metrics
    WHERE publication_id=p.id AND account_id=p.account_id AND metric_name='posts.views'
      AND measurement_basis='cumulative' AND unit='count'
      AND period_from IS NULL AND period_to IS NULL
    ORDER BY (availability='available') DESC, coalesce(source_as_of,observed_at) DESC,
      observed_at DESC, id DESC LIMIT 1
  ) m ON true
  WHERE p.status='published' AND p.provider_metadata->>'provider'='zernio'
    AND coalesce(p.provider_metadata->>'isAd','false') <> 'true'
    AND coalesce(p.provider_metadata->>'isOwner','true') <> 'false'
  ORDER BY p.published_at DESC NULLS LAST, p.id
)
SELECT jsonb_build_object('schema_version',1,'retrieved_at',statement_timestamp(),
  'publications',coalesce(jsonb_agg(to_jsonb(rows) ORDER BY published_at DESC NULLS LAST,id),'[]'::jsonb))
FROM rows;
$function$
;
