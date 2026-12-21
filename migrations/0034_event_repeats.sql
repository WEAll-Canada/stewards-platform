-- Roadmap 5.5 / Q5.5: repeating events (weekly, every 2 weeks, monthly on the same weekday) with
-- an end date. Each occurrence is its own event row (so RSVPs and meeting notes stay per meeting);
-- occurrences share series_id (the id of the first one) and the repeat settings.
ALTER TABLE events ADD COLUMN series_id INTEGER;
ALTER TABLE events ADD COLUMN repeat_rule TEXT NOT NULL DEFAULT ''
  CHECK (repeat_rule IN ('', 'weekly', 'biweekly', 'monthly'));
ALTER TABLE events ADD COLUMN repeat_until TEXT;

CREATE INDEX idx_events_series_id ON events (series_id);
