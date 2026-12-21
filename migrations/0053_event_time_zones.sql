-- Event time zones (client request 2026-12-21). starts_at / ends_at stay UTC instants; this
-- column records the zone the organiser typed the times in (an IANA name such as
-- "America/Toronto"). It is used to show the event's own local time in reminders, notices and
-- meeting notes, to keep repeating meetings at the same local time across daylight-saving
-- changes, and to fill the Edit form. Existing events were typed in UTC.
-- Not used in WHERE or JOIN clauses, so it needs no index.
ALTER TABLE events ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'UTC';
