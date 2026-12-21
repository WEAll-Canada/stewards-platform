-- Roadmap Phase 5a: event types (5.1, Q5.1), required audience (5.2) and approvals (5.3, Q5.2).
-- Existing events count as Internal meetings and stay approved.

ALTER TABLE events ADD COLUMN event_type TEXT NOT NULL DEFAULT 'internal'
  CHECK (event_type IN ('internal', 'external', 'loose'));

-- Optional sub-label: '', 'presentation', 'tea_chat', 'workshop', 'external_event', 'other'.
ALTER TABLE events ADD COLUMN sub_label TEXT NOT NULL DEFAULT '';

ALTER TABLE events ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'
  CHECK (status IN ('pending', 'approved', 'declined'));
ALTER TABLE events ADD COLUMN reviewed_by INTEGER REFERENCES users (id);
ALTER TABLE events ADD COLUMN reviewed_at TEXT;

CREATE INDEX idx_events_status ON events (status);
CREATE INDEX idx_events_event_type ON events (event_type);
CREATE INDEX idx_events_created_by ON events (created_by);
