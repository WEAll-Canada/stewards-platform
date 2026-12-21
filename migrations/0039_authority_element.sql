-- 2026-12-19 (Rebecca): the optional add-ons "Purpose / Driver" and "Constraints" are merged into
-- one add-on, "Authority" ("What can this circle decide on its own, and where are the limits?").
-- Authority keeps the old 'purpose' key, so circles keep their Purpose text. Any Constraints text
-- is added below it, under a "Limits" line, and the Constraints row is marked removed (kept, not
-- deleted). Labels and helper text live in src/lib/circle-elements.ts.

-- Circles with Constraints in use but no Purpose row get an (empty) Authority row in the same spot.
INSERT OR IGNORE INTO circle_elements (circle_id, element_key, body_html, position, beside_previous, updated_by, updated_at)
SELECT circle_id, 'purpose', '', position, beside_previous, updated_by, updated_at
FROM circle_elements
WHERE element_key = 'constraints' AND removed_at IS NULL;

-- Add the Constraints text below the Purpose text, and make sure Authority is shown.
UPDATE circle_elements AS p
SET body_html = CASE
      WHEN TRIM(p.body_html) = '' THEN c.body_html
      ELSE p.body_html || '<p><strong>Limits</strong></p>' || c.body_html
    END,
    removed_at = NULL,
    updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
FROM circle_elements AS c
WHERE p.element_key = 'purpose'
  AND c.element_key = 'constraints'
  AND c.circle_id = p.circle_id
  AND c.removed_at IS NULL
  AND TRIM(c.body_html) <> '';

-- Circles that had Constraints added but empty still get Authority shown.
UPDATE circle_elements
SET removed_at = NULL
WHERE element_key = 'purpose'
  AND circle_id IN (SELECT circle_id FROM circle_elements WHERE element_key = 'constraints' AND removed_at IS NULL);

-- Constraints is no longer offered; its rows stay in the table, marked removed.
UPDATE circle_elements
SET removed_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE element_key = 'constraints' AND removed_at IS NULL;
