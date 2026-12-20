-- Preview data for Roadmap Phase 14.
-- 14.2: Alex (3) suggested a better answer for "What are circles?" (circles grow by invitation,
-- there's no join request any more). It waits for an admin.
INSERT OR IGNORE INTO faq_suggestions (id, faq_id, answer, note, suggested_by, status, created_at) VALUES
  (1, 2, 'Circles are small sociocratic working groups, such as Policy and Knowledge Building. Each has its own purpose, members and meetings. Circles grow by invitation: read a circle''s page, get in touch with its Leader, and they can invite you in. See "How to join a circle" in the Commons.', 'The old answer says to request to join, but circles now work by invitation.', 3, 'pending', '2026-12-19T15:30:00Z');

-- 14.1: Alex has looked at the circles and read the joining guide.
INSERT OR IGNORE INTO onboarding_steps (user_id, step, done_at) VALUES
  (3, 'circles', '2026-12-10T10:00:00Z'),
  (3, 'guide', '2026-12-10T10:05:00Z');
