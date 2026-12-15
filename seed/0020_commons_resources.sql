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
