-- Sample people, circles and content for the automatic checks only (npm run test).
-- Loaded by tests/sample-data.ts into the throwaway test database. Never loaded on staging or production.
-- Password for every sample account: local-admin-pass

-- ---- from 0001_messages.sql ----
-- Sample data for local preview and staging. Safe to run more than once.
INSERT OR IGNORE INTO messages (id, name, body, created_at) VALUES
  (1, 'Sample Visitor', 'This is a sample message from the seed data.', '2026-01-01T09:00:00Z'),
  (2, 'Another Visitor', 'Seed data makes the preview work offline.', '2026-01-02T09:00:00Z');

-- ---- from 0002_steward_accounts.sql ----
-- Sample stewards for local preview. Password for admin@weallcanada.local is: local-admin-pass
-- Hash generated with PBKDF2-SHA256, 100000 iterations (matches src/lib/auth.ts).

INSERT OR IGNORE INTO users (id, email, password_hash, status, created_at) VALUES
  (1, 'admin@weallcanada.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-01-01T10:00:00Z'),
  (2, 'pending@weallcanada.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'applicant', '2026-01-02T10:00:00Z'),
  (3, 'alex@weallcanada.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-01-03T10:00:00Z'),
  -- Pre-imported member with no password yet (Activate claim path).
  (4, 'imported@weallcanada.local', NULL, 'active', '2026-01-04T10:00:00Z');

INSERT OR IGNORE INTO profiles (user_id, display_name, bio, location, partner_org, visibility, avatar_url) VALUES
  (1, 'Platform Admin', 'Local admin account for approving stewards.', 'Canada', 'WeAll Canada', 'stewards', 'preset:admin'),
  (2, 'Pending Applicant', 'Waiting for approval.', 'Toronto', '', 'stewards', ''),
  (3, 'Alex Steward', 'Sample active steward in the directory.', 'Montreal', 'Local hub', 'stewards', 'preset:alex'),
  (4, 'Imported Steward', 'Pre-loaded member waiting to activate a password.', 'Halifax', 'Atlantic hub', 'stewards', '');

UPDATE profiles SET avatar_url = 'preset:admin' WHERE user_id = 1 AND (avatar_url IS NULL OR avatar_url = '');
UPDATE profiles SET avatar_url = 'preset:alex' WHERE user_id = 3 AND (avatar_url IS NULL OR avatar_url = '');

INSERT OR IGNORE INTO preferences (user_id, allow_directory, allow_messages, email_updates) VALUES
  (1, 1, 1, 1),
  (2, 0, 0, 1),
  (3, 1, 1, 1),
  (4, 1, 1, 1);

INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES
  (1, 3),
  (1, 1),
  (3, 1),
  (4, 1);

INSERT OR IGNORE INTO applications (id, user_id, why, status, created_at) VALUES
  (1, 2, 'I want to help grow wellbeing economies in my city and learn with other stewards.', 'pending', '2026-01-02T10:05:00Z');

-- ---- from 0003_steward_profile_email_social.sql ----
INSERT OR IGNORE INTO circles (id, slug, name, color_token, status, description) VALUES
  (1, 'central', 'Central Circle', 'charcoal', 'active', 'Coordination hub for WeAll Canada.'),
  (2, 'knowledge-building', 'Knowledge Building', 'sky', 'active', 'Learning and shared sense-making.'),
  (3, 'policy', 'Policy', 'cobalt', 'active', 'Policy work and public systems.'),
  (4, 'liberating-tools', 'Liberating Tools', 'tangerine', 'active', 'Practical tools and methods.'),
  (5, 'grassroots', 'Grassroots', 'emerald', 'dormant', 'Dormant — not a primary join target.');

INSERT OR IGNORE INTO circle_members (circle_id, user_id, role) VALUES
  (1, 1, 'lead'),
  (1, 3, 'member'),
  (2, 3, 'member'),
  (3, 1, 'member');

INSERT OR IGNORE INTO connections (id, from_user_id, to_user_id, strength, reason) VALUES
  (1, 3, 1, 3, 'learning');

INSERT OR IGNORE INTO email_threads (id, subject, status, last_message_at, created_at) VALUES
  (1, 'Hello from a community partner', 'open', '2026-02-01T15:00:00Z', '2026-02-01T14:00:00Z'),
  (2, 'Workshop follow-up — room capacity', 'open', '2026-02-08T16:40:00Z', '2026-02-06T11:00:00Z'),
  (3, 'Media request: wellbeing economy explainer', 'open', '2026-02-10T09:20:00Z', '2026-02-09T14:30:00Z'),
  (4, 'Volunteer offer from Halifax', 'closed', '2026-01-28T13:00:00Z', '2026-01-27T09:00:00Z');

INSERT OR IGNORE INTO email_messages (id, thread_id, direction, from_addr, to_addrs, body_text, admin_user_id, created_at) VALUES
  (1, 1, 'inbound', 'partner@example.org', 'hello@weallcanada.com', 'Hi WeAll Canada — we would love to collaborate on a spring workshop.', NULL, '2026-02-01T14:00:00Z'),
  (2, 1, 'outbound', 'hello@weallcanada.com', 'partner@example.org', 'Thanks for reaching out! An admin will follow up with next steps.', 1, '2026-02-01T15:00:00Z'),
  (3, 2, 'inbound', 'events@communityhub.example', 'hello@weallcanada.com', 'Thanks for the call yesterday. Can your team host 40 people on March 12, or should we cap at 25?', NULL, '2026-02-06T11:00:00Z'),
  (4, 2, 'outbound', 'hello@weallcanada.com', 'events@communityhub.example', 'We can do 40 if we use the side room for breakouts. I will confirm AV by Friday.', 1, '2026-02-06T15:20:00Z'),
  (5, 2, 'inbound', 'events@communityhub.example', 'hello@weallcanada.com', 'Perfect. Also — do you want vegetarian catering as the default?', NULL, '2026-02-07T10:05:00Z'),
  (6, 2, 'outbound', 'hello@weallcanada.com', 'events@communityhub.example', 'Yes — vegetarian default, with a clear allergen note on the signup form.', 1, '2026-02-08T16:40:00Z'),
  (7, 3, 'inbound', 'reporter@localnews.example', 'hello@weallcanada.com', 'Hi — writing a short explainer on wellbeing economy approaches in Canada. Who is the best contact for a quote this week?', NULL, '2026-02-09T14:30:00Z'),
  (8, 3, 'outbound', 'hello@weallcanada.com', 'reporter@localnews.example', 'Thanks for reaching out. I can connect you with our Policy circle lead. What is your deadline?', 1, '2026-02-09T17:00:00Z'),
  (9, 3, 'inbound', 'reporter@localnews.example', 'hello@weallcanada.com', 'Filing Thursday noon. A 15-minute call Wednesday would be ideal.', NULL, '2026-02-10T09:20:00Z'),
  (10, 4, 'inbound', 'sam.volunteer@example.org', 'hello@weallcanada.com', 'I am in Halifax and would love to help with event setup or note-taking.', NULL, '2026-01-27T09:00:00Z'),
  (11, 4, 'outbound', 'hello@weallcanada.com', 'sam.volunteer@example.org', 'Wonderful — I have added you to our volunteer list and a steward will follow up with the next local gathering.', 1, '2026-01-28T13:00:00Z');

-- ---- from 0004_steward_events_faq.sql ----
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by) VALUES
  (1, 'Stewards welcome call', 'An open call for new and returning stewards.', '2026-12-01T17:00:00Z', '2026-12-01T18:00:00Z', 'Online', 'stewards', 1, 1),
  (2, 'Policy circle working session', 'Draft updates and next actions.', '2026-12-08T16:00:00Z', '2026-12-08T17:30:00Z', 'Online', 'circle', 3, 1);

INSERT OR IGNORE INTO faqs (id, question, answer, sort_order) VALUES
  (1, 'How do I become a steward?', 'Apply on the Stewards Platform. An admin reviews and approves applications.', 1),
  (2, 'What are circles?', 'Circles are sociocratic working groups such as Policy and Knowledge Building. Request to join from the Circles page.', 2),
  (3, 'Who can use alliance email?', 'Platform admins and circle leads can work the shared inbox and (admins) send campaigns.', 3),
  (100, 'Can partners join a circle without becoming stewards first?', '', 50);

-- ---- from 0005_welcome_survey.sql ----
-- Sample welcome-survey fields for local preview accounts.
UPDATE profiles SET
  profile_type = 'steward',
  contact_links = 'admin@weallcanada.local',
  regions = 'Canada (national)',
  map_address = '',
  sector = 'Network',
  sector_other = '',
  interests = 'Community Economics|Leadership|Climate',
  interest_other = '',
  about = 'Coordinates the WEAll Canada Stewards Platform preview.'
WHERE user_id = 1;

UPDATE profiles SET
  profile_type = 'steward',
  contact_links = 'pending@weallcanada.local',
  regions = 'Ontario',
  map_address = 'Toronto',
  sector = 'NGO',
  sector_other = '',
  interests = 'Housing|Climate',
  interest_other = '',
  about = 'Waiting for approval on the Stewards Platform.'
WHERE user_id = 2;

UPDATE profiles SET
  profile_type = 'steward',
  contact_links = 'alex@weallcanada.local · https://example.com',
  regions = 'Quebec',
  map_address = 'Montreal',
  sector = 'NGO',
  sector_other = '',
  interests = 'Climate|Justice & Equity|Food & Agriculture',
  interest_other = '',
  about = 'Sample steward for local testing.'
WHERE user_id = 3;

UPDATE profiles SET
  profile_type = 'steward',
  contact_links = 'imported@weallcanada.local',
  regions = 'Nova Scotia',
  map_address = 'Halifax',
  sector = 'NGO',
  sector_other = '',
  interests = 'Climate|Food & Agriculture',
  interest_other = '',
  about = 'Pre-imported member for Activate claim tests.'
WHERE user_id = 4;

-- Operator test account (staging apply + local if present): circles + RSVP for dashboard testing.
INSERT OR IGNORE INTO circle_members (circle_id, user_id, role)
SELECT 1, u.id, 'member'
FROM users u
WHERE lower(u.email) = 'naryan@gmail.com';

INSERT OR IGNORE INTO circle_members (circle_id, user_id, role)
SELECT 2, u.id, 'member'
FROM users u
WHERE lower(u.email) = 'naryan@gmail.com';

INSERT OR IGNORE INTO event_rsvps (event_id, user_id, status)
SELECT 1, u.id, 'going'
FROM users u
WHERE lower(u.email) = 'naryan@gmail.com';

-- Ensure local admin also has enough circle/event signal for dashboard demos.
INSERT OR IGNORE INTO event_rsvps (event_id, user_id, status) VALUES
  (1, 1, 'going');

-- ---- from 0006_steward_messages.sql ----
-- Local preview DMs between Admin and Alex (no placeholder directory people).

INSERT OR IGNORE INTO steward_threads (id, created_at, last_message_at) VALUES
  (204, '2026-11-02T10:00:00Z', '2026-11-11T09:15:00Z');

INSERT OR IGNORE INTO steward_thread_participants (thread_id, user_id) VALUES
  (204, 1),
  (204, 3);

INSERT OR IGNORE INTO steward_messages (id, thread_id, from_user_id, body, created_at) VALUES
  (2041, 204, 3, 'Hi admin — can you confirm the directory filters are live on staging?', '2026-11-02T10:05:00Z'),
  (2042, 204, 1, 'Yes — search + sector filters are up. Ping if anything looks off.', '2026-11-11T09:15:00Z');

-- ---- from 0007_events_today.sql ----
-- Demo event that stays "today" / ongoing in local preview (relative to seed apply time).
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by)
VALUES (
  3,
  'Stewards open office hours',
  'Drop in for questions, introductions, and circle updates.',
  strftime('%Y-%m-%dT14:00:00Z', 'now'),
  strftime('%Y-%m-%dT23:00:00Z', 'now'),
  'Online',
  'stewards',
  1,
  1
);

-- ---- from 0011_connect_network.sql ----
-- Extra connection edge for the thin network map (Alex ↔ Admin already seeded in 0003).
-- Keep Admin discoverable in Climate interest matching for local tests.

UPDATE profiles SET
  interests = 'Community Economics|Leadership|Climate',
  interest_other = '',
  about = 'Coordinates the WEAll Canada Stewards Platform preview.'
WHERE user_id = 1;

-- ---- from 0012_email_crm.sql ----
-- Sample templates + backfill inbox metadata for email CRM parity.

INSERT OR IGNORE INTO email_templates (id, name, subject, body_html, header_variant) VALUES
  (
    1,
    'Alliance update',
    'WeAll Canada update for {{display_name}}',
    '<p>Hi {{display_name}},</p><p>Here is a short update from the alliance.</p><p><a href="{{dashboard_url}}">Open your steward dashboard</a></p><p>— WeAll Canada</p>',
    'weall_banner'
  ),
  (
    2,
    'Circle invitation',
    'You''re invited to join a circle',
    '<p>Hi {{display_name}},</p><p>We''d love you to join an upcoming circle conversation.</p><p>Reply to this email or visit your <a href="{{dashboard_url}}">dashboard</a>.</p>',
    'circle_accent'
  ),
  (
    3,
    'Event reminder',
    'Reminder: upcoming WeAll Canada event',
    '<p>Hi {{display_name}},</p><p>This is a friendly reminder about an upcoming event on the steward calendar.</p><p>See you there!</p>',
    'plain'
  );

UPDATE email_threads
SET from_addr = COALESCE((
  SELECT m.from_addr FROM email_messages m
  WHERE m.thread_id = email_threads.id AND m.direction = 'inbound'
  ORDER BY m.created_at DESC, m.id DESC LIMIT 1
), from_addr);

UPDATE email_threads
SET last_admin_name = COALESCE((
  SELECT COALESCE(p.display_name, u.email)
  FROM email_messages m
  JOIN users u ON u.id = m.admin_user_id
  LEFT JOIN profiles p ON p.user_id = u.id
  WHERE m.thread_id = email_threads.id AND m.direction = 'outbound' AND m.admin_user_id IS NOT NULL
  ORDER BY m.created_at DESC, m.id DESC LIMIT 1
), last_admin_name);

-- ---- from 0013_admin_analytics.sql ----
-- Sample page views so admin analytics isn't empty on first load.
INSERT INTO page_views (path, user_id, created_at) VALUES
  ('/stewards/dashboard', 1, '2026-11-01T12:00:00Z'),
  ('/stewards/directory', 1, '2026-11-02T12:00:00Z'),
  ('/stewards/directory', 3, '2026-11-03T12:00:00Z'),
  ('/stewards/connect', 3, '2026-11-05T12:00:00Z'),
  ('/stewards/network', 3, '2026-11-06T12:00:00Z'),
  ('/stewards/events', 1, '2026-11-07T12:00:00Z'),
  ('/stewards/circles', 3, '2026-11-08T12:00:00Z'),
  ('/stewards/messages', 1, '2026-11-09T12:00:00Z'),
  ('/stewards/faq', 3, '2026-11-10T12:00:00Z'),
  ('/stewards/directory', 1, '2026-11-11T12:00:00Z'),
  ('/stewards/dashboard', 3, '2026-11-12T12:00:00Z'),
  ('/stewards/connect', 1, '2026-11-13T10:00:00Z');

-- ---- from 0014_commons_circles_calendar.sql ----
-- Sample Knowledge Commons items, circle resources/decisions, and a maybe RSVP.

INSERT OR IGNORE INTO knowledge_items (id, title, summary, url, body_text, tags, created_by, created_at) VALUES
  (
    1,
    'Wellbeing Economy primer',
    'A short overview of wellbeing economy ideas for new stewards.',
    'https://weall.org/',
    'Start here if you are new to wellbeing economies. Share with applicants who ask what WEAll is about.',
    'onboarding|wellbeing',
    1,
    '2026-02-01T12:00:00Z'
  ),
  (
    2,
    'Circle meeting template',
    'Agenda and roles template for circle gatherings.',
    '',
    '1. Check-in
2. Purpose reminder
3. Updates
4. Decisions
5. Closing

Rotate facilitator and note-taker.',
    'circles|meetings',
    1,
    '2026-02-05T12:00:00Z'
  ),
  (
    3,
    'Festivals as learning labs',
    'Notes from Re-imagining the Economy festival patterns that transfer to steward work.',
    'https://reimaginefestival.ca',
    'Directory, connections, and harvest-style knowledge sharing are useful patterns for ongoing stewardship.',
    'learning|festival',
    3,
    '2026-02-10T12:00:00Z'
  );

INSERT OR IGNORE INTO circle_resources (id, circle_id, title, url, note, created_by, created_at) VALUES
  (
    1,
    1,
    'Central Circle charter draft',
    'https://weall.org/',
    'Working draft for how Central Circle holds alliance-wide purpose.',
    1,
    '2026-02-02T12:00:00Z'
  ),
  (
    2,
    2,
    'Knowledge Building reading list',
    '',
    'Collect shared readings here as the circle grows. Add links when you find good sources.',
    1,
    '2026-02-03T12:00:00Z'
  );

INSERT OR IGNORE INTO circle_decisions (id, circle_id, title, detail, decided_at, created_by, created_at) VALUES
  (
    1,
    1,
    'Open circle join requests to all active stewards',
    'Anyone can request; admins approve. Review after the first twenty stewards join.',
    '2026-01-15T15:00:00Z',
    1,
    '2026-01-15T15:00:00Z'
  ),
  (
    2,
    2,
    'Keep resources link-first until file storage is ready',
    'Prefer URLs and short notes over large file uploads for the prototype.',
    '2026-02-04T16:00:00Z',
    1,
    '2026-02-04T16:00:00Z'
  );

INSERT INTO event_rsvps (event_id, user_id, status)
VALUES (1, 1, 'going')
ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status;

INSERT INTO event_rsvps (event_id, user_id, status)
SELECT 1, u.id, 'maybe'
FROM users u
WHERE lower(u.email) = 'alex@weallcanada.local'
ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status;

-- ---- from 0015_circle_lead_edit.sql ----
UPDATE circles
SET welcome_note = 'Central Circle holds alliance-wide coordination. Use this page for shared context, resources, and decisions.',
    resources_blurb = 'Charters, working docs, and links that help the whole alliance.',
    updated_at = '2026-02-01T12:00:00Z'
WHERE slug = 'central';

UPDATE circles
SET welcome_note = 'Knowledge Building is where we learn together and keep useful notes close at hand.',
    resources_blurb = 'Reading lists and sense-making notes for the circle.',
    updated_at = '2026-02-03T12:00:00Z'
WHERE slug = 'knowledge-building';

-- ---- from 0016_admin_settings_activity_tor.sql ----
-- Default survey options (mirror survey.ts), Living Charter / ToR, sample activity.

INSERT OR IGNORE INTO survey_options (kind, label, sort_order, active, created_at) VALUES
  ('sector', 'Academic', 10, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Business/Enterprise', 20, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Co-op', 30, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Faith', 40, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Government', 50, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Investment Fund', 60, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Labour', 70, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Media', 80, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Network', 90, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'NGO', 100, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Philanthropy', 110, 1, '2026-01-01T00:00:00Z'),
  ('sector', 'Other', 999, 1, '2026-01-01T00:00:00Z');

INSERT OR IGNORE INTO survey_options (kind, label, sort_order, active, created_at) VALUES
  ('interest', 'Basic Income', 10, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Basic Needs', 20, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Business', 30, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Changemaking', 40, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Climate', 50, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Community Economics', 60, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Democracy & Governance', 70, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Education & Childcare', 80, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Energy', 90, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Finance', 100, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Food & Agriculture', 110, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Health', 120, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Housing', 130, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Indigenous Economies', 140, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Justice & Equity', 150, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Labour & Work', 160, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Leadership', 170, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Measurement & Goals', 180, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Movements & Visions', 190, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Nature', 200, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Policy & Regulation', 210, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Social Enterprise', 220, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Sustainable Communities', 230, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Systemic Innovation', 240, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Technology', 250, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Trade & Localization', 260, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Transit', 270, 1, '2026-01-01T00:00:00Z'),
  ('interest', 'Other', 999, 1, '2026-01-01T00:00:00Z');

INSERT OR IGNORE INTO site_settings (key, value, updated_at, updated_by) VALUES
  (
    'charter_title',
    'Living Charter',
    '2026-01-01T00:00:00Z',
    1
  ),
  (
    'charter_body',
    'As a WeAll Canada steward I will act with care for people and planet, share learning openly, honour consent and privacy in the directory, and help the alliance stay purposeful, hospitable, and accountable.',
    '2026-01-01T00:00:00Z',
    1
  ),
  (
    'charter_version',
    '2026.1',
    '2026-01-01T00:00:00Z',
    1
  ),
  (
    'about_prompt',
    'What else would you like to share about yourself?',
    '2026-01-01T00:00:00Z',
    1
  ),
  (
    'about_hint',
    'A free space to share as much or as little as you’d like — your work, keywords, or even a favourite poem.',
    '2026-01-01T00:00:00Z',
    1
  ),
  (
    'tor_fields',
    'Care for people and planet|Share learning openly|Honour consent and privacy|Stay purposeful and accountable',
    '2026-01-01T00:00:00Z',
    1
  );

INSERT OR IGNORE INTO activity_log (id, actor_id, action, subject_type, subject_id, detail, created_at) VALUES
  (1, 1, 'seed.notice', 'system', '', 'Activity trail enabled for admin review.', '2026-02-01T10:00:00Z'),
  (2, 1, 'circle.updated', 'circle', '1', 'Central Circle page details refreshed.', '2026-02-02T11:00:00Z');

-- ---- from 0017_demo_network.sql ----
-- Local preview network: 17 extra stewards + 15 partners (with existing Admin/Alex/Imported = 20 stewards total).
-- Password for all demo accounts: local-admin-pass

INSERT OR IGNORE INTO users (id, email, password_hash, status, created_at) VALUES
  (100, 'maya@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-01T10:00:00Z'),
  (101, 'samir@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-02T10:00:00Z'),
  (102, 'elena@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-03T10:00:00Z'),
  (103, 'noah@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-04T10:00:00Z'),
  (104, 'amara@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-05T10:00:00Z'),
  (105, 'leo@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-06T10:00:00Z'),
  (106, 'rina@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-07T10:00:00Z'),
  (107, 'owen@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-08T10:00:00Z'),
  (108, 'fatima@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-09T10:00:00Z'),
  (109, 'jonas@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-10T10:00:00Z'),
  (110, 'priya.d@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-11T10:00:00Z'),
  (111, 'caleb@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-12T10:00:00Z'),
  (112, 'hana@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-13T10:00:00Z'),
  (113, 'diego@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-14T10:00:00Z'),
  (114, 'sage@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-15T10:00:00Z'),
  (115, 'iris@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-16T10:00:00Z'),
  (116, 'theo@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-17T10:00:00Z'),
  (120, 'greenfutures@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-18T10:00:00Z'),
  (121, 'prairiecoop@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-19T10:00:00Z'),
  (122, 'coastaltrust@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-20T10:00:00Z'),
  (123, 'northstarfund@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-21T10:00:00Z'),
  (124, 'urbangardens@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-22T10:00:00Z'),
  (125, 'fairwork@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-23T10:00:00Z'),
  (126, 'rivercommons@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-24T10:00:00Z'),
  (127, 'islandenergy@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-25T10:00:00Z'),
  (128, 'atlasmedia@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-26T10:00:00Z'),
  (129, 'carecircle@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-27T10:00:00Z'),
  (130, 'yukontrails@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-28T10:00:00Z'),
  (131, 'halifaxhub@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-29T10:00:00Z'),
  (132, 'metisventures@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-30T10:00:00Z'),
  (133, 'policybridge@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-03-31T10:00:00Z'),
  (134, 'sharedwealth@demo.weall.local', 'dsjh7/ms1PQmQz47Wqg+tQ==:A3LR7dllIwObfQTZX8rzhhz6ev7yhe5V0ChF1ULMP48=', 'active', '2026-04-01T10:00:00Z');

INSERT OR IGNORE INTO profiles (
  user_id, display_name, bio, location, partner_org, visibility, avatar_url,
  profile_type, contact_links, regions, map_address, sector, sector_other, interests, interest_other, about
) VALUES
  (100, 'Maya Chen', 'Community economist in Toronto.', 'Toronto', '', 'stewards', 'preset:warm',
   'steward', 'maya@demo.weall.local', 'Ontario', 'Toronto', 'NGO', '', 'Community Economics|Housing|Climate', '', 'Builds neighbourhood wealth strategies.'),
  (101, 'Samir Patel', 'Policy researcher.', 'Ottawa', '', 'stewards', 'preset:deep',
   'steward', 'samir@demo.weall.local', 'Ontario', 'Ottawa', 'Academic', '', 'Policy & Regulation|Democracy & Governance|Basic Income', '', 'Works on wellbeing indicators.'),
  (102, 'Elena Rossi', 'Food systems organizer.', 'Montreal', '', 'stewards', 'preset:alex',
   'steward', 'elena@demo.weall.local', 'Quebec', 'Montreal', 'Co-op', '', 'Food & Agriculture|Climate|Community Economics', '', 'Runs a food hub cooperative.'),
  (103, 'Noah Berger', 'Climate educator.', 'Vancouver', '', 'stewards', 'preset:kai',
   'steward', 'noah@demo.weall.local', 'British Columbia', 'Vancouver', 'Academic', '', 'Climate|Education & Childcare|Nature', '', 'Designs climate literacy workshops.'),
  (104, 'Amara Okonkwo', 'Housing advocate.', 'Calgary', '', 'stewards', 'preset:jordan',
   'steward', 'amara@demo.weall.local', 'Alberta', 'Calgary', 'NGO', '', 'Housing|Justice & Equity|Basic Needs', '', 'Campaigns for community land trusts.'),
  (105, 'Leo Tremblay', 'Labour organizer.', 'Quebec City', '', 'stewards', 'preset:priya',
   'steward', 'leo@demo.weall.local', 'Quebec', 'Quebec City', 'Labour', '', 'Labour & Work|Justice & Equity|Democracy & Governance', '', 'Connects unions to wellbeing economy frames.'),
  (106, 'Rina Sato', 'Impact investor.', 'Winnipeg', '', 'stewards', 'preset:naryan',
   'steward', 'rina@demo.weall.local', 'Manitoba', 'Winnipeg', 'Investment Fund', '', 'Finance|Social Enterprise|Community Economics', '', 'Places patient capital with co-ops.'),
  (107, 'Owen MacLeod', 'Energy transition lead.', 'Halifax', '', 'stewards', 'preset:admin',
   'steward', 'owen@demo.weall.local', 'Nova Scotia', 'Halifax', 'Business/Enterprise', '', 'Energy|Climate|Sustainable Communities', '', 'Supports community-owned renewables.'),
  (108, 'Fatima Hassan', 'Health equity nurse.', 'Saskatoon', '', 'stewards', 'preset:warm',
   'steward', 'fatima@demo.weall.local', 'Saskatchewan', 'Saskatoon', 'NGO', '', 'Health|Basic Needs|Justice & Equity', '', 'Links care systems to economic security.'),
  (109, 'Jonas Berg', 'Municipal planner.', 'Fredericton', '', 'stewards', 'preset:deep',
   'steward', 'jonas@demo.weall.local', 'New Brunswick', 'Fredericton', 'Government', '', 'Sustainable Communities|Transit|Policy & Regulation', '', 'Pilots wellbeing budgeting.'),
  (110, 'Priya Desai', 'Indigenous economies learner.', 'St. John''s', '', 'stewards', 'preset:alex',
   'steward', 'priya.d@demo.weall.local', 'Newfoundland and Labrador', 'St. John''s', 'Academic', '', 'Indigenous Economies|Nature|Leadership', '', 'Supports land-based enterprise learning.'),
  (111, 'Caleb Ng', 'Tech for good builder.', 'Charlottetown', '', 'stewards', 'preset:kai',
   'steward', 'caleb@demo.weall.local', 'Prince Edward Island', 'Charlottetown', 'Business/Enterprise', '', 'Technology|Systemic Innovation|Social Enterprise', '', 'Builds open tools for networks.'),
  (112, 'Hana Kim', 'Democracy facilitator.', 'Whitehorse', '', 'stewards', 'preset:jordan',
   'steward', 'hana@demo.weall.local', 'Yukon', 'Whitehorse', 'Network', '', 'Democracy & Governance|Leadership|Movements & Visions', '', 'Hosts deliberative forums.'),
  (113, 'Diego Alvarez', 'Media producer.', 'Yellowknife', '', 'stewards', 'preset:priya',
   'steward', 'diego@demo.weall.local', 'Northwest Territories', 'Yellowknife', 'Media', '', 'Media|Movements & Visions|Education & Childcare', '', 'Tells stories of economic alternatives.'),
  (114, 'Sage Tulugaq', 'Land guardian.', 'Iqaluit', '', 'stewards', 'preset:naryan',
   'steward', 'sage@demo.weall.local', 'Nunavut', 'Iqaluit', 'NGO', '', 'Nature|Indigenous Economies|Climate', '', 'Connects northern stewardship practices.'),
  (115, 'Iris Belanger', 'Changemaker coach.', 'Toronto', '', 'stewards', 'preset:admin',
   'steward', 'iris@demo.weall.local', 'Ontario', 'Toronto', 'Philanthropy', '', 'Changemaking|Leadership|Systemic Innovation', '', 'Coaches emerging alliance leaders.'),
  (116, 'Theo Marais', 'Trade localization advocate.', 'Victoria', '', 'stewards', 'preset:warm',
   'steward', 'theo@demo.weall.local', 'British Columbia', 'Victoria', 'Network', '', 'Trade & Localization|Business|Community Economics', '', 'Maps regional supply webs.'),
  (120, 'Green Futures Collective', 'Provincial climate nonprofit.', 'Vancouver', 'Green Futures Collective', 'stewards', 'preset:deep',
   'partner', 'hello@greenfutures.demo', 'British Columbia', 'Vancouver', 'NGO', '', 'Climate|Energy|Policy & Regulation', '', 'Partner org focused on just transition.'),
  (121, 'Prairie Co-op Alliance', 'Co-op federation.', 'Regina', 'Prairie Co-op Alliance', 'stewards', 'preset:alex',
   'partner', 'hello@prairiecoop.demo', 'Saskatchewan', 'Regina', 'Co-op', '', 'Community Economics|Food & Agriculture|Business', '', 'Supports prairie co-operatives.'),
  (122, 'Coastal Trust', 'Conservation finance trust.', 'Victoria', 'Coastal Trust', 'stewards', 'preset:kai',
   'partner', 'hello@coastaltrust.demo', 'British Columbia', 'Victoria', 'Philanthropy', '', 'Nature|Finance|Climate', '', 'Funds coastal restoration.'),
  (123, 'North Star Fund', 'Community investment fund.', 'Edmonton', 'North Star Fund', 'stewards', 'preset:jordan',
   'partner', 'hello@northstar.demo', 'Alberta', 'Edmonton', 'Investment Fund', '', 'Finance|Social Enterprise|Housing', '', 'Invests in Alberta social enterprise.'),
  (124, 'Urban Gardens Network', 'City food network.', 'Toronto', 'Urban Gardens Network', 'stewards', 'preset:priya',
   'partner', 'hello@urbangardens.demo', 'Ontario', 'Toronto', 'Network', '', 'Food & Agriculture|Sustainable Communities|Health', '', 'Links urban growers.'),
  (125, 'Fair Work Lab', 'Labour research lab.', 'Montreal', 'Fair Work Lab', 'stewards', 'preset:naryan',
   'partner', 'hello@fairwork.demo', 'Quebec', 'Montreal', 'Labour', '', 'Labour & Work|Justice & Equity|Measurement & Goals', '', 'Studies fair work transitions.'),
  (126, 'River Commons', 'Watershed stewardship group.', 'Winnipeg', 'River Commons', 'stewards', 'preset:admin',
   'partner', 'hello@rivercommons.demo', 'Manitoba', 'Winnipeg', 'NGO', '', 'Nature|Sustainable Communities|Indigenous Economies', '', 'Cares for prairie watersheds.'),
  (127, 'Island Energy Co-op', 'Community energy co-op.', 'Charlottetown', 'Island Energy Co-op', 'stewards', 'preset:warm',
   'partner', 'hello@islandenergy.demo', 'Prince Edward Island', 'Charlottetown', 'Co-op', '', 'Energy|Climate|Community Economics', '', 'Owns shared solar assets.'),
  (128, 'Atlas Media Coop', 'Independent media coop.', 'Halifax', 'Atlas Media Coop', 'stewards', 'preset:deep',
   'partner', 'hello@atlasmedia.demo', 'Nova Scotia', 'Halifax', 'Media', '', 'Media|Democracy & Governance|Movements & Visions', '', 'Reports on wellbeing economies.'),
  (129, 'Care Circle Society', 'Care economy nonprofit.', 'Ottawa', 'Care Circle Society', 'stewards', 'preset:alex',
   'partner', 'hello@carecircle.demo', 'Ontario', 'Ottawa', 'NGO', '', 'Health|Basic Needs|Labour & Work', '', 'Advocates for care infrastructure.'),
  (130, 'Yukon Trails Trust', 'Northern trail stewardship.', 'Whitehorse', 'Yukon Trails Trust', 'stewards', 'preset:kai',
   'partner', 'hello@yukontrails.demo', 'Yukon', 'Whitehorse', 'NGO', '', 'Nature|Indigenous Economies|Climate', '', 'Stewards shared trails.'),
  (131, 'Halifax Hub', 'Atlantic commons hub.', 'Halifax', 'Halifax Hub', 'stewards', 'preset:jordan',
   'partner', 'hello@halifaxhub.demo', 'Nova Scotia', 'Halifax', 'Network', '', 'Leadership|Community Economics|Education & Childcare', '', 'Hosts Atlantic convenings.'),
  (132, 'Métis Ventures', 'Indigenous enterprise network.', 'Saskatoon', 'Métis Ventures', 'stewards', 'preset:priya',
   'partner', 'hello@metisventures.demo', 'Saskatchewan', 'Saskatoon', 'Business/Enterprise', '', 'Indigenous Economies|Business|Social Enterprise', '', 'Supports Métis entrepreneurship.'),
  (133, 'Policy Bridge Institute', 'Policy think tank.', 'Ottawa', 'Policy Bridge Institute', 'stewards', 'preset:naryan',
   'partner', 'hello@policybridge.demo', 'Ontario', 'Ottawa', 'Academic', '', 'Policy & Regulation|Measurement & Goals|Democracy & Governance', '', 'Bridges research and practice.'),
  (134, 'Shared Wealth Partners', 'National partner network.', 'Montreal', 'Shared Wealth Partners', 'stewards', 'preset:admin',
   'partner', 'hello@sharedwealth.demo', 'Quebec', 'Montreal', 'Network', '', 'Community Economics|Finance|Systemic Innovation', '', 'Connects wealth-building partners.');

-- Align existing preview stewards to province labels used by the map filter.
UPDATE profiles SET regions = 'Nova Scotia', location = 'Halifax' WHERE user_id = 4 AND regions = 'Atlantic';

INSERT OR IGNORE INTO preferences (user_id, allow_directory, allow_messages, email_updates) VALUES
  (100, 1, 1, 1), (101, 1, 1, 1), (102, 1, 1, 1), (103, 1, 1, 1), (104, 1, 1, 1),
  (105, 1, 1, 1), (106, 1, 1, 1), (107, 1, 1, 1), (108, 1, 1, 1), (109, 1, 1, 1),
  (110, 1, 1, 1), (111, 1, 1, 1), (112, 1, 1, 1), (113, 1, 1, 1), (114, 1, 1, 1),
  (115, 1, 1, 1), (116, 1, 1, 1),
  (120, 1, 1, 1), (121, 1, 1, 1), (122, 1, 1, 1), (123, 1, 1, 1), (124, 1, 1, 1),
  (125, 1, 1, 1), (126, 1, 1, 1), (127, 1, 1, 1), (128, 1, 1, 1), (129, 1, 1, 1),
  (130, 1, 1, 1), (131, 1, 1, 1), (132, 1, 1, 1), (133, 1, 1, 1), (134, 1, 1, 1);

INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES
  (100, 1), (101, 1), (102, 1), (103, 1), (104, 1), (105, 1), (106, 1), (107, 1),
  (108, 1), (109, 1), (110, 1), (111, 1), (112, 1), (113, 1), (114, 1), (115, 1), (116, 1),
  (120, 1), (121, 1), (122, 1), (123, 1), (124, 1), (125, 1), (126, 1), (127, 1),
  (128, 1), (129, 1), (130, 1), (131, 1), (132, 1), (133, 1), (134, 1);

-- Relationships: denser core + intentional unconnected floaters in the outer belt
-- (Festival-style). People without edges: 109, 111, 113, 114, 121, 123, 126, 130, 132.
DELETE FROM connections WHERE id BETWEEN 100 AND 199;

INSERT OR IGNORE INTO connections (id, from_user_id, to_user_id, strength, reason, updated_at) VALUES
  (100, 100, 1, 3, 'work', '2026-03-05T12:00:00Z'),
  (101, 100, 124, 4, 'work|learning', '2026-03-08T12:00:00Z'),
  (102, 101, 133, 4, 'work', '2026-03-10T12:00:00Z'),
  (103, 101, 3, 2, 'learning', '2026-03-12T12:00:00Z'),
  (104, 102, 125, 3, 'work|community', '2026-03-14T12:00:00Z'),
  (105, 102, 100, 2, 'friendship', '2026-03-16T12:00:00Z'),
  (106, 103, 120, 4, 'work|learning', '2026-03-18T12:00:00Z'),
  (107, 103, 116, 3, 'community', '2026-03-19T12:00:00Z'),
  (108, 104, 108, 2, 'learning', '2026-03-20T12:00:00Z'),
  (110, 105, 125, 4, 'work', '2026-03-22T12:00:00Z'),
  (111, 105, 3, 2, 'community', '2026-03-23T12:00:00Z'),
  (112, 106, 134, 3, 'work', '2026-03-24T12:00:00Z'),
  (114, 107, 127, 4, 'work', '2026-03-25T12:00:00Z'),
  (115, 107, 131, 3, 'community|learning', '2026-03-26T12:00:00Z'),
  (116, 107, 4, 2, 'friendship', '2026-03-27T12:00:00Z'),
  (117, 108, 129, 3, 'work', '2026-03-28T12:00:00Z'),
  (119, 110, 115, 3, 'learning', '2026-03-29T12:00:00Z'),
  (122, 112, 115, 2, 'learning', '2026-03-30T12:00:00Z'),
  (126, 115, 1, 3, 'work', '2026-03-31T12:00:00Z'),
  (127, 115, 129, 2, 'learning', '2026-04-01T12:00:00Z'),
  (128, 116, 122, 3, 'work', '2026-04-01T15:00:00Z'),
  (129, 120, 122, 3, 'community', '2026-04-02T09:00:00Z'),
  (131, 124, 134, 3, 'work', '2026-04-02T10:00:00Z'),
  (132, 128, 131, 2, 'community', '2026-04-02T11:00:00Z'),
  (133, 133, 134, 3, 'work|learning', '2026-04-02T12:00:00Z'),
  (134, 3, 102, 3, 'learning|community', '2026-04-02T13:00:00Z'),
  (135, 1, 133, 2, 'work', '2026-04-02T14:00:00Z');

DELETE FROM connection_history WHERE id BETWEEN 100 AND 199;
INSERT OR IGNORE INTO connection_history (id, from_user_id, to_user_id, strength, reason, recorded_at)
SELECT id, from_user_id, to_user_id, strength, reason, updated_at FROM connections WHERE id BETWEEN 100 AND 199;

-- ---- from 0018_circle_links_map.sql ----
-- Richer circle memberships so the circle map has faces, bridges, and a pending join.
-- Uses demo-network users from seed/0017_demo_network.sql (901–903 were removed in migration 0016).

INSERT OR IGNORE INTO circle_members (circle_id, user_id, role) VALUES
  -- Demo network faces across circles (and a few multi-circle bridges)
  (1, 100, 'member'),
  (1, 101, 'member'),
  (1, 102, 'member'),
  (2, 103, 'member'),
  (2, 104, 'member'),
  (2, 105, 'member'),
  (2, 100, 'member'),
  (3, 106, 'member'),
  (3, 107, 'member'),
  (3, 108, 'member'),
  (3, 101, 'member'),
  (4, 109, 'member'),
  (4, 110, 'member'),
  (4, 111, 'member'),
  (4, 104, 'member'),
  (1, 112, 'member'),
  (2, 113, 'member'),
  (3, 114, 'lead'),
  (4, 115, 'lead');

-- Alex (user 3) already bridges Central + Knowledge; mark as an official link.
INSERT OR IGNORE INTO circle_links (user_id, circle_a_id, circle_b_id, status, nominated_by, reviewed_at, reviewed_by)
VALUES (3, 1, 2, 'active', 1, '2026-02-01T12:00:00Z', 1);

-- Official link for Maya (100) between Central and Knowledge.
INSERT OR IGNORE INTO circle_links (user_id, circle_a_id, circle_b_id, status, nominated_by, reviewed_at, reviewed_by)
VALUES (100, 1, 2, 'active', 1, '2026-03-05T12:00:00Z', 1);

-- Samir (101) self-nominates as a pending bridge between Central and Policy.
INSERT OR IGNORE INTO circle_links (user_id, circle_a_id, circle_b_id, status, nominated_by)
VALUES (101, 1, 3, 'pending', 101);

-- Pending join so the map can show a faded face.
INSERT OR IGNORE INTO circle_join_requests (circle_id, user_id, status, created_at)
VALUES (4, 116, 'pending', '2026-02-15T10:00:00Z');

-- ---- from 0019_network_updates.sql ----
-- Sample Alliance network updates for the dashboard “What’s new” feed.

INSERT OR IGNORE INTO network_updates (id, title, body, created_by, created_at, published_at, expires_at)
SELECT
  1,
  'Welcome to the Stewards dashboard feed',
  'Admins can push short Alliance updates here. Members will see them colour-coded alongside messages, Commons items, and circle news.',
  (SELECT id FROM users ORDER BY id ASC LIMIT 1),
  '2026-03-01T12:00:00Z',
  '2026-03-01T12:00:00Z',
  NULL
WHERE NOT EXISTS (SELECT 1 FROM network_updates WHERE id = 1);

INSERT OR IGNORE INTO network_updates (id, title, body, created_by, created_at, published_at, expires_at)
SELECT
  2,
  'Spring gathering planning opens',
  'Circle leads: share proposed dates in your circle channels. A network-wide save-the-date will follow.',
  (SELECT id FROM users ORDER BY id ASC LIMIT 1),
  '2026-03-10T15:00:00Z',
  '2026-03-10T15:00:00Z',
  NULL
WHERE NOT EXISTS (SELECT 1 FROM network_updates WHERE id = 2);

-- ---- from 0020_commons_resources.sql ----
-- Sample Commons resources for the preview (Central Circle and Policy).

-- Built-in resources for the sample circles (circles are seeded after migrations run).
INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT c.id, v.title, 'document', v.core_key, 'system', v.summary
FROM circles c
CROSS JOIN (
  SELECT 'ToR & Decision Log' AS title, 'tor_decisions' AS core_key,
         'Terms of reference for this circle, and a running log of decisions.' AS summary
  UNION ALL SELECT 'Glossary & Contacts', 'glossary_contacts',
         'Shared terms, and the people and organizations this circle works with.'
  UNION ALL SELECT 'Meeting Notes', 'meeting_notes', 'Notes from circle meetings, newest first.'
  UNION ALL SELECT 'Outputs Archive', 'outputs_archive', 'Finished work this circle has produced.'
) v;

UPDATE commons_resources
SET body = 'Purpose: hold alliance-wide coordination for WeAll Canada and support each working circle.

Domain: shared strategy, onboarding of new circles, and the steward agreement.

Decision: Circles meet at least once a month and share notes in the Commons.
Decision: New circles get the four built-in resources automatically.',
    tags = 'Governance|Sociocracy'
WHERE circle_id = 1 AND core_key = 'tor_decisions' AND body = '';

UPDATE commons_resources
SET body = 'Term: Consent — a proposal passes when no one has a reasoned objection.
Term: Wellbeing economy — an economy designed to serve people and the planet.

Contact: Platform Admin — admin@weallcanada.local',
    tags = 'Sociocracy|Wellbeing economy'
WHERE circle_id = 1 AND core_key = 'glossary_contacts' AND body = '';

UPDATE commons_resources
SET body = '2026-12-02 — Central Circle monthly meeting

Present: Platform Admin, Alex
- Check-in round
- Decision: Pilot the new Commons page with Central and Policy circles first.
- Term: Knowledge graph — a map of how our resources and topics connect.
- Output: Steward onboarding guide, version 2.
- Resource: AI and democratic governance reading https://weall.org/resources
- Next meeting in January.

2026-11-04 — Central Circle monthly meeting

- Decision: Circles meet at least once a month and share notes in the Commons.
- Reviewed onboarding feedback from new stewards.',
    tags = 'Governance'
WHERE circle_id = 1 AND core_key = 'meeting_notes' AND body = '';

UPDATE commons_resources
SET body = 'Output: Steward onboarding guide, version 1 (2026-09).
Output: Wellbeing economy explainer for partner organizations (2026-10).',
    tags = 'Wellbeing economy|Onboarding'
WHERE circle_id = 1 AND core_key = 'outputs_archive' AND body = '';

INSERT OR IGNORE INTO commons_resources
  (id, circle_id, title, kind, url, summary, body, tags, status, source, created_by, created_at, updated_at)
VALUES
  (1001, 1, 'Reading & Media Library', 'document', '',
   'Books, podcasts and videos stewards recommend.',
   'Doughnut Economics — Kate Raworth
Reinventing Organizations — Frederic Laloux
Many Voices One Song — Ted Rau and Jerry Koch-Gonzalez (sociocracy handbook)',
   'Wellbeing economy|Sociocracy|Governance', 'approved', 'member', 3,
   '2026-11-10T15:00:00Z', '2026-11-10T15:00:00Z'),
  (1002, 1, 'External Events', 'link', 'https://docs.google.com/document/d/example-external-events',
   'Conferences, webinars and gatherings other groups are hosting.',
   '', 'Events|Wellbeing economy', 'approved', 'member', 1,
   '2026-11-18T15:00:00Z', '2026-11-18T15:00:00Z'),
  (1003, 1, 'AI Discussion', 'link', 'https://docs.google.com/document/d/example-ai-discussion',
   'Working notes on how the alliance uses AI tools, and where we draw lines.',
   '', 'AI|Governance', 'approved', 'member', 3,
   '2026-11-25T15:00:00Z', '2026-11-25T15:00:00Z'),
  (1004, 1, 'Doughnut Economics primer', 'link', 'https://doughnuteconomics.org/about-doughnut-economics',
   'A short introduction to the Doughnut model for new stewards.',
   '', 'Wellbeing economy|Onboarding', 'pending', 'member', 3,
   '2026-12-08T15:00:00Z', '2026-12-08T15:00:00Z'),
  (1005, 1, 'WordPress How-To', 'document', '',
   'Step-by-step guide for posting news on the public website.',
   '1. Sign in to the website dashboard.
2. Choose Posts, then Add New.
3. Add a title, text and a featured image.
4. Ask a second steward to review, then publish.',
   'Onboarding', 'pending', 'member', 3,
   '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z'),
  (1101, 3, 'Federal budget submission 2026', 'link', 'https://weall.org/resources',
   'Our submission to the pre-budget consultation.',
   '', 'Policy|Wellbeing economy', 'approved', 'member', 1,
   '2026-10-01T15:00:00Z', '2026-10-01T15:00:00Z');

-- Bring the sample alliance items and circle-page resources into the Commons
-- (the same copy migration 0023 does for real data).
-- Alliance-wide Knowledge Commons items become Central Circle resources.
INSERT OR IGNORE INTO commons_resources
  (circle_id, title, kind, url, summary, body, tags, status, source, created_by,
   created_at, updated_at, legacy_source, legacy_id)
SELECT c.id, k.title,
       CASE WHEN k.url <> '' THEN 'link' ELSE 'document' END,
       k.url, k.summary, k.body_text, k.tags, 'approved', 'member', k.created_by,
       k.created_at, k.created_at, 'knowledge_item', k.id
FROM knowledge_items k
JOIN circles c ON c.slug = 'central';

-- Resources from circle pages become that circle's Commons resources.
INSERT OR IGNORE INTO commons_resources
  (circle_id, title, kind, url, summary, body, tags, status, source, created_by,
   created_at, updated_at, legacy_source, legacy_id)
SELECT r.circle_id, r.title,
       CASE WHEN r.url <> '' THEN 'link' ELSE 'document' END,
       r.url,
       CASE WHEN r.url <> '' THEN r.note ELSE '' END,
       CASE WHEN r.url <> '' THEN '' ELSE r.note END,
       '', 'approved', 'member', r.created_by,
       r.created_at, r.created_at, 'circle_resource', r.id
FROM circle_resources r;

-- ---- from 0021_roadmap_phase1.sql ----
-- Roadmap Phase 1 sample data: upcoming open circle meetings (shown on Circles cards)
-- and an inbox email from a known steward (name links to their directory card).

INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by) VALUES
  (101, 'Central Circle open meeting', 'Monthly coordination call; all stewards welcome.', '2027-01-06T00:00:00Z', '2027-01-06T01:00:00Z', 'Online', 'stewards', 1, 1),
  (102, 'Knowledge Building tea chat', 'Informal chat about what we are learning.', '2027-01-12T18:00:00Z', '2027-01-12T19:00:00Z', 'Online', 'public', 2, 1),
  (103, 'Policy circle members call', 'Members only.', '2027-01-08T16:00:00Z', '2027-01-08T17:00:00Z', 'Online', 'circle', 3, 1);

INSERT OR IGNORE INTO email_threads (id, subject, status, from_addr, last_message_at, created_at) VALUES
  (101, 'Question about the spring gathering', 'open', 'alex@weallcanada.local', '2026-12-10T15:00:00Z', '2026-12-10T15:00:00Z');

INSERT OR IGNORE INTO email_messages (id, thread_id, direction, from_addr, to_addrs, body_text, admin_user_id, created_at) VALUES
  (101, 101, 'inbound', 'alex@weallcanada.local', 'hello@weallcanada.com', 'Hi team, is there a date yet for the spring gathering? Happy to help plan.', NULL, '2026-12-10T15:00:00Z');

-- ---- from 0022_circle_roles.sql ----
-- Roadmap Phase 2 sample data: named roles with terms, and a sub-circle.
-- Knowledge Building: Noah leads, Amara is Delegate (term to mid-2027), Leo is Secretary (term ended).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role, term_ends_on, assigned_by) VALUES
  (2, 103, 'leader', NULL, 1),
  (2, 104, 'delegate', '2027-06-30', 1),
  (2, 105, 'secretary', '2026-11-30', 1);

-- Policy: Rina is Delegate (so she's also in Central Circle automatically).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role, term_ends_on, assigned_by) VALUES
  (3, 106, 'delegate', '2027-12-31', 1);

-- Seeds load after migrations, so give each other circle one Leader here too: the most
-- recently joined of its seeded leads (one holder per role per circle; the database refuses more).
INSERT OR IGNORE INTO circle_role_assignments (circle_id, user_id, role)
SELECT circle_id, user_id, 'leader' FROM (
  SELECT circle_id, user_id,
         ROW_NUMBER() OVER (PARTITION BY circle_id ORDER BY joined_at DESC, user_id DESC) AS n
  FROM circle_members WHERE role = 'lead'
) WHERE n = 1;

-- Keep the older "lead" flag in step with named roles.
UPDATE circle_members SET role = 'member'
WHERE role = 'lead' AND NOT EXISTS (
  SELECT 1 FROM circle_role_assignments ra
  WHERE ra.circle_id = circle_members.circle_id AND ra.user_id = circle_members.user_id
);
UPDATE circle_members SET role = 'lead'
WHERE EXISTS (
  SELECT 1 FROM circle_role_assignments ra
  WHERE ra.circle_id = circle_members.circle_id AND ra.user_id = circle_members.user_id
);
INSERT OR IGNORE INTO user_roles (user_id, role_id)
SELECT DISTINCT ra.user_id, r.id FROM circle_role_assignments ra JOIN roles r ON r.name = 'circle_lead';

-- Liberating Tools is a sub-circle of Knowledge Building.
UPDATE circles SET parent_circle_id = 2 WHERE id = 4 AND parent_circle_id IS NULL;

-- ---- from 0023_aims_domain.sql ----
-- Roadmap 3.4 sample data: Aims & Domain.
-- Central Circle and Knowledge Building have approved text; Policy has a change from Owen
-- waiting for approval by Central Circle's named roles (Hana) or an admin.
INSERT OR IGNORE INTO circle_aims_domain
  (id, circle_id, aims_html, domain_html, status, proposed_by, proposed_at, reviewed_by, reviewed_at)
VALUES
  (1, 1,
   '<p>Keep WEAll Canada''s circles connected and moving in the same direction.</p><ul><li>Coordinate work across circles</li><li>Make alliance-wide decisions by consent</li></ul>',
   '<p>Alliance-wide strategy, the relationships between circles, and anything no other circle holds.</p>',
   'approved', 1, '2026-11-02T15:00:00Z', 1, '2026-11-02T15:00:00Z'),
  (2, 2,
   '<p>Grow and share what the alliance knows about <strong>wellbeing economies</strong>.</p>',
   '<p>The Knowledge Commons: its structure, its standard documents, and how resources are reviewed.</p>',
   'approved', 103, '2026-11-10T18:30:00Z', 112, '2026-11-12T16:00:00Z'),
  (3, 3,
   '<p>Bring wellbeing economy ideas into <strong>public policy</strong> at every level of government.</p>',
   '<p>Policy briefs, submissions to consultations, and relationships with elected officials.</p>',
   'pending', 107, '2026-12-15T20:00:00Z', NULL, NULL);

-- ---- from 0024_circle_elements.sql ----
-- Roadmap Phase 4 sample data: optional circle elements.
-- Every circle with a welcome note has the Welcome statement added. Central Circle also has
-- Purpose, Policies and a Review date that has passed; Knowledge Building has Current
-- priorities, Key responsibilities and Forum (shown as "Coming soon").
INSERT OR IGNORE INTO circle_elements (circle_id, element_key)
SELECT id, 'welcome' FROM circles WHERE TRIM(COALESCE(welcome_note, '')) <> '';

INSERT OR IGNORE INTO circle_elements (circle_id, element_key, body_html, value_date, updated_by, updated_at)
VALUES
  (1, 'purpose',
   '<p>WEAll Canada''s circles each hold part of the work. Someone needs to keep them connected, settle questions that cross circles, and hold the alliance''s overall direction.</p>',
   NULL, 1, '2026-11-02T15:00:00Z'),
  (1, 'policies',
   '<ul><li>Alliance-wide decisions are made by consent at Central Circle meetings.</li><li>Every circle sends its Leader and Delegate.</li><li>Notes are shared with all stewards within a week.</li></ul>',
   NULL, 1, '2026-11-02T15:00:00Z'),
  (1, 'review_date', '', '2026-12-01', 1, '2026-11-02T15:00:00Z'),
  (2, 'priorities',
   '<ol><li>Organize the Knowledge Commons into folders.</li><li>Agree on standard documents for every circle.</li></ol>',
   NULL, 1, '2026-12-01T18:00:00Z'),
  (2, 'responsibilities',
   '<p>Reviewing resources shared to the Commons, and keeping its structure easy to use.</p>',
   NULL, 1, '2026-12-01T18:00:00Z'),
  (2, 'forum', '', NULL, 1, '2026-12-01T18:00:00Z');

-- ---- from 0025_circle_setup.sql ----
-- Roadmap Phase 4b sample data (Q4.8–Q4.10): Knowledge Building has changed its internal
-- meeting template and added a custom "Commons review session" template. Every other template
-- uses the standard text.
INSERT OR IGNORE INTO meeting_notes_templates (circle_id, kind, name, body_html, created_by, updated_by, updated_at)
VALUES
  (2, 'internal', '',
   '<h3>Check-in</h3><p>One word or sentence each.</p><h3>Agenda</h3><p></p><h3>Decisions</h3><p></p><h3>Next steps</h3><ul><li>Who does what by when</li></ul><h3>Check-out</h3><p></p>',
   1, 1, '2026-12-10T17:00:00Z');
INSERT INTO meeting_notes_templates (circle_id, kind, name, body_html, created_by, updated_by, updated_at)
SELECT 2, 'custom', 'Commons review session',
   '<h3>New resources since last time</h3><ul><li></li></ul><h3>Anything to move, merge or archive</h3><p></p><h3>Tags to tidy up</h3><p></p>',
   1, 1, '2026-12-12T17:00:00Z'
WHERE NOT EXISTS (SELECT 1 FROM meeting_notes_templates WHERE circle_id = 2 AND kind = 'custom' AND name = 'Commons review session');

-- ---- from 0026_event_types_approvals.sql ----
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

-- ---- from 0027_event_repeats.sql ----
-- Roadmap 5.5 sample data: Knowledge Building's fortnightly check-in, four meetings in one series.
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, status, series_id, repeat_rule, repeat_until) VALUES
  (511, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-01-14T17:00:00Z', '2027-01-14T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28'),
  (512, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-01-28T17:00:00Z', '2027-01-28T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28'),
  (513, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-02-11T17:00:00Z', '2027-02-11T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28'),
  (514, 'Knowledge Building check-in', 'Short fortnightly check-in.', '2027-02-25T17:00:00Z', '2027-02-25T17:45:00Z', 'Online', 'stewards', 2, 1, 'internal', 'approved', 511, 'biweekly', '2027-02-28');

-- ---- from 0028_pods.sql ----
-- Roadmap 5.4 sample data: pods.
-- Pod 1 (approved, open): Maya (100) started it; Elena (102) and Noah (103) joined. It has one
--   approved loose meeting (521) and one Elena submitted that waits for Maya's approval (522, Q5.7).
-- Pod 2 (waiting for admin approval): Theo (116) started it.
-- Pod 3 (closed): Hana (112)'s pod ended 2026-11-30.
INSERT OR IGNORE INTO pods (id, name, description, created_by, status, ends_on, reviewed_by, reviewed_at, created_at) VALUES
  (1, 'Doughnut economics reading group', 'Reading Kate Raworth''s Doughnut Economics together, a chapter a fortnight, and talking about what it means for Canadian cities.', 100, 'approved', '2027-06-30', 1, '2026-12-01T15:00:00Z', '2026-11-28T10:00:00Z'),
  (2, 'Four-day work week', 'Gathering research and stories on shorter working weeks, to share with the Policy circle.', 116, 'pending', NULL, NULL, NULL, '2026-12-16T09:30:00Z'),
  (3, 'COP31 watch party', 'Watching and discussing the COP31 climate talks together.', 112, 'approved', '2026-11-30', 1, '2026-11-02T12:00:00Z', '2026-11-01T12:00:00Z');

INSERT OR IGNORE INTO pod_members (pod_id, user_id, joined_at) VALUES
  (1, 100, '2026-11-28T10:00:00Z'),
  (1, 102, '2026-12-02T18:00:00Z'),
  (1, 103, '2026-12-05T08:15:00Z'),
  (2, 116, '2026-12-16T09:30:00Z'),
  (3, 112, '2026-11-01T12:00:00Z'),
  (3, 108, '2026-11-03T12:00:00Z');

INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, sub_label, status, reviewed_by, reviewed_at, pod_id) VALUES
  (521, 'Doughnut reading group: chapters 1–2', 'Bring one idea that surprised you.', '2027-01-12T00:00:00Z', '2027-01-12T01:00:00Z', 'Online', 'stewards', NULL, 100, 'loose', 'tea_chat', 'approved', 100, '2026-12-03T10:00:00Z', 1),
  (522, 'Doughnut reading group: chapters 3–4', 'Second session.', '2027-01-26T00:00:00Z', '2027-01-26T01:00:00Z', 'Online', 'stewards', NULL, 102, 'loose', 'tea_chat', 'pending', NULL, NULL, 1);

-- ---- from 0029_event_reminders.sql ----
-- Roadmap Phase 5c sample data (times are relative to when the preview database is set up):
--   531: Knowledge Building tea chat about 20 hours away; the admin (1) and Elena (102) are going,
--        so the admin gets a "Tomorrow" reminder.
--   532: a paused Policy reading session (on hold, no RSVPs).
--   533: a cancelled meetup (shows as Cancelled for a week, then is deleted).
--   534: a meeting that ended yesterday that the admin went to, so they get a follow-up.
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, sub_label, status, reviewed_by, reviewed_at, paused_at, cancelled_at) VALUES
  (531, 'Knowledge Building tea chat', 'An informal chat about what we are reading.',
   strftime('%Y-%m-%dT%H:00:00Z', 'now', '+20 hours'), strftime('%Y-%m-%dT%H:45:00Z', 'now', '+20 hours'),
   'Online', 'stewards', 2, 102, 'internal', 'tea_chat', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  (532, 'Wellbeing budget reading session', 'Paused while the circle picks the next report.',
   strftime('%Y-%m-%dT18:00:00Z', 'now', '+10 days'), strftime('%Y-%m-%dT19:00:00Z', 'now', '+10 days'),
   'Online', 'stewards', 2, 1, 'internal', 'workshop', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
   strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL),
  (533, 'Toronto stewards meetup', 'Cancelled: the venue fell through.',
   strftime('%Y-%m-%dT23:00:00Z', 'now', '+5 days'), strftime('%Y-%m-%dT23:59:00Z', 'now', '+5 days'),
   'Toronto', 'stewards', NULL, 1, 'loose', '', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
   NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  (534, 'Knowledge Building planning call', 'Planning the next quarter.',
   strftime('%Y-%m-%dT15:00:00Z', 'now', '-1 day'), strftime('%Y-%m-%dT16:00:00Z', 'now', '-1 day'),
   'Online', 'stewards', 2, 1, 'internal', '', 'approved', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL);

INSERT OR IGNORE INTO event_rsvps (event_id, user_id, status) VALUES
  (531, 1, 'going'),
  (531, 102, 'going'),
  (533, 1, 'going'),
  (534, 1, 'going');

INSERT OR IGNORE INTO notifications (user_id, kind, event_id, message, href, dedupe_key) VALUES
  (1, 'event_cancelled', 533, 'Toronto stewards meetup was cancelled.', '/stewards/events#event-533', 'seed:533');

-- ---- from 0030_commons_structure.sql ----
-- Commons structure sample data (Roadmap Phase 6). Circles and their built-in resources are seeded
-- after migrations run, so repeat migration 0037's conversion here, then add sample folders,
-- privacy levels and a pinned item. Safe to run on every start.

UPDATE commons_resources
SET title = 'ToR', summary = 'Terms of reference for this circle.'
WHERE core_key = 'tor_decisions' AND title = 'ToR & Decision Log';

INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Decision Log', 'document', 'decision_log', 'system', 'Decisions this circle has made, newest first.'
FROM circles;
INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Agenda', 'document', 'agenda', 'system', 'Topics waiting for the next meetings.'
FROM circles;

INSERT INTO commons_resources
  (circle_id, title, kind, summary, body, tags, status, source, parent_id, created_at, updated_at)
SELECT m.circle_id, 'Earlier meeting notes', 'document',
       'Meeting notes written before the Meeting notes folder existed.',
       m.body, m.tags, 'approved', 'system', m.id, m.created_at, m.updated_at
FROM commons_resources m
WHERE m.core_key = 'meeting_notes' AND TRIM(m.body) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM commons_resources x WHERE x.parent_id = m.id AND x.title = 'Earlier meeting notes'
  );
UPDATE commons_resources
SET is_folder = 1, body = '', tags = '',
    summary = 'Notes from each meeting, and the templates they start from.'
WHERE core_key = 'meeting_notes';

-- Central Circle: a "Reading & references" folder with a "Podcasts" folder inside it.
INSERT OR IGNORE INTO commons_resources
  (id, circle_id, title, kind, url, summary, body, tags, status, source, created_by, is_folder, parent_id, visibility, created_at, updated_at)
VALUES
  (1201, 1, 'Reading & references', 'document', '', 'Books, articles and podcasts stewards recommend.', '', '',
   'approved', 'member', 1, 1, NULL, 'circle', '2026-11-05T15:00:00Z', '2026-11-05T15:00:00Z'),
  (1202, 1, 'Podcasts', 'document', '', 'Episodes worth a listen.', '', '',
   'approved', 'member', 1, 1, 1201, 'circle', '2026-11-06T15:00:00Z', '2026-11-06T15:00:00Z'),
  (1203, 1, 'Wellbeing economy podcast episode', 'link', 'https://open.spotify.com/episode/example-wellbeing-economy',
   'An interview on building economies that serve people and the planet.', '', 'Wellbeing economy|Podcast',
   'approved', 'member', 3, 0, 1202, 'stewards', '2026-11-20T15:00:00Z', '2026-11-20T15:00:00Z'),
  (1204, 1, 'Doughnut Economics (book)', 'link', 'https://openlibrary.org/works/OL19349563W',
   'Kate Raworth''s book on the Doughnut model.', '', 'Wellbeing economy|Books',
   'approved', 'member', 1, 0, 1201, 'circle', '2026-11-21T15:00:00Z', '2026-11-21T15:00:00Z');

-- Move the sample reading list into the folder, share a few items more widely, and pin one.
UPDATE commons_resources SET parent_id = 1201 WHERE id = 1001 AND parent_id IS NULL;
UPDATE commons_resources SET visibility = 'stewards' WHERE id = 1002 AND visibility = 'circle';
UPDATE commons_resources SET visibility = 'public' WHERE id = 1101 AND visibility = 'circle';
UPDATE commons_resources SET pinned_at = '2026-12-01T15:00:00Z', pinned_by = 1 WHERE id = 1003 AND pinned_at IS NULL;

-- ---- from 0031_meeting_notes.sql ----
-- Roadmap Phase 7 sample data: meeting notes (times are relative to when the preview database is set up).
--   Event 534 (Knowledge Building planning call, yesterday) gets its notes automatically the first
--   time any page loads, from the circle's Internal meeting template.
--   535: a Doughnut reading group (pod 1) meetup that started two hours ago: gets Loose notes automatically.
--   Notes 1: a Knowledge Building meeting that wasn't scheduled, written up by Elena (102), for all stewards.
--   Notes 2: an older Knowledge Building meeting, circle members only.
--   Notes 3: an earlier Doughnut reading group meetup (pod 1), written by Maya (100).
INSERT OR IGNORE INTO events (id, title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                              event_type, sub_label, status, reviewed_by, reviewed_at, pod_id) VALUES
  (535, 'Doughnut reading group: introduction', 'Getting to know each other and the book.',
   strftime('%Y-%m-%dT%H:00:00Z', 'now', '-2 hours'), strftime('%Y-%m-%dT%H:00:00Z', 'now', '+1 hours'),
   'https://meet.example.org/doughnut', 'stewards', NULL, 100, 'loose', 'tea_chat', 'approved', 100,
   strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 1);

INSERT OR IGNORE INTO event_rsvps (event_id, user_id, status) VALUES
  (535, 100, 'going'),
  (535, 102, 'going'),
  (534, 102, 'going');

INSERT OR IGNORE INTO meeting_notes
  (id, event_id, circle_id, pod_id, title, meeting_date, meeting_type, visibility, body_html,
   created_by, updated_by, created_at, updated_at) VALUES
  (1, NULL, 2, NULL, 'Knowledge Building check-in', date('now', '-8 days'), 'internal', 'stewards',
   '<h3>Meeting details</h3><ul><li><strong>Meeting:</strong> Knowledge Building check-in</li><li><strong>When:</strong> '
     || date('now', '-8 days') || '</li><li><strong>Type:</strong> Internal meeting</li><li><strong>Who came:</strong> Elena, Maya, Noah</li></ul>'
     || '<h3>Check-in</h3><p>Everyone is reading the new wellbeing budget report.</p>'
     || '<h3>Agenda</h3><ol><li>Reading list for the new year</li><li>Glossary clean-up</li></ol>'
     || '<h3>Discussion</h3><p>We agreed the reading list should include at least one Indigenous economics source.</p>'
     || '<h3>Decisions</h3><p>Glossary clean-up goes ahead in January.</p>'
     || '<h3>Action items</h3><ul><li>Elena drafts the reading list by Jan 10</li><li>Noah reviews the glossary</li></ul>'
     || '<h3>Check-out</h3><p>Energised.</p>',
   102, 102, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-8 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-7 days')),
  (2, NULL, 2, NULL, 'Knowledge Building retro', date('now', '-36 days'), 'internal', 'circle',
   '<h3>Meeting details</h3><ul><li><strong>Meeting:</strong> Knowledge Building retro</li><li><strong>When:</strong> '
     || date('now', '-36 days') || '</li><li><strong>Type:</strong> Internal meeting</li></ul>'
     || '<h3>Check-in</h3><p>A quieter month.</p><h3>Discussion</h3><p>What worked: the shared reading notes. What didn’t: too many channels.</p>'
     || '<h3>Action items</h3><ul><li>Move discussions to one place</li></ul>',
   1, 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-36 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-35 days')),
  (3, NULL, NULL, 1, 'Doughnut reading group: kick-off chat', date('now', '-14 days'), 'loose', 'stewards',
   '<h3>Meeting details</h3><ul><li><strong>Meeting:</strong> Doughnut reading group: kick-off chat</li><li><strong>When:</strong> '
     || date('now', '-14 days') || '</li><li><strong>Type:</strong> Loose meeting</li></ul>'
     || '<h3>Who came</h3><p>Maya, Elena, Noah</p><h3>What we talked about</h3><ul><li>How often to meet</li><li>Which edition to read</li></ul>'
     || '<h3>Ideas worth keeping</h3><p>Invite someone from the Policy circle to chapter 6.</p><h3>Next time</h3><p>Chapters 1–2.</p>',
   100, 100, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-14 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-14 days'));

-- ---- from 0032_agenda_decisions.sql ----
-- Roadmap Phase 8a sample data: Knowledge Building's (circle 2) Agenda and Decision log.
--   Agenda items 1–4: one in each priority box. 5: a suggestion from Alex (3, a plain member)
--   waiting for approval. 6: an item that was decided (decision 102 points back to it).
--   Decision 101: decided in meeting notes 1, revisit in 6 months.
--   Decision 102: settled agenda item 6, between meetings, revisit in 1 year.
--   Decision 103: an older decision whose revisit date has passed: it goes back on the Agenda
--   (and Noah, Rina and the other named roles get a notice) the first time a page loads.
INSERT OR IGNORE INTO circle_decisions
  (id, circle_id, title, detail, decided_at, created_by, created_at, revisit, revisit_on, meeting_note_id, agenda_item_id) VALUES
  (101, 2, 'Glossary clean-up goes ahead in January',
   'Noah leads it; everyone flags unclear terms in the Glossary document first.',
   date('now', '-8 days') || 'T12:00:00Z', 103, date('now', '-8 days') || 'T12:00:00Z',
   '6m', date('now', '-8 days', '+6 months'), 1, NULL),
  (102, 2, 'Reading list includes at least one Indigenous economics source',
   'Agreed by email after the check-in.',
   date('now', '-5 days') || 'T12:00:00Z', 103, date('now', '-5 days') || 'T12:00:00Z',
   '1y', date('now', '-5 days', '+12 months'), NULL, NULL),
  (103, 2, 'Monthly knowledge share on the first Thursday',
   'A 30-minute open session where anyone presents something they learned.',
   date('now', '-13 months') || 'T12:00:00Z', 103, date('now', '-13 months') || 'T12:00:00Z',
   '1y', date('now', '-1 months'), NULL, NULL);

INSERT OR IGNORE INTO agenda_items
  (id, circle_id, title, details, important, urgent, status, source, meeting_note_id, decision_id,
   submitted_by, reviewed_by, reviewed_at, created_at, updated_at) VALUES
  (1, 2, 'Funding application for the knowledge hub', 'Deadline is at the end of the month.', 1, 1, 'open', 'manual', NULL, NULL,
   103, 103, date('now', '-6 days') || 'T15:00:00Z', date('now', '-6 days') || 'T15:00:00Z', date('now', '-6 days') || 'T15:00:00Z'),
  (2, 2, 'Plan the spring learning series', 'Themes, speakers and dates.', 1, 0, 'open', 'notes', 1, NULL,
   102, 103, date('now', '-8 days') || 'T15:00:00Z', date('now', '-8 days') || 'T15:00:00Z', date('now', '-8 days') || 'T15:00:00Z'),
  (3, 2, 'Reply to the university partnership email', '', 0, 1, 'open', 'manual', NULL, NULL,
   104, 104, date('now', '-3 days') || 'T15:00:00Z', date('now', '-3 days') || 'T15:00:00Z', date('now', '-3 days') || 'T15:00:00Z'),
  (4, 2, 'Rename the shared drive folders', 'Make them match the Commons folders.', 0, 0, 'open', 'manual', NULL, NULL,
   105, 105, date('now', '-2 days') || 'T15:00:00Z', date('now', '-2 days') || 'T15:00:00Z', date('now', '-2 days') || 'T15:00:00Z'),
  (5, 2, 'Start a podcast list in the Commons', 'I can collect the first ten.', 1, 0, 'suggested', 'manual', NULL, NULL,
   3, NULL, NULL, date('now', '-1 days') || 'T15:00:00Z', date('now', '-1 days') || 'T15:00:00Z'),
  (6, 2, 'Reading list for the new year', '', 1, 0, 'decided', 'notes', 1, 102,
   102, 103, date('now', '-8 days') || 'T15:00:00Z', date('now', '-8 days') || 'T15:00:00Z', date('now', '-5 days') || 'T12:00:00Z');

-- Link decision 102 and agenda item 6 both ways (after both exist).
UPDATE circle_decisions SET agenda_item_id = 6 WHERE id = 102 AND agenda_item_id IS NULL;

-- The Dashboard's "What's new" shows the 15 newest items. These recent decisions would push the
-- sample welcome post (March 2026) off it, so date the welcome post to a few weeks before the preview.
UPDATE network_updates
SET published_at = strftime('%Y-%m-%dT12:00:00Z', 'now', '-21 days'),
    created_at = strftime('%Y-%m-%dT12:00:00Z', 'now', '-21 days')
WHERE id = 1 AND title = 'Welcome to the Stewards dashboard feed';

-- ---- from 0033_polls_shared_topics.sql ----
-- Roadmap Phase 8b sample data: polls in meeting notes (8.5) and a cross-circle topic (8.6).
--   Poll 1 (notes 1, Knowledge Building check-in, readable by all stewards): single choice, named,
--     asked of the circle's members, added by Noah (103). Amara (104) and Maya (100) picked option 1,
--     Leo (105) option 2. Alex (3) hasn't answered yet.
--   Poll 2 (notes 2, Knowledge Building retro, circle members only): free text, anonymous, asked of
--     picked stewards: Jonas (109, not in the circle), Amara (104) and Alex (3). Amara answered.
--     Jonas can't read the notes, so he sees results only once he's answered (Q8.8).
--   Agenda item 900: Policy (circle 3) suggested a topic for Knowledge Building's Agenda from one of
--     its meetings; it waits for Knowledge Building's named roles (Q8.7).
INSERT OR IGNORE INTO polls (id, circle_id, meeting_note_id, question, details, kind, anonymous, audience, status, created_by, created_at) VALUES
  (1, 2, 1, 'Which week works for the spring learning series kick-off?',
   'We’ll confirm the date at the next check-in.', 'single', 0, 'members', 'open', 103,
   date('now', '-2 days') || 'T14:00:00Z'),
  (2, 2, 2, 'What should we change about how we run the retro?', '', 'text', 1, 'people', 'open', 103,
   date('now', '-1 days') || 'T09:00:00Z');

INSERT OR IGNORE INTO poll_options (id, poll_id, label, position) VALUES
  (1, 1, 'First week of March', 0),
  (2, 1, 'Second week of March', 1),
  (3, 1, 'Later in the spring', 2);

INSERT OR IGNORE INTO poll_recipients (poll_id, user_id)
  SELECT 1, cm.user_id FROM circle_members cm WHERE cm.circle_id = 2;
INSERT OR IGNORE INTO poll_recipients (poll_id, user_id) VALUES (1, 3), (1, 100), (1, 104), (1, 105), (2, 109), (2, 104), (2, 3);

INSERT OR IGNORE INTO poll_responses (id, poll_id, user_id, option_id, text_answer, created_at) VALUES
  (1, 1, 104, 1, '', date('now', '-2 days') || 'T15:00:00Z'),
  (2, 1, 100, 1, '', date('now', '-1 days') || 'T10:00:00Z'),
  (3, 1, 105, 2, '', date('now', '-1 days') || 'T11:00:00Z'),
  (4, 2, 104, NULL, 'Keep it shorter and end with one thing to try next time.', date('now', '-1 days') || 'T12:00:00Z');

INSERT OR IGNORE INTO agenda_items
  (id, circle_id, title, details, important, urgent, status, source, meeting_note_id, from_circle_id,
   submitted_by, created_at, updated_at) VALUES
  (900, 2, 'Shared research for the federal budget consultation',
   'Policy would like Knowledge Building to gather sources for a joint submission.', 1, 0, 'suggested', 'notes', NULL, 3,
   106, date('now', '-1 days') || 'T16:00:00Z', date('now', '-1 days') || 'T16:00:00Z');

-- ---- from 0034_forums.sql ----
-- Roadmap Phase 9a sample data, in the forum-section model (migration 0055, client revisions
-- 2026-12-21: one section per circle plus Alliance-wide; threads are public or private):
--   Section 1: Alliance-wide. Thread 1 (public) has replies from Alex (3) and Amara (104). The
--     Reading & Media Library (1001) is connected to the section.
--   Section 2: Knowledge Building. Thread 2 (private, circle members only) has a reply from Maya
--     (100) and one from Leo (105) that Noah (103, Leader) hid as moderator. Jonas (109) isn't in
--     the circle, so he can open the section but not thread 2.
--   Section 3: Policy. Thread 3 (public), started by Rina (106, Leader and Delegate), no replies yet.
--   Starter threads ("General", "Circle chat") are added by the site the first time a section is opened.
--   Chat links: Knowledge Building's circle has a Signal group; section 2 has a WhatsApp group.
INSERT OR IGNORE INTO forums (id, circle_id, title, description, visibility, created_by, created_at, updated_at, is_section) VALUES
  (1, NULL, 'Alliance-wide', 'Open conversation for every steward: introductions, questions and ideas that don’t belong to one circle.',
   'stewards', 1, date('now', '-10 days') || 'T15:00:00Z', date('now', '-10 days') || 'T15:00:00Z', 1),
  (2, 2, 'Knowledge Building', 'Planning the spring learning series: speakers, readings and dates.',
   'stewards', 103, date('now', '-6 days') || 'T15:00:00Z', date('now', '-6 days') || 'T15:00:00Z', 1),
  (3, 3, 'Policy', 'Gathering ideas for a joint submission. Every steward is welcome to add sources.',
   'stewards', 106, date('now', '-3 days') || 'T15:00:00Z', date('now', '-3 days') || 'T15:00:00Z', 1);

INSERT OR IGNORE INTO forum_threads (id, forum_id, title, created_by, created_at, last_post_at, visibility) VALUES
  (1, 1, 'Welcome! Introduce yourself here', 1, date('now', '-10 days') || 'T15:05:00Z', date('now', '-2 days') || 'T09:30:00Z', 'public'),
  (2, 2, 'Reading list for March', 103, date('now', '-5 days') || 'T10:00:00Z', date('now', '-1 days') || 'T16:00:00Z', 'private'),
  (3, 3, 'Sources on wellbeing budgets in other countries', 106, date('now', '-3 days') || 'T15:10:00Z', date('now', '-3 days') || 'T15:10:00Z', 'public');

INSERT OR IGNORE INTO forum_posts (id, thread_id, author_id, body_html, created_at, hidden_at, hidden_by) VALUES
  (1, 1, 1, '<p>This is a space for the whole alliance. Say hello, share what you’re working on, and tell us what brought you to WEAll Canada.</p>',
   date('now', '-10 days') || 'T15:05:00Z', NULL, NULL),
  (2, 1, 3, '<p>Hi everyone! I’m Alex, based in Halifax. I work on community energy projects and I’m keen to learn more about <strong>sociocracy</strong>.</p>',
   date('now', '-8 days') || 'T11:00:00Z', NULL, NULL),
  (3, 1, 104, '<p>Welcome Alex! Knowledge Building is running a learning series this spring. Come along.</p>',
   date('now', '-2 days') || 'T09:30:00Z', NULL, NULL),
  (4, 2, 103, '<p>Let’s pick three readings for March. My suggestions:</p><ul><li>Doughnut Economics, chapter 1</li><li>Many Voices One Song, chapter 2</li></ul>',
   date('now', '-5 days') || 'T10:00:00Z', NULL, NULL),
  (5, 2, 100, '<p>Both look good. Could we add something on Indigenous economics?</p>',
   date('now', '-3 days') || 'T14:00:00Z', NULL, NULL),
  (6, 2, 105, '<p>Off-topic post moved elsewhere.</p>',
   date('now', '-2 days') || 'T12:00:00Z', date('now', '-1 days') || 'T09:00:00Z', 103),
  (7, 2, 103, '<p>Great idea, Maya. I’ll ask around for suggestions.</p>',
   date('now', '-1 days') || 'T16:00:00Z', NULL, NULL),
  (8, 3, 106, '<p>New Zealand and Wales both have wellbeing budgets. Please add any reports or articles you know of.</p>',
   date('now', '-3 days') || 'T15:10:00Z', NULL, NULL);

INSERT OR IGNORE INTO commons_resource_forums (resource_id, forum_id, thread_id) VALUES (1001, 1, NULL);

INSERT OR IGNORE INTO chat_links (id, circle_id, forum_id, label, url, created_by) VALUES
  (1, 2, NULL, 'Knowledge Building chat', 'https://signal.group/#example-knowledge-building', 103),
  (2, NULL, 2, 'Learning series organizers', 'https://chat.whatsapp.com/example-learning-series', 103);

-- Knowledge Building already shows the Forum section (seed 0024); Policy shows it too.
INSERT OR IGNORE INTO circle_elements (circle_id, element_key) VALUES (3, 'forum');

-- ---- from 0035_notification_settings.sql ----
-- Preview data for Phase 9b: one unread message from Alex to Admin, and Alex gets emails for @mentions.

INSERT OR IGNORE INTO steward_messages (id, thread_id, from_user_id, body, created_at) VALUES
  (2043, 204, 3, 'Thanks! Could we talk about the forums at the next Central Circle meeting?', '2026-12-19T15:30:00Z');

UPDATE steward_threads SET last_message_at = '2026-12-19T15:30:00Z'
WHERE id = 204 AND last_message_at < '2026-12-19T15:30:00Z';

INSERT OR IGNORE INTO notification_settings (user_id, email_messages, email_forum_replies, email_mentions) VALUES
  (3, 0, 0, 1);

-- ---- from 0036_dashboard_layouts.sql ----
-- Preview data for Phase 10: Iris (115) has customized her dashboard (Messages first and wide,
-- Forums and Polls turned on, Alliance updates hidden). Everyone else has the standard layout.
INSERT OR IGNORE INTO dashboard_layouts (user_id, layout_json) VALUES
  (115, '[{"key":"messages","size":"wide","hidden":false},{"key":"assigned","size":"narrow","hidden":false},{"key":"events","size":"narrow","hidden":false},{"key":"forums","size":"narrow","hidden":false},{"key":"polls","size":"narrow","hidden":false},{"key":"alliance","size":"narrow","hidden":true},{"key":"circles","size":"narrow","hidden":true},{"key":"agenda","size":"narrow","hidden":true},{"key":"reminders","size":"narrow","hidden":true}]');

-- ---- from 0037_onboarding_faq.sql ----
-- Preview data for Roadmap Phase 14.
-- 14.2: Alex (3) suggested a better answer for "What are circles?" (circles grow by invitation,
-- there's no join request any more). It waits for an admin.
INSERT OR IGNORE INTO faq_suggestions (id, faq_id, answer, note, suggested_by, status, created_at) VALUES
  (1, 2, 'Circles are small sociocratic working groups, such as Policy and Knowledge Building. Each has its own purpose, members and meetings. Circles grow by invitation: read a circle''s page, get in touch with its Leader, and they can invite you in. See "How to join a circle" in the Commons.', 'The old answer says to request to join, but circles now work by invitation.', 3, 'pending', '2026-12-19T15:30:00Z');

-- 14.1: Alex has looked at the circles and read the joining guide.
INSERT OR IGNORE INTO onboarding_steps (user_id, step, done_at) VALUES
  (3, 'circles', '2026-12-10T10:00:00Z'),
  (3, 'guide', '2026-12-10T10:05:00Z');
