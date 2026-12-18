-- Roadmap Phase 2: named circle roles with terms, and parent circles.
--
-- circle_members stays the membership list (everyone in it is at least a Member).
-- Named roles (Leader, Delegate, Facilitator, Secretary) live here, one row per role held.
-- One person may hold several named roles in a circle; each role normally has one holder
-- per circle (enforced in src/lib/db.ts, because circles with several leads today keep them).
CREATE TABLE circle_role_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('leader', 'delegate', 'facilitator', 'secretary')),
  term_ends_on TEXT,
  assigned_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (circle_id, user_id, role)
);

CREATE INDEX idx_circle_role_assignments_circle_role ON circle_role_assignments (circle_id, role);
CREATE INDEX idx_circle_role_assignments_user_id ON circle_role_assignments (user_id);
CREATE INDEX idx_circle_role_assignments_role ON circle_role_assignments (role);
CREATE INDEX idx_circle_role_assignments_term ON circle_role_assignments (term_ends_on);

-- Everyone who is a circle lead today becomes that circle's Leader (all of them, for now).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role)
SELECT circle_id, user_id, 'leader' FROM circle_members WHERE role = 'lead';

-- Parent circle. Empty means "directly under Central Circle".
ALTER TABLE circles ADD COLUMN parent_circle_id INTEGER REFERENCES circles (id) ON DELETE SET NULL;
CREATE INDEX idx_circles_parent_circle_id ON circles (parent_circle_id);

-- Central Circle is looked up by slug.
CREATE INDEX IF NOT EXISTS idx_circles_slug ON circles (slug);

-- circle_members.role is filtered on for lead checks.
CREATE INDEX IF NOT EXISTS idx_circle_members_circle_role ON circle_members (circle_id, role);
