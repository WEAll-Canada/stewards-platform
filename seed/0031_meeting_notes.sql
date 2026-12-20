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
