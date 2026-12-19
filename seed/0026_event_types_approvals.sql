-- Roadmap Phase 5a sample data: event types and labels on existing events, plus two events
-- Maya (100, a plain member of Knowledge Building) submitted: one waiting for approval, one declined.
UPDATE events SET event_type = 'loose', sub_label = 'tea_chat' WHERE id = 102;
UPDATE events SET event_type = 'internal' WHERE id IN (1, 2, 101, 103);

INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, sub_label, status) VALUES
  (501, 'Wellbeing indicators presentation', 'Maya shares what she learned about community wellbeing indicators.',
   '2027-01-20T18:00:00Z', '2027-01-20T19:00:00Z', 'Online', 'stewards', 2, 100, 'external', 'presentation', 'pending'),
  (502, 'Partner fair stall', 'Staffing a table at the regional partner fair.',
   '2027-02-03T15:00:00Z', '2027-02-03T19:00:00Z', 'Toronto', 'stewards', 2, 100, 'external', 'external_event', 'declined');
