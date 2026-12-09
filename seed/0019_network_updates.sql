-- Sample Alliance network updates for the dashboard “What’s new” feed.

INSERT OR IGNORE INTO network_updates (id, title, body, created_by, created_at, published_at, expires_at)
SELECT
  1,
  'Welcome to the Stewards dashboard feed',
  'Admins can push short Alliance updates here. Members will see them colour-coded alongside messages, Commons items, and circle news.',
  (SELECT id FROM users ORDER BY id ASC LIMIT 1),
  '2026-03-01T12:00:00Z',
  '2026-03-01T12:00:00Z',
  NULL
WHERE NOT EXISTS (SELECT 1 FROM network_updates WHERE id = 1);

INSERT OR IGNORE INTO network_updates (id, title, body, created_by, created_at, published_at, expires_at)
SELECT
  2,
  'Spring gathering planning opens',
  'Circle leads: share proposed dates in your circle channels. A network-wide save-the-date will follow.',
  (SELECT id FROM users ORDER BY id ASC LIMIT 1),
  '2026-03-10T15:00:00Z',
  '2026-03-10T15:00:00Z',
  NULL
WHERE NOT EXISTS (SELECT 1 FROM network_updates WHERE id = 2);
