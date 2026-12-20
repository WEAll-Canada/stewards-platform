-- Roadmap Phase 7: meeting notes made from events (decisions Q7.1–Q7.4, Q4.8).
--
-- One row per meeting's notes. Notes for a scheduled circle or pod meeting are made automatically
-- from the matching template when the meeting starts (event_id set). Notes for a meeting that
-- wasn't scheduled are added by hand with the + on the circle page or pod (event_id NULL).
--
-- circle_id / pod_id : who the notes belong to (exactly one is set). Circle notes are listed in the
--                      circle's Meeting Notes folder in the Commons; pod notes stay with the pod (Q7.4).
-- event_id           : the event they were made from. Kept as NULL if that event is later deleted
--                      (cancelled events are deleted after a week), so the notes survive.
-- visibility         : 'circle' (circle / pod members only) or 'stewards' (every steward). While the
--                      event exists its own setting wins (7.3); this column is the copy kept for
--                      unscheduled notes and for after the event is gone. Notes are never public.
-- meeting_type       : internal / external / loose, the template the notes started from.
-- body_html          : rich text, cleaned with cleanRichText() before saving.
CREATE TABLE IF NOT EXISTS meeting_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER REFERENCES events (id) ON DELETE SET NULL,
  circle_id INTEGER REFERENCES circles (id) ON DELETE CASCADE,
  pod_id INTEGER REFERENCES pods (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  meeting_type TEXT NOT NULL DEFAULT 'internal' CHECK (meeting_type IN ('internal', 'external', 'loose')),
  visibility TEXT NOT NULL DEFAULT 'circle' CHECK (visibility IN ('circle', 'stewards')),
  body_html TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- One set of notes per event, at most.
CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_notes_event ON meeting_notes (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_meeting_notes_circle_date ON meeting_notes (circle_id, meeting_date);
CREATE INDEX IF NOT EXISTS idx_meeting_notes_pod_date ON meeting_notes (pod_id, meeting_date);
CREATE INDEX IF NOT EXISTS idx_meeting_notes_created_by ON meeting_notes (created_by);
CREATE INDEX IF NOT EXISTS idx_meeting_notes_updated_by ON meeting_notes (updated_by);
