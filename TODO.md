# To do

Requests to handle later. One item per line, added at the bottom, with who asked and the date:

`- [ ] Add a photo gallery to the About page (Sam, 2026-11-04)`

When an item is finished, check it off and add the date it was done:

`- [x] Add a photo gallery to the About page (Sam, 2026-11-04) — done 2026-11-10`

- [ ] Lock the staging URL with Cloudflare Access: Workers & Pages → weall-staging → Settings → Domains & Routes → workers.dev → enable Cloudflare Access, allow team emails (Al, 2026-11-04)
- [x] Switch on spam protection for the messages form: Cloudflare dashboard → Turnstile → Add widget (hostnames weall-staging.almithani.workers.dev and weall-prod.almithani.workers.dev), put the site key in wrangler.jsonc for staging and production, then `npx wrangler secret put TURNSTILE_SECRET_KEY --env staging` and `--env production` (Al, 2026-11-04) — done 2026-11-04
- [x] Allow Node 26 in the setup check: `scripts/doctor.mjs` currently requires an exact major match to 24 even though `package.json` engines says `>=24`; update the check to accept Node 26 (or any `>=24`) so agents can proceed (site operator, 2026-11-09) — done 2026-11-09
- [ ] Add a short “Steward product docs” section to README.md linking STEWARD_PRD.md, ARCHITECTURE.md, DESIGN.md, DEV_PLAN.md, EMAIL_SETUP.md (operator/tech steward; README is operator-owned) (Naryan, 2026-11-11)
- [ ] Provide readable Platform Architecture export (PNG/Miro link/text) and reconcile ARCHITECTURE.md roles/entities (Naryan, 2026-11-11)
- [x] Link Festival sample repo (`weall-can-festival` / reimaginefestival.ca) via GitHub URL or open local clone in Cursor; port map from PROJECT_REFERENCE.md (Naryan, 2026-11-11) — done 2026-11-11 (https://github.com/nynysaf/Festival + workspace folder)
- [x] Draft Festival → Stewards port map (features/patterns to reuse vs rebuild on Workers+D1; keep weall.org design, not Festival playful-geometric) (Naryan, 2026-11-11) — done 2026-11-11 (FESTIVAL_PORT_MAP.md)
- [ ] Set SESSION_SECRET for staging and production (`wrangler secret put SESSION_SECRET --env staging` / `--env production`) (tech steward, 2026-11-11)
- [ ] Add Google OAuth client IDs/secrets for steward login (tech steward, 2026-11-11)
- [x] Resend + Ethical Host DNS/forwarders for alliance email: send domain weallcanada.org (Receiving off), receive domain mail.weallcanada.org (Receiving on), contact@ + hello@ forward into Resend; documented in EMAIL_SETUP.md (Naryan, 2026-11-24) — done 2026-11-24
- [ ] Add Resend API key and EMAIL_FROM=`WeAll Canada <contact@weallcanada.org>` for live alliance email locally (`.dev.vars`) and staging/production (`wrangler secret put`) (tech steward / Naryan, 2026-11-24)
- [ ] Wire Resend inbound webhook into Alliance Email inbox; add Settings tab (usage/limits) and staggered campaign sends for free-tier daily cap (Naryan, 2026-11-24)
- [ ] Add Cloudflare R2 (or similar) file storage for Knowledge Commons binary uploads; wire a bucket binding in wrangler.jsonc and secrets as needed (Naryan, 2026-11-16)
- [ ] Production cutover: attach custom domain stewards.weallcanada.org to weall-prod Worker; DNS CNAME at EthicalHost/registrar; link from WordPress main site; confirm SESSION_SECRET and Turnstile hostnames for the new domain (Naryan, 2026-11-17)
- [ ] Gitignore private member import paths so PII never lands in the public repo: add `private/`, `*.csv`, `*.xlsx`, and `import-*.sql` to `.gitignore` (operator; `.gitignore` is operator-owned) (Naryan, 2026-11-18)
- [ ] Operator member import: export members + connections CSVs into gitignored `private/`, generate SQL (`users` active + null password, profiles, preferences, steward role, connections by email), back up production D1, then `npx wrangler d1 execute DB --env production --remote --file private/import-members.sql` (never commit the SQL) (Naryan, 2026-11-18)
- [ ] After production member import, send invite campaign via Alliance Email pointing to `/stewards/activate` with the email already on file (Naryan, 2026-11-18)
- [ ] Mailing-list-only accounts (third type, not steward/partner): no profile/login/directory/network; frontpage signup button + own flow; appear as an emailable Alliance Email audience; subscription settings page so people can update preferences (Naryan, 2026-11-27)
- [ ] After mailing-list-only accounts exist, import sumApp “Mailing list only” Segment emails into that audience (keep off the members map) (Naryan, 2026-11-27)
- [x] `scripts/test.mjs`: after wiping `.wrangler/test-state`, create `.wrangler/test-state/v3/cache` before migrations — Wrangler 4.157 on Windows/OneDrive fails with CreateDirectory path-not-found mid-migration (Naryan, 2026-11-25) — done 2026-12-16
- [ ] Revisit official circle-link nomination UI under the Circles map (self-nominate + lead/admin review); map still draws solid lines for active links (Naryan, 2026-11-25)
- [ ] Steward↔partner connections need a different question set than steward↔steward “how often / why” (not the same integrate cadence) — design TBD (Naryan, 2026-11-25)
- [ ] Dashboard editable/rearrangeable bento panels and Assigned items slot from STEWARD_PRD (deferred; feed + events rail shipped first) (Naryan, 2026-11-27)
- [ ] Optional in-feed RSVP modal on dashboard events rail (currently links to /stewards/events) (Naryan, 2026-11-27)
- [ ] Commons “From meeting notes”: currently picks up lines starting with Decision:/Term:/Contact:/Output:/Resource:. For smarter reading of free-form notes, add an AI binding (e.g. Workers AI) in wrangler.jsonc so the scan can summarise notes into suggestions (operator; Rebecca, 2026-12-14)
- [x] Decide whether the older per-circle “Resources” list on circle pages and the alliance-wide Knowledge Commons items should move into the new Commons tabs, then consolidate (Rebecca + operator, 2026-12-14) — done 2026-12-15 (both now live in the Commons; circle pages show the same view)
- [ ] Commons file uploads are stored in the D1 database for now (split into <1 MB pieces, 10 MB per file). Once the R2 bucket from the item above exists, move uploads there and raise the size limit; the old knowledge_items and circle_resources tables are no longer used and can be retired (operator; Rebecca, 2026-12-15)
- [ ] Link the Commons feature guide (src/docs/COMMONS.md) from README.md, or move it next to DESIGN.md at the top level (operator; README is operator-owned) (Rebecca, 2026-12-15)
- [x] Combine the unshipped Commons rebuild with the latest staging. Shipping stopped on a conflict. Files changed on both sides: src/lib/db.ts, src/pages/stewards/circles/[slug].astro, tests/stewards-platform.spec.ts, TESTS.md. Both versions add migration 0022 (Commons: 0022_commons_resources.sql + 0023_commons_files_and_merge.sql; staging: 0022_circles_invites_history_cleanup.sql), so the Commons migrations need renumbering after staging's. Circle page: keep the new staging layout and swap its Resources section for <CircleResources toolbar>. Feature guide: src/docs/COMMONS.md. Work is on Rebecca's computer and in the commons-changes package she sent (Rebecca, 2026-12-15) — done 2026-12-15 (re-applied on latest staging; Commons migrations are now 0023 and 0024; How to join pop-up keeps the circle text and links to the guide, no join requests)
- [ ] Reduce ship conflicts between collaborators: they mostly come from shared files, not pages (in the last 40 staging changes: TESTS.md 20×, tests/stewards-platform.spec.ts 19×, src/lib/db.ts 18×). Ideas: (1) mark TESTS.md and TODO.md as `merge=union` in .gitattributes so bottom-of-file additions combine automatically; (2) split src/lib/db.ts and the main test file by area, and update the "All SQL goes in src/lib/db.ts" rule in AGENTS.md to match; (3) consider letting the agent combine conflicting edits, with the client checking the preview before it ships, instead of stopping (operator; Rebecca, 2026-12-15)
- [ ] Add a well-known rich text editor library (for example Tiptap) to package.json so the simple home-made editor used for Aims & Domain, meeting notes, agenda and email can be swapped for it (operator; Rebecca, 2026-12-18)
