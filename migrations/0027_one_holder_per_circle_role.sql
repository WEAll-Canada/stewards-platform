-- One holder per named role per circle, older data included (Roadmap Q2.2, Q2.8; Q2.9 replaced
-- 2026-12-18: circles with several Leaders from before Phase 2 keep only one).
--
-- Where a circle has several holders of the same role, the most recently assigned one stays:
-- newest assignment first, then whoever joined the circle most recently, then the newest row.
-- The others keep their circle membership as plain Members. Each change is written to the
-- activity log, and a unique index then makes the database refuse a second holder.

-- 1. Record who loses a role, before removing it.
INSERT INTO activity_log (actor_id, action, subject_type, subject_id, detail, created_at)
SELECT NULL, 'circle.role_removed', 'circle', CAST(ranked.circle_id AS TEXT),
       ranked.person || ' is no longer ' ||
         CASE ranked.role WHEN 'leader' THEN 'Leader' WHEN 'delegate' THEN 'Delegate'
              WHEN 'facilitator' THEN 'Facilitator' ELSE 'Secretary' END ||
         ' of ' || ranked.circle_name ||
         ' (only one per circle; the most recently assigned, ' || ranked.keeper || ', stays).',
       strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
FROM (
  SELECT ra.circle_id, ra.role, c.name AS circle_name,
         COALESCE(NULLIF(p.display_name, ''), u.email) AS person,
         ROW_NUMBER() OVER w AS n,
         FIRST_VALUE(COALESCE(NULLIF(p.display_name, ''), u.email)) OVER w AS keeper
  FROM circle_role_assignments ra
  JOIN circles c ON c.id = ra.circle_id
  JOIN users u ON u.id = ra.user_id
  LEFT JOIN profiles p ON p.user_id = u.id
  LEFT JOIN circle_members cm ON cm.circle_id = ra.circle_id AND cm.user_id = ra.user_id
  WINDOW w AS (
    PARTITION BY ra.circle_id, ra.role
    ORDER BY ra.created_at DESC, COALESCE(cm.joined_at, '') DESC, ra.id DESC
    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
  )
) ranked
WHERE ranked.n > 1;

-- 2. Remove the extra holders (same ordering as above).
DELETE FROM circle_role_assignments
WHERE id IN (
  SELECT id FROM (
    SELECT ra.id,
           ROW_NUMBER() OVER (
             PARTITION BY ra.circle_id, ra.role
             ORDER BY ra.created_at DESC, COALESCE(cm.joined_at, '') DESC, ra.id DESC
           ) AS n
    FROM circle_role_assignments ra
    LEFT JOIN circle_members cm ON cm.circle_id = ra.circle_id AND cm.user_id = ra.user_id
  )
  WHERE n > 1
);

-- 3. Keep the older "lead" flag in step: 'lead' only while someone holds a named role there.
UPDATE circle_members SET role = 'member'
WHERE role = 'lead'
  AND NOT EXISTS (
    SELECT 1 FROM circle_role_assignments ra
    WHERE ra.circle_id = circle_members.circle_id AND ra.user_id = circle_members.user_id
  );

-- 4. From now on the database itself allows only one holder of each role per circle.
CREATE UNIQUE INDEX idx_circle_role_assignments_one_holder ON circle_role_assignments (circle_id, role);
