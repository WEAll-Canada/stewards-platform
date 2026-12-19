-- Roadmap Phase 5c sample data (times are relative to when the preview database is set up):
--   531: Knowledge Building tea chat about 20 hours away; the admin (1) and Elena (102) are going,
--        so the admin gets a "Tomorrow" reminder.
--   532: a paused Policy reading session (on hold, no RSVPs).
--   533: a cancelled meetup (shows as Cancelled for a week, then is deleted).
--   534: a meeting that ended yesterday that the admin went to, so they get a follow-up.
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, sub_label, status, reviewed_by, reviewed_at, paused_at, cancelled_at) VALUES
  (531, 'Knowledge Building tea chat', 'An informal chat about what we are reading.',
   strftime('%Y-%m-%dT%H:00:00Z', 'now', '+20 hours'), strftime('%Y-%m-%dT%H:45:00Z', 'now', '+20 hours'),
   'Online', 'stewards', 2, 102, 'internal', 'tea_chat', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  (532, 'Wellbeing budget reading session', 'Paused while the circle picks the next report.',
   strftime('%Y-%m-%dT18:00:00Z', 'now', '+10 days'), strftime('%Y-%m-%dT19:00:00Z', 'now', '+10 days'),
   'Online', 'stewards', 2, 1, 'internal', 'workshop', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
   strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL),
  (533, 'Toronto stewards meetup', 'Cancelled: the venue fell through.',
   strftime('%Y-%m-%dT23:00:00Z', 'now', '+5 days'), strftime('%Y-%m-%dT23:59:00Z', 'now', '+5 days'),
   'Toronto', 'stewards', NULL, 1, 'loose', '', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
   NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  (534, 'Knowledge Building planning call', 'Planning the next quarter.',
   strftime('%Y-%m-%dT15:00:00Z', 'now', '-1 day'), strftime('%Y-%m-%dT16:00:00Z', 'now', '-1 day'),
   'Online', 'stewards', 2, 1, 'internal', '', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL);

INSERT OR IGNORE INTO event_rsvps (event_id, user_id, status) VALUES
  (531, 1, 'going'),
  (531, 102, 'going'),
  (533, 1, 'going'),
  (534, 1, 'going');

INSERT OR IGNORE INTO notifications (user_id, kind, event_id, message, href, dedupe_key) VALUES
  (1, 'event_cancelled', 533, 'Toronto stewards meetup was cancelled.', '/stewards/events#event-533', 'seed:533');
