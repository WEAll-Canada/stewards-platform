-- A circle may have several Leaders (client request 2026-12-21). Delegate, Facilitator and
-- Secretary still have one holder per circle.
--
-- Replaces the one-holder-per-role index from 0027 with one that leaves Leader out.
-- The (circle_id, role) lookups stay indexed by idx_circle_role_assignments_circle_role (0026).
DROP INDEX IF EXISTS idx_circle_role_assignments_one_holder;
CREATE UNIQUE INDEX idx_circle_role_assignments_one_holder_except_leader
  ON circle_role_assignments (circle_id, role)
  WHERE role <> 'leader';
