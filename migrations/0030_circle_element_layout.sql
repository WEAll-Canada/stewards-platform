-- Circle page layout (Roadmap Phase 4, decision Q4.7): circles choose the order of the sections
-- on their page, and add-ons can sit beside the section above.
--
-- position: place on the page (lower first); NULL = the default order (src/lib/circle-elements.ts).
-- beside_previous: 1 = shown beside the section above instead of below it.
-- Standard clusters ("aims_domain", "meetings", "agenda_decisions", "resources") get a row here
-- once a circle saves an order; they are never removed.
ALTER TABLE circle_elements ADD COLUMN position INTEGER;
ALTER TABLE circle_elements ADD COLUMN beside_previous INTEGER NOT NULL DEFAULT 0;
