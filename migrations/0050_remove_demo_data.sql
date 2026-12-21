-- Remove the demo data so staging (and production) can start setting up real circles.
--
-- Removes:
--   * every sample account (emails ending @weallcanada.local or @demo.weall.local),
--     plus everything those accounts posted, sent or created
--   * the sample circles Knowledge Building, Policy, Liberating Tools and Grassroots,
--     with everything inside them (members, events, Commons resources, invitations)
--   * sample contact-form messages, inbox threads, FAQ, network updates and activity
--
-- Keeps:
--   * every real (imported or signed-up) member and their own data
--   * Central Circle and anything real people added to it (its built-in Commons
--     resources are kept; only the sample text placed in them is cleared, and only
--     if nobody has edited it since)
--   * starter settings: survey options, Living Charter, email templates, FAQs 1-3
--
-- Sample data now lives only in tests/fixtures/sample-data.sql (automatic checks).
-- Also removes the sample pods, forums, polls, agenda topics and meeting notes added for
-- the roadmap features.
-- Matches on email, slug and exact text, never on numeric ids alone, so a real record
-- that happens to share an id with a sample one is never touched.

-- 1. Sample records not tied to an account.
DELETE FROM messages
WHERE (id = 1 AND name = 'Sample Visitor' AND body = 'This is a sample message from the seed data.')
   OR (id = 2 AND name = 'Another Visitor' AND body = 'Seed data makes the preview work offline.');

DELETE FROM email_threads
WHERE id IN (1, 2, 3, 4)
  AND subject IN (
    'Hello from a community partner',
    'Workshop follow-up — room capacity',
    'Media request: wellbeing economy explainer',
    'Volunteer offer from Halifax'
  );

DELETE FROM email_threads
WHERE (id = 101 AND subject = 'Question about the spring gathering')
   OR lower(from_addr) LIKE '%@weallcanada.local'
   OR lower(from_addr) LIKE '%@demo.weall.local';

DELETE FROM faqs WHERE id = 100 AND answer = '';

DELETE FROM network_updates
WHERE (id = 1 AND title = 'Welcome to the Stewards dashboard feed')
   OR (id = 2 AND title = 'Spring gathering planning opens');

-- 2. Sample text in Central Circle's built-in Commons resources (only if unedited).
UPDATE commons_resources SET body = '', tags = ''
WHERE core_key = 'tor_decisions' AND circle_id IN (SELECT id FROM circles WHERE slug = 'central')
  AND tags = 'Governance|Sociocracy'
  AND replace(body, char(13), '') = 'Purpose: hold alliance-wide coordination for WeAll Canada and support each working circle.

Domain: shared strategy, onboarding of new circles, and the steward agreement.

Decision: Circles meet at least once a month and share notes in the Commons.
Decision: New circles get the four built-in resources automatically.';

UPDATE commons_resources SET body = '', tags = ''
WHERE core_key = 'glossary_contacts' AND circle_id IN (SELECT id FROM circles WHERE slug = 'central')
  AND tags = 'Sociocracy|Wellbeing economy'
  AND replace(body, char(13), '') = 'Term: Consent — a proposal passes when no one has a reasoned objection.
Term: Wellbeing economy — an economy designed to serve people and the planet.

Contact: Platform Admin — admin@weallcanada.local';

UPDATE commons_resources SET body = '', tags = ''
WHERE core_key = 'meeting_notes' AND circle_id IN (SELECT id FROM circles WHERE slug = 'central')
  AND tags = 'Governance'
  AND replace(body, char(13), '') = '2026-12-02 — Central Circle monthly meeting

Present: Platform Admin, Alex
- Check-in round
- Decision: Pilot the new Commons page with Central and Policy circles first.
- Term: Knowledge graph — a map of how our resources and topics connect.
- Output: Steward onboarding guide, version 2.
- Resource: AI and democratic governance reading https://weall.org/resources
- Next meeting in January.

2026-11-04 — Central Circle monthly meeting

- Decision: Circles meet at least once a month and share notes in the Commons.
- Reviewed onboarding feedback from new stewards.';

UPDATE commons_resources SET body = '', tags = ''
WHERE core_key = 'outputs_archive' AND circle_id IN (SELECT id FROM circles WHERE slug = 'central')
  AND tags = 'Wellbeing economy|Onboarding'
  AND replace(body, char(13), '') = 'Output: Steward onboarding guide, version 1 (2026-09).
Output: Wellbeing economy explainer for partner organizations (2026-10).';

-- The Commons folders change (migration 0037) moved the sample meeting notes above into an
-- "Earlier meeting notes" document; remove it if nobody has edited it.
DELETE FROM commons_resources
WHERE title = 'Earlier meeting notes' AND source = 'system'
  AND circle_id IN (SELECT id FROM circles WHERE slug = 'central')
  AND tags = 'Governance'
  AND replace(body, char(13), '') = '2026-12-02 — Central Circle monthly meeting

Present: Platform Admin, Alex
- Check-in round
- Decision: Pilot the new Commons page with Central and Policy circles first.
- Term: Knowledge graph — a map of how our resources and topics connect.
- Output: Steward onboarding guide, version 2.
- Resource: AI and democratic governance reading https://weall.org/resources
- Next meeting in January.

2026-11-04 — Central Circle monthly meeting

- Decision: Circles meet at least once a month and share notes in the Commons.
- Reviewed onboarding feedback from new stewards.';
-- 3. Anything the sample accounts created, and the contents of the sample circles.
DELETE FROM events
WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local')
   OR circle_id IN (SELECT id FROM circles WHERE slug IN ('knowledge-building', 'policy', 'liberating-tools', 'grassroots'))
   OR pod_id IN (SELECT id FROM pods WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local'));
UPDATE events SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

-- Pods started by sample accounts (their members and meeting notes go with them).
DELETE FROM pods WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE pods SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE pods SET circle_id = NULL WHERE circle_id IN (SELECT id FROM circles WHERE slug IN ('knowledge-building', 'policy', 'liberating-tools', 'grassroots'));

-- Forums, threads, posts, chat links, comments, meeting notes, agenda topics, polls,
-- Purpose/Aim & Domain proposals and circle page sections written by sample accounts.
DELETE FROM forums WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM forum_threads WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM forum_posts WHERE author_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM chat_links WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM commons_comments WHERE user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM meeting_notes WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM meeting_notes_templates WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM agenda_items WHERE submitted_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM polls WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM circle_aims_domain WHERE proposed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM circle_elements WHERE updated_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE faq_suggestions SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

DELETE FROM commons_resources WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE commons_resources SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

DELETE FROM knowledge_items WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM circle_resources WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM circle_decisions WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

DELETE FROM circle_links WHERE nominated_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE circle_links SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

DELETE FROM steward_threads
WHERE id IN (
  SELECT thread_id FROM steward_thread_participants
  WHERE user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local')
);

DELETE FROM email_campaign_recipients WHERE user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM email_campaigns WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE email_messages SET admin_user_id = NULL WHERE admin_user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

DELETE FROM network_updates WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM activity_log WHERE actor_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
DELETE FROM page_views WHERE user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

UPDATE applications SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE faqs SET updated_by = NULL WHERE updated_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');
UPDATE site_settings SET updated_by = NULL WHERE updated_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@weallcanada.local' OR lower(email) LIKE '%@demo.weall.local');

-- 4. The sample circles (members, invitations, join requests, links and their
--    Commons resources go with them).
DELETE FROM circles WHERE slug IN ('knowledge-building', 'policy', 'liberating-tools', 'grassroots');

-- 5. The sample accounts (profiles, roles, sessions, memberships, connections,
--    RSVPs, messages and organization links go with them).
DELETE FROM users
WHERE lower(email) LIKE '%@weallcanada.local'
   OR lower(email) LIKE '%@demo.weall.local';
