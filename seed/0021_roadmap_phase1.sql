-- Roadmap Phase 1 sample data: upcoming open circle meetings (shown on Circles cards)
-- and an inbox email from a known steward (name links to their directory card).

INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by) VALUES
  (101, 'Central Circle open meeting', 'Monthly coordination call; all stewards welcome.', '2027-01-06T00:00:00Z', '2027-01-06T01:00:00Z', 'Online', 'stewards', 1, 1),
  (102, 'Knowledge Building tea chat', 'Informal chat about what we are learning.', '2027-01-12T18:00:00Z', '2027-01-12T19:00:00Z', 'Online', 'public', 2, 1),
  (103, 'Policy circle members call', 'Members only.', '2027-01-08T16:00:00Z', '2027-01-08T17:00:00Z', 'Online', 'circle', 3, 1);

INSERT OR IGNORE INTO email_threads (id, subject, status, from_addr, last_message_at, created_at) VALUES
  (101, 'Question about the spring gathering', 'open', 'alex@weallcanada.local', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z');

INSERT OR IGNORE INTO email_messages (id, thread_id, direction, from_addr, to_addrs, body_text, admin_user_id, created_at) VALUES
  (101, 101, 'inbound', 'alex@weallcanada.local', 'hello@weallcanada.com', 'Hi team, is there a date yet for the spring gathering? Happy to help plan.', NULL, '2026-12-10T15:00:00Z');
