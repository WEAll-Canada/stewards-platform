-- Roadmap Phase 8a: Agenda and Decision log (8.1–8.4; decisions Q8.1, Q8.2).
--
-- agenda_items: one row per topic on a circle's Agenda (a standard Commons document, Phase 6).
--   important / urgent : 1 or 0. Priority follows the Eisenhower matrix: urgent + important first,
--                        then important only, then urgent only, then neither.
--   status             : suggested = a plain member's suggestion waiting for a named role or admin (Q8.1)
--                        open      = on the Agenda
--                        decided   = became a Decision log entry (decision_id points to it)
--                        declined  = a suggestion that wasn't accepted
--                        closed    = taken off the Agenda without a decision
--   source             : manual (added on the Agenda), notes (added from meeting notes),
--                        revisit (a decision whose revisit date arrived, Q8.2)
--   meeting_note_id    : the meeting notes it was added from, if any
--   revisit_of_decision_id : for source = revisit, the decision to revisit
CREATE TABLE IF NOT EXISTS agenda_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  important INTEGER NOT NULL DEFAULT 0 CHECK (important IN (0, 1)),
  urgent INTEGER NOT NULL DEFAULT 0 CHECK (urgent IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('suggested', 'open', 'decided', 'declined', 'closed')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'notes', 'revisit')),
  meeting_note_id INTEGER REFERENCES meeting_notes (id) ON DELETE SET NULL,
  revisit_of_decision_id INTEGER REFERENCES circle_decisions (id) ON DELETE SET NULL,
  decision_id INTEGER REFERENCES circle_decisions (id) ON DELETE SET NULL,
  submitted_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reviewed_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_agenda_items_circle_status ON agenda_items (circle_id, status);
CREATE INDEX IF NOT EXISTS idx_agenda_items_meeting_note ON agenda_items (meeting_note_id);
CREATE INDEX IF NOT EXISTS idx_agenda_items_revisit_of ON agenda_items (revisit_of_decision_id);
CREATE INDEX IF NOT EXISTS idx_agenda_items_decision ON agenda_items (decision_id);
CREATE INDEX IF NOT EXISTS idx_agenda_items_submitted_by ON agenda_items (submitted_by);

-- Decision log (8.2): the existing circle_decisions rows are the log; new columns, no rebuild.
--   meeting_note_id    : the meeting it was decided in (link to its notes)
--   agenda_item_id     : the Agenda item it settled, if any (8.3: both point to each other)
--   revisit            : na, 1m, 3m, 6m, 1y, 3y, 5y
--   revisit_on         : the date (YYYY-MM-DD) worked out from the decided date and revisit
--   revisit_queued_at  : when it was put back on the Agenda (8.4, Q8.2), so it only happens once
ALTER TABLE circle_decisions ADD COLUMN meeting_note_id INTEGER REFERENCES meeting_notes (id) ON DELETE SET NULL;
ALTER TABLE circle_decisions ADD COLUMN agenda_item_id INTEGER REFERENCES agenda_items (id) ON DELETE SET NULL;
ALTER TABLE circle_decisions ADD COLUMN revisit TEXT NOT NULL DEFAULT 'na'
  CHECK (revisit IN ('na', '1m', '3m', '6m', '1y', '3y', '5y'));
ALTER TABLE circle_decisions ADD COLUMN revisit_on TEXT;
ALTER TABLE circle_decisions ADD COLUMN revisit_queued_at TEXT;
CREATE INDEX IF NOT EXISTS idx_circle_decisions_meeting_note ON circle_decisions (meeting_note_id);
CREATE INDEX IF NOT EXISTS idx_circle_decisions_agenda_item ON circle_decisions (agenda_item_id);
CREATE INDEX IF NOT EXISTS idx_circle_decisions_revisit_due ON circle_decisions (revisit_on, revisit_queued_at);
