-- Roadmap Phase 2 sample data: named roles with terms, and a sub-circle.
-- Knowledge Building: Noah leads, Amara is Delegate (term to mid-2027), Leo is Secretary (term ended).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role, term_ends_on, assigned_by) VALUES
  (2, 103, 'leader', NULL, 1),
  (2, 104, 'delegate', '2027-06-30', 1),
  (2, 105, 'secretary', '2026-11-30', 1);

-- Policy: Rina is Delegate (so she's also in Central Circle automatically).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role, term_ends_on, assigned_by) VALUES
  (3, 106, 'delegate', '2027-12-31', 1);

-- Seeds load after migrations, so give each other circle one Leader here too: the most
-- recently joined of its seeded leads (one holder per role per circle; the database refuses more).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role)
SELECT circle_id, user_id, 'leader' FROM (
  SELECT circle_id, user_id,
         ROW_NUMBER() OVER (PARTITION BY circle_id ORDER BY joined_at DESC, user_id DESC) AS n
  FROM circle_members WHERE role = 'lead'
) WHERE n = 1;

-- Keep the older "lead" flag in step with named roles.
UPDATE circle_members SET role = 'member'
WHERE role = 'lead' AND NOT EXISTS (
  SELECT 1 FROM circle_role_assignments ra
  WHERE ra.circle_id = circle_members.circle_id AND ra.user_id = circle_members.user_id
);
UPDATE circle_members SET role = 'lead'
WHERE EXISTS (
  SELECT 1 FROM circle_role_assignments ra
  WHERE ra.circle_id = circle_members.circle_id AND ra.user_id = circle_members.user_id
);
INSERT OR IGNORE INTO user_roles (user_id, role_id)
SELECT DISTINCT ra.user_id, r.id FROM circle_role_assignments ra JOIN roles r ON r.name = 'circle_lead';

-- Liberating Tools is a sub-circle of Knowledge Building.
UPDATE circles SET parent_circle_id = 2 WHERE id = 4 AND parent_circle_id IS NULL;
