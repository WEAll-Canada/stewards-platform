-- Roadmap Phase 8b sample data: polls in meeting notes (8.5) and a cross-circle topic (8.6).
--   Poll 1 (notes 1, Knowledge Building check-in, readable by all stewards): single choice, named,
--     asked of the circle's members, added by Noah (103). Amara (104) and Maya (100) picked option 1,
--     Leo (105) option 2. Alex (3) hasn't answered yet.
--   Poll 2 (notes 2, Knowledge Building retro, circle members only): free text, anonymous, asked of
--     picked stewards: Jonas (109, not in the circle), Amara (104) and Alex (3). Amara answered.
--     Jonas can't read the notes, so he sees results only once he's answered (Q8.8).
--   Agenda item 900: Policy (circle 3) suggested a topic for Knowledge Building's Agenda from one of
--     its meetings; it waits for Knowledge Building's named roles (Q8.7).
INSERT OR IGNORE INTO polls (id, circle_id, meeting_note_id, question, details, kind, anonymous, audience, status, created_by, created_at) VALUES
  (1, 2, 1, 'Which week works for the spring learning series kick-off?',
   'We’ll confirm the date at the next check-in.', 'single', 0, 'members', 'open', 103,
   date('now', '-2 days') || 'T14:00:00Z'),
  (2, 2, 2, 'What should we change about how we run the retro?', '', 'text', 1, 'people', 'open', 103,
   date('now', '-1 days') || 'T09:00:00Z');

INSERT OR IGNORE INTO poll_options (id, poll_id, label, position) VALUES
  (1, 1, 'First week of March', 0),
  (2, 1, 'Second week of March', 1),
  (3, 1, 'Later in the spring', 2);

INSERT OR IGNORE INTO poll_recipients (poll_id, user_id)
  SELECT 1, cm.user_id FROM circle_members cm WHERE cm.circle_id = 2;
INSERT OR IGNORE INTO poll_recipients (poll_id, user_id) VALUES (1, 3), (1, 100), (1, 104), (1, 105), (2, 109), (2, 104), (2, 3);

INSERT OR IGNORE INTO poll_responses (id, poll_id, user_id, option_id, text_answer, created_at) VALUES
  (1, 1, 104, 1, '', date('now', '-2 days') || 'T15:00:00Z'),
  (2, 1, 100, 1, '', date('now', '-1 days') || 'T10:00:00Z'),
  (3, 1, 105, 2, '', date('now', '-1 days') || 'T11:00:00Z'),
  (4, 2, 104, NULL, 'Keep it shorter and end with one thing to try next time.', date('now', '-1 days') || 'T12:00:00Z');

INSERT OR IGNORE INTO agenda_items
  (id, circle_id, title, details, important, urgent, status, source, meeting_note_id, from_circle_id,
   submitted_by, created_at, updated_at) VALUES
  (900, 2, 'Shared research for the federal budget consultation',
   'Policy would like Knowledge Building to gather sources for a joint submission.', 1, 0, 'suggested', 'notes', NULL, 3,
   106, date('now', '-1 days') || 'T16:00:00Z', date('now', '-1 days') || 'T16:00:00Z');
