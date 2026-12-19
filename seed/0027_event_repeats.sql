-- Roadmap 5.5 sample data: Knowledge Building's fortnightly check-in, four meetings in one series.
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, status, series_id, repeat_rule, repeat_until) VALUES
  (511, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-01-14T17:00:00Z', '2027-01-14T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28'),
  (512, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-01-28T17:00:00Z', '2027-01-28T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28'),
  (513, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-02-11T17:00:00Z', '2027-02-11T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28'),
  (514, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-02-25T17:00:00Z', '2027-02-25T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28');
