-- Roadmap 5.4 sample data: pods.
-- Pod 1 (approved, open): Maya (100) started it; Elena (102) and Noah (103) joined. It has one
--   approved loose meeting (521) and one Elena submitted that waits for Maya's approval (522, Q5.7).
-- Pod 2 (waiting for admin approval): Theo (116) started it.
-- Pod 3 (closed): Hana (112)'s pod ended 2026-11-30.
INSERT OR IGNORE INTO pods (id, name, description, created_by, status, ends_on, reviewed_by, reviewed_at, created_at) VALUES
  (1, 'Doughnut economics reading group', 'Reading Kate Raworth''s Doughnut Economics together, a chapter a fortnight, and talking about what it means for Canadian cities.', 100, 'approved', '2027-06-30', 1, '2026-12-01T15:00:00Z', '2026-11-28T10:00:00Z'),
  (2, 'Four-day work week', 'Gathering research and stories on shorter working weeks, to share with the Policy circle.', 116, 'pending', NULL, NULL, NULL, '2026-12-16T09:30:00Z'),
  (3, 'COP31 watch party', 'Watching and discussing the COP31 climate talks together.', 112, 'approved', '2026-11-30', 1, '2026-11-02T12:00:00Z', '2026-11-01T12:00:00Z');

INSERT OR IGNORE INTO pod_members (pod_id, user_id, joined_at) VALUES
  (1, 100, '2026-11-28T10:00:00Z'),
  (1, 102, '2026-12-02T18:00:00Z'),
  (1, 103, '2026-12-05T08:15:00Z'),
  (2, 116, '2026-12-16T09:30:00Z'),
  (3, 112, '2026-11-01T12:00:00Z'),
  (3, 108, '2026-11-03T12:00:00Z');

INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, sub_label, status, reviewed_by, reviewed_at, pod_id) VALUES
  (521, 'Doughnut reading group: chapters 1–2', 'Bring one idea that surprised you.', '2027-01-12T00:00:00Z', '2027-01-12T01:00:00Z', 'Online', 'stewards', NULL, 100, 'loose', 'tea_chat', 'approved', 100, '2026-12-03T10:00:00Z', 1),
  (522, 'Doughnut reading group: chapters 3–4', 'Second session.', '2027-01-26T00:00:00Z', '2027-01-26T01:00:00Z', 'Online', 'stewards', NULL, 102, 'loose', 'tea_chat', 'pending', NULL, NULL, 1);
