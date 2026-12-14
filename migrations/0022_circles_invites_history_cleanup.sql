-- Circles setup, "How to join" text, invitations, connection history for timeline map,
-- region cleanup, and dummy data cleanup for staging/production.

ALTER TABLE circles ADD COLUMN how_to_join TEXT NOT NULL DEFAULT '';
ALTER TABLE circles ADD COLUMN setup_completed INTEGER NOT NULL DEFAULT 1;
ALTER TABLE circles ADD COLUMN enabled_modules TEXT NOT NULL DEFAULT 'members|events|resources|decisions';

CREATE TABLE circle_invitations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  invited_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  invited_by INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'lead')),
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  responded_at TEXT
);

CREATE INDEX idx_circle_invitations_circle ON circle_invitations (circle_id);
CREATE INDEX idx_circle_invitations_user ON circle_invitations (invited_user_id);
CREATE INDEX idx_circle_invitations_by ON circle_invitations (invited_by);
CREATE INDEX idx_circle_invitations_status ON circle_invitations (status);

CREATE TABLE connection_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  to_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  strength INTEGER NOT NULL CHECK (strength BETWEEN 1 AND 4),
  reason TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_connection_history_recorded_at ON connection_history (recorded_at);
CREATE INDEX idx_connection_history_pair ON connection_history (from_user_id, to_user_id);

INSERT INTO connection_history (from_user_id, to_user_id, strength, reason, recorded_at)
SELECT from_user_id, to_user_id, strength, reason, updated_at FROM connections;

-- Normalize common region / province names.
UPDATE profiles SET regions = 'Nova Scotia' WHERE trim(regions) IN ('Atlantic', 'NS');
UPDATE profiles SET regions = 'British Columbia' WHERE trim(regions) IN ('BC', 'B.C.');
UPDATE profiles SET regions = 'Ontario' WHERE trim(regions) IN ('ON', 'Ont.');
UPDATE profiles SET regions = 'Quebec' WHERE trim(regions) IN ('QC', 'Québec');
UPDATE profiles SET regions = 'Alberta' WHERE trim(regions) IN ('AB');
UPDATE profiles SET regions = 'Manitoba' WHERE trim(regions) IN ('MB');
UPDATE profiles SET regions = 'Saskatchewan' WHERE trim(regions) IN ('SK');
UPDATE profiles SET regions = 'New Brunswick' WHERE trim(regions) IN ('NB');
UPDATE profiles SET regions = 'Newfoundland and Labrador' WHERE trim(regions) IN ('NL');
UPDATE profiles SET regions = 'Prince Edward Island' WHERE trim(regions) IN ('PE', 'PEI');
UPDATE profiles SET regions = 'Yukon' WHERE trim(regions) IN ('YT');
UPDATE profiles SET regions = 'Northwest Territories' WHERE trim(regions) IN ('NT', 'NWT');
UPDATE profiles SET regions = 'Nunavut' WHERE trim(regions) IN ('NU');

UPDATE applications SET regions = 'Nova Scotia' WHERE trim(regions) IN ('Atlantic', 'NS');
UPDATE applications SET regions = 'British Columbia' WHERE trim(regions) IN ('BC', 'B.C.');
UPDATE applications SET regions = 'Ontario' WHERE trim(regions) IN ('ON', 'Ont.');
UPDATE applications SET regions = 'Quebec' WHERE trim(regions) IN ('QC', 'Québec');

-- Clear out any remaining dummy/example records on staging/production (local seed/ runs afterwards).
DELETE FROM email_messages WHERE from_addr LIKE '%.example' OR to_addrs LIKE '%.example' OR from_addr LIKE '%@example.org';
DELETE FROM email_threads WHERE id NOT IN (SELECT DISTINCT thread_id FROM email_messages);
DELETE FROM users WHERE email LIKE '%@demo.weall.local';
