-- Roadmap 3.4 sample data: Aims & Domain.
-- Central Circle and Knowledge Building have approved text; Policy has a change from Owen
-- waiting for approval by Central Circle's named roles (Hana) or an admin.
INSERT OR IGNORE INTO circle_aims_domain
  (id, circle_id, aims_html, domain_html, status, proposed_by, proposed_at, reviewed_by, reviewed_at)
VALUES
  (1, 1,
   '<p>Keep WEAll Canada''s circles connected and moving in the same direction.</p><ul><li>Coordinate work across circles</li><li>Make alliance-wide decisions by consent</li></ul>',
   '<p>Alliance-wide strategy, the relationships between circles, and anything no other circle holds.</p>',
   'approved', 1, '2026-11-02T15:00:00Z', 1, '2026-11-02T15:00:00Z'),
  (2, 2,
   '<p>Grow and share what the alliance knows about <strong>wellbeing economies</strong>.</p>',
   '<p>The Knowledge Commons: its structure, its standard documents, and how resources are reviewed.</p>',
   'approved', 103, '2026-11-10T18:30:00Z', 112, '2026-11-12T16:00:00Z'),
  (3, 3,
   '<p>Bring wellbeing economy ideas into <strong>public policy</strong> at every level of government.</p>',
   '<p>Policy briefs, submissions to consultations, and relationships with elected officials.</p>',
   'pending', 107, '2026-12-15T20:00:00Z', NULL, NULL);
