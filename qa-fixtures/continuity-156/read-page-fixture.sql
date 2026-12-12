-- SSE-026F: candidate query only; do not install or run against production.
-- Parameters: $1 trusted server-derived clinic ID, $2 after bigint,
-- $3 fixed upper bigint or NULL for first page, $4 validated limit (1..1000).
-- One SQL statement provides a consistent snapshot of committed clock and rows.
-- Internal only. Never send raw IDs or feed entries to untrusted callers.
WITH clock AS (
 SELECT COALESCE((SELECT last_seq FROM md_sync_candidate.clinic_clock WHERE clinic_id=$1),0::bigint) AS head
), page_window AS (
 SELECT head, COALESCE($3::bigint,head) AS upper_seq FROM clock
)
SELECT w.head::text AS head, w.upper_seq::text AS upper,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('seq', p.seq::text, 'entityType',p.entity_type,'entityId',p.entity_id,'operation',p.operation) ORDER BY p.seq)
 FROM (SELECT seq,entity_type,entity_id,operation FROM md_sync_candidate.change_log
 WHERE clinic_id=$1 AND seq>$2::bigint AND seq<=w.upper_seq
 ORDER BY seq LIMIT $4::int) p), '[]'::jsonb) AS rows
FROM page_window w;
