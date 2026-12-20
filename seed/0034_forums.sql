-- Roadmap Phase 9a sample data: forums (9.1), a Commons item connected to a forum (9.2) and
-- outside group chat links (9.6).
--   Forum 1: whole alliance (all stewards), made by the admin (1). Thread 1 has replies from Alex (3)
--     and Amara (104). The Reading & Media Library (1001) is connected to it.
--   Forum 2: Knowledge Building, circle members only, made by Noah (103, Leader). Thread 2 has a
--     reply from Maya (100) and one from Leo (105) that Noah hid as moderator. Jonas (109) isn't in
--     the circle, so he can't open it.
--   Forum 3: Policy, shared with all stewards, made by Rina (106, Leader and Delegate). Thread 3, no replies yet.
--   Chat links: Knowledge Building's circle has a Signal group; forum 2 has a WhatsApp group.
INSERT OR IGNORE INTO forums (id, circle_id, title, description, visibility, created_by, created_at, updated_at) VALUES
  (1, NULL, 'Alliance commons', 'Open conversation for every steward: introductions, questions and ideas that don’t belong to one circle.',
   'stewards', 1, date('now', '-10 days') || 'T15:00:00Z', date('now', '-10 days') || 'T15:00:00Z'),
  (2, 2, 'Spring learning series', 'Planning the spring learning series: speakers, readings and dates.',
   'circle', 103, date('now', '-6 days') || 'T15:00:00Z', date('now', '-6 days') || 'T15:00:00Z'),
  (3, 3, 'Federal budget consultation', 'Gathering ideas for a joint submission. Every steward is welcome to add sources.',
   'stewards', 106, date('now', '-3 days') || 'T15:00:00Z', date('now', '-3 days') || 'T15:00:00Z');

INSERT OR IGNORE INTO forum_threads (id, forum_id, title, created_by, created_at, last_post_at) VALUES
  (1, 1, 'Welcome! Introduce yourself here', 1, date('now', '-10 days') || 'T15:05:00Z', date('now', '-2 days') || 'T09:30:00Z'),
  (2, 2, 'Reading list for March', 103, date('now', '-5 days') || 'T10:00:00Z', date('now', '-1 days') || 'T16:00:00Z'),
  (3, 3, 'Sources on wellbeing budgets in other countries', 106, date('now', '-3 days') || 'T15:10:00Z', date('now', '-3 days') || 'T15:10:00Z');

INSERT OR IGNORE INTO forum_posts (id, thread_id, author_id, body_html, created_at, hidden_at, hidden_by) VALUES
  (1, 1, 1, '<p>This is a space for the whole alliance. Say hello, share what you’re working on, and tell us what brought you to WEAll Canada.</p>',
   date('now', '-10 days') || 'T15:05:00Z', NULL, NULL),
  (2, 1, 3, '<p>Hi everyone! I’m Alex, based in Halifax. I work on community energy projects and I’m keen to learn more about <strong>sociocracy</strong>.</p>',
   date('now', '-8 days') || 'T11:00:00Z', NULL, NULL),
  (3, 1, 104, '<p>Welcome Alex! Knowledge Building is running a learning series this spring. Come along.</p>',
   date('now', '-2 days') || 'T09:30:00Z', NULL, NULL),
  (4, 2, 103, '<p>Let’s pick three readings for March. My suggestions:</p><ul><li>Doughnut Economics, chapter 1</li><li>Many Voices One Song, chapter 2</li></ul>',
   date('now', '-5 days') || 'T10:00:00Z', NULL, NULL),
  (5, 2, 100, '<p>Both look good. Could we add something on Indigenous economics?</p>',
   date('now', '-3 days') || 'T14:00:00Z', NULL, NULL),
  (6, 2, 105, '<p>Off-topic post moved elsewhere.</p>',
   date('now', '-2 days') || 'T12:00:00Z', date('now', '-1 days') || 'T09:00:00Z', 103),
  (7, 2, 103, '<p>Great idea, Maya. I’ll ask around for suggestions.</p>',
   date('now', '-1 days') || 'T16:00:00Z', NULL, NULL),
  (8, 3, 106, '<p>New Zealand and Wales both have wellbeing budgets. Please add any reports or articles you know of.</p>',
   date('now', '-3 days') || 'T15:10:00Z', NULL, NULL);

INSERT OR IGNORE INTO commons_resource_forums (resource_id, forum_id, thread_id) VALUES (1001, 1, NULL);

INSERT OR IGNORE INTO chat_links (id, circle_id, forum_id, label, url, created_by) VALUES
  (1, 2, NULL, 'Knowledge Building chat', 'https://signal.group/#example-knowledge-building', 103),
  (2, NULL, 2, 'Learning series organizers', 'https://chat.whatsapp.com/example-learning-series', 103);

-- Knowledge Building already shows the Forum section (seed 0024); Policy gets it with its forum.
INSERT OR IGNORE INTO circle_elements (circle_id, element_key) VALUES (3, 'forum');
