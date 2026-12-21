-- Starter settings for every environment (local preview, staging). No sample people or content.
-- Safe to run more than once: INSERT OR IGNORE never overwrites what's already there.
-- Sample people and content for the automatic checks live in tests/fixtures/sample-data.sql.

INSERT OR IGNORE INTO circles (id, slug, name, color_token, status, description) VALUES
  (1, 'central', 'Central Circle', 'charcoal', 'active', 'Coordination hub for WeAll Canada.');

-- Circle details (migration 0056): sample How to join text when it's still empty. About this
-- circle starts with its default headings from the column default.
UPDATE circles SET how_to_join = 'Join one of our open meetings and let us know if you are interested.'
WHERE slug = 'central' AND TRIM(COALESCE(how_to_join, '')) = '';

INSERT OR IGNORE INTO faqs (id, question, answer, sort_order) VALUES
  (1, 'How do I become a steward?', 'Apply on the Stewards Platform. An admin reviews and approves applications.', 1),
  (2, 'What are circles?', 'Circles are sociocratic working groups. Each circle explains how to join on the Circles page.', 2),
  (3, 'Who can use alliance email?', 'Platform admins and circle leads can work the shared inbox and (admins) send campaigns.', 3);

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
    NULL
  ),
  (
    'charter_body',
    'As a WeAll Canada steward I will act with care for people and planet, share learning openly, honour consent and privacy in the directory, and help the alliance stay purposeful, hospitable, and accountable.',
    '2026-01-01T00:00:00Z',
    NULL
  ),
  (
    'charter_version',
    '2026.1',
    '2026-01-01T00:00:00Z',
    NULL
  ),
  (
    'about_prompt',
    'What else would you like to share about yourself?',
    '2026-01-01T00:00:00Z',
    NULL
  ),
  (
    'about_hint',
    'A free space to share as much or as little as you’d like — your work, keywords, or even a favourite poem.',
    '2026-01-01T00:00:00Z',
    NULL
  ),
  (
    'tor_fields',
    'Care for people and planet|Share learning openly|Honour consent and privacy|Stay purposeful and accountable',
    '2026-01-01T00:00:00Z',
    NULL
  );
