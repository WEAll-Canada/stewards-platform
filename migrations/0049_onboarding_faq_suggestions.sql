-- Roadmap Phase 14.
-- 14.1 (Q14.3): the Dashboard's "Getting started" checklist. One row per step a steward has done
-- that the site can't read from elsewhere (visited Settings, looked at circles, read the joining
-- guide), plus step 'hidden' when they've hidden the checklist. Profile, pods and circles are read
-- from their own tables.
CREATE TABLE onboarding_steps (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  step TEXT NOT NULL,
  done_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, step)
);

-- 14.2 (Q14.1): stewards suggest a new answer for an FAQ question; an admin approves or declines it.
-- The old answer stays up until it's approved.
CREATE TABLE faq_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faq_id INTEGER NOT NULL REFERENCES faqs (id) ON DELETE CASCADE,
  answer TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  suggested_by INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  reviewed_by INTEGER REFERENCES users (id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_faq_suggestions_status ON faq_suggestions (status);
CREATE INDEX idx_faq_suggestions_faq_id ON faq_suggestions (faq_id);
CREATE INDEX idx_faq_suggestions_suggested_by ON faq_suggestions (suggested_by);
