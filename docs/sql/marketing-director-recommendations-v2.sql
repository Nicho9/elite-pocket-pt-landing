BEGIN;

CREATE FUNCTION public.marketing_director_recommendations_v2(
    p_status text DEFAULT NULL,
    p_priority text DEFAULT NULL,
    p_before timestamptz DEFAULT NULL,
    p_before_id uuid DEFAULT NULL,
    p_limit integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    result jsonb;
    totals jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1 FROM public."User"
        WHERE id = auth.uid() AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'admin_required'
        USING ERRCODE = '42501';
    END IF;

    IF p_limit IS NULL
        OR p_limit < 1
        OR p_limit > 5
        OR (
            p_status IS NOT NULL
            AND p_status NOT IN (
                'New', 'Reviewed', 'Accepted', 'Dismissed'
            )
        )
        OR (
            p_priority IS NOT NULL
            AND p_priority NOT IN ('Low', 'Medium', 'High')
        )
        OR (p_before IS NULL) <> (p_before_id IS NULL)
    THEN
        RAISE EXCEPTION 'invalid_request'
        USING ERRCODE = '22023';
    END IF;

    SELECT jsonb_build_object(
        'total', count(*),
        'new', count(*) FILTER (WHERE review_status = 'New'),
        'reviewed', count(*) FILTER (WHERE review_status = 'Reviewed'),
        'accepted', count(*) FILTER (WHERE review_status = 'Accepted'),
        'dismissed', count(*) FILTER (WHERE review_status = 'Dismissed'),
        'high', count(*) FILTER (WHERE payload->>'priority' = 'High'),
        'medium', count(*) FILTER (WHERE payload->>'priority' = 'Medium'),
        'low', count(*) FILTER (WHERE payload->>'priority' = 'Low'),
        'latest_recommendation_at', max(created_at)
    )
    INTO totals
    FROM mcp.drafts
    WHERE payload_version = 2;

    SELECT coalesce(
        jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC, d.id DESC),
        '[]'::jsonb
    )
    INTO result
    FROM (
        SELECT
            id,
            payload,
            evidence_snapshot,
            review_status,
            review_version,
            created_at,
            reviewed_at
        FROM mcp.drafts
        WHERE payload_version = 2
        AND (p_status IS NULL OR review_status = p_status)
        AND (p_priority IS NULL OR payload->>'priority' = p_priority)
        AND (
            p_before IS NULL
            OR (created_at, id) < (p_before, p_before_id)
        )
        ORDER BY created_at DESC, id DESC
        LIMIT p_limit + 1
    ) d;

    INSERT INTO mcp.audit(request_id, event, outcome, subject)
    VALUES(
        gen_random_uuid(),
        'recommendation_list_v2',
        'success',
        auth.uid()::text
    );

    RETURN jsonb_build_object(
        'schema_version', 2,
        'items', result,
        'totals', totals,
        'page_size', p_limit
    );
END;
$function$;

REVOKE ALL ON FUNCTION
public.marketing_director_recommendations_v2(
    text, text, timestamptz, uuid, integer
)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
public.marketing_director_recommendations_v2(
    text, text, timestamptz, uuid, integer
)
TO authenticated;

COMMIT;
