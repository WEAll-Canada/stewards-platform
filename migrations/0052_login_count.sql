-- Count each steward's sign-ins, so the dashboard's Getting started checklist can hide itself
-- after the 4th sign-in (client request, 2026-12-21). Additive only.
ALTER TABLE users ADD COLUMN login_count INTEGER NOT NULL DEFAULT 0;
