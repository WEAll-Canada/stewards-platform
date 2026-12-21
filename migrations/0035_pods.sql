-- Roadmap 5.4 (Q5.3, Q5.4, Q5.7): pods, temporary pop-up groups around an interest area for
-- organizing loose meetings. Anyone starts a pod; only admins approve it. Stewards click Join to
-- become members. An optional end date closes the pod (kept for reference). An admin can turn a
-- pod into a circle (circle_id then points at it). Pod meetings are events with pod_id set.

CREATE TABLE pods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users (id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  ends_on TEXT,
  reviewed_by INTEGER REFERENCES users (id),
  reviewed_at TEXT,
  circle_id INTEGER REFERENCES circles (id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_pods_status ON pods (status);
CREATE INDEX idx_pods_created_by ON pods (created_by);
CREATE INDEX idx_pods_circle_id ON pods (circle_id);

CREATE TABLE pod_members (
  pod_id INTEGER NOT NULL REFERENCES pods (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (pod_id, user_id)
);

CREATE INDEX idx_pod_members_user_id ON pod_members (user_id);

ALTER TABLE events ADD COLUMN pod_id INTEGER REFERENCES pods (id);
CREATE INDEX idx_events_pod_id ON events (pod_id);
