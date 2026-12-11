-- Member <-> organization affiliations (multi-org + free-text relationship).
CREATE TABLE org_affiliations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  organization_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (user_id, organization_id)
);

CREATE INDEX idx_org_affiliations_user ON org_affiliations (user_id);
CREATE INDEX idx_org_affiliations_org ON org_affiliations (organization_id);

-- Optional flag for organizations created inline without cluttering the people directory.
ALTER TABLE profiles ADD COLUMN exclude_from_directory INTEGER NOT NULL DEFAULT 0;

-- Auto-copy existing Steward -> Partner and Partner -> Steward connections into org_affiliations.
INSERT OR IGNORE INTO org_affiliations (user_id, organization_id, relationship)
SELECT c.from_user_id, c.to_user_id, ''
FROM connections c
JOIN profiles pf ON pf.user_id = c.from_user_id
JOIN profiles pt ON pt.user_id = c.to_user_id
WHERE pf.profile_type = 'steward' AND pt.profile_type = 'partner';

INSERT OR IGNORE INTO org_affiliations (user_id, organization_id, relationship)
SELECT c.to_user_id, c.from_user_id, ''
FROM connections c
JOIN profiles pf ON pf.user_id = c.from_user_id
JOIN profiles pt ON pt.user_id = c.to_user_id
WHERE pf.profile_type = 'partner' AND pt.profile_type = 'steward';
