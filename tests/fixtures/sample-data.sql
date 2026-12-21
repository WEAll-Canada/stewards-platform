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
