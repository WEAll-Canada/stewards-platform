# Stewards Platform roadmap: the plan for the open items

Written 2026-12-18 from Rebecca's open-items list and her notes on it. This file is the source of truth for the work. Any new chat can pick it up from here.

**To start or continue, the client says:** "Run the roadmap" (or "continue the roadmap", "next phase").

---

## Part A: How to run this plan (instructions for the agent)

Follow these every time this plan is run, in a new chat or the same one.

1. **Every session, before anything else:**
   - **Get the latest code first.** Run `npm run sync` so you're working from everyone's latest changes. Other collaborators may have changed the site since the last run.
     - `sync` refuses to run while there are **changes that haven't been sent to staging** yet (for example, work from a previous session that was never shipped). If that happens, tell the client what those changes are in plain words, then ask with AskUserQuestion:
       - **Send them to staging first (Recommended)**: run `npm run ship -- "<summary>"`, which combines them with the latest, then continue.
       - **Keep working without the latest:** note in the reply that collaborators' newer changes aren't included yet.
       - Never undo unsent work to make `sync` run unless the client explicitly confirms (`npm run undo -- --check` first, per AGENTS.md).
     - If it reports a conflict or error you can't explain, tell the client in one or two sentences and stop (AGENTS.md).
     - If the latest changes touch something this plan covers (for example a phase item someone else already did), tell the client and update the tracker before continuing.
   - Then follow AGENTS.md: `npm run doctor`, then `npm run start`. (`start` also fetches updates. Running `sync` first is deliberate, so the plan file and Part D are current before you read them.)
   - **Re-read this file after syncing.** A collaborator may have ticked items or added decisions.
2. **Find where we are:** read the **Progress tracker** (Part B) and the **Decisions log** (Part D). Pick the first phase that isn't ✅. Inside it, pick the first unchecked `- [ ]` item. Tell the client in one plain sentence which phase and item you're starting.
3. **Checkpoints (❓):** before building anything in a phase, go through that phase's ❓ questions.
   - Skip any question that already has an answer in Part D.
   - Ask the rest with the **AskUserQuestion** tool: at most 4 questions per call, plain words, your recommended option first and marked "(Recommended)". The client can always type their own answer.
   - **Write each answer into Part D straight away** (date, question id, answer), before building. That way the answer survives if the chat ends.
   - If a new decision comes up mid-build that the plan and Part D don't settle, stop and ask the same way. Don't guess. Add it to Part D as a new question id (for example `Q5.9`).
4. **Build** the phase's items in order. Tick each `- [ ]` in this file as it's done.
5. **Before showing the work:** run `npm run test`. Every bug fix gets a test plus a TESTS.md line (AGENTS.md rules). New features get at least one test for the main path and one for the permission rules.
6. **Show it, every time you finish a piece of work:**
   - Open the local preview **in the app's built-in browser pane, beside the chat** (`preview_start` / `navigate` with the local link `npm run start` printed). Don't just print a link, and don't use an outside browser.
   - **Sign in automatically as the seeded admin account** (the admin from `seed/`; never read out or print its password). Do this before showing any page, without asking the client.
   - Then open each changed page there. If the change looks different to other kinds of users (circle lead, plain member, logged-out visitor), check those views too, then **return to the admin view** before handing back.
   - Describe what changed in plain words.
7. **End-of-phase check (always ask):** use AskUserQuestion: "Phase N is ready in the preview. What next?" with the options **Send to staging** (runs `npm run ship -- "<plain summary>"`), **Make changes first**, and **Keep going without sending yet**. Never ship without this yes. After shipping, give the staging link and remind them to tell their operator when it's ready to go live.
8. **Operator-only work:** anything that needs `package.json`, `wrangler.jsonc`, secrets, `.github/`, `scripts/`, `astro.config.mjs` or AGENTS.md goes as one line at the bottom of TODO.md. Tell the client their operator will handle it. Mark the item here as `⏸ waiting on operator` and carry on with whatever doesn't depend on it.
9. **Update the Progress tracker** at the end of every phase, and whenever stopping mid-phase (note the item reached).
10. **Keep it small:** if a phase is large, ship it in slices (for example "3a, 3b"), with the step 7 check after each slice. Shipping often reduces conflicts in `src/lib/db.ts`, `tests/stewards-platform.spec.ts` and TESTS.md, the files that conflict most.

### Standing rules that apply to every phase

- All SQL lives in `src/lib/db.ts`. Pages and API routes call functions from there.
- Database changes: **new** migration files only (`npx wrangler d1 migrations create DB <name>`). Never edit old migrations. Never drop or rename tables or columns: add new ones instead. Index every column used in `WHERE`/`JOIN` in the same migration. Update `seed/` so the preview has sample data.
  - SQLite can't change an existing `CHECK` constraint (for example `circle_members.role IN ('member','lead')`). Where a new value is needed, add a new column or table rather than rebuilding the old one.
- Public forms (anything a logged-out visitor submits) need `checkSubmission` plus Turnstile (see `src/pages/api/messages.ts`).
- **Rich text** (meeting notes, Aims & Domain, agenda, emails) must be cleaned before saving and showing (allow-list of tags, no scripts or `on…` attributes, safe links only). There's no editor library installed, and adding one needs the operator (see ❓Q0.1).
- Use the existing pieces: `StewardAvatar` (photos), `popup.css` + `<dialog class="popup">` (pop-ups), the `tabs` styles (sub-tabs), `CommonsCard`/`CircleResources` (resources), `activity_log` (record who changed what).
- Permissions are checked on the server (API route), not only by hiding buttons.

---

## Part B: Progress tracker

| Phase | Name | Status |
| --- | --- | --- |
| 0 | Cross-cutting decisions | ✅ done 2026-12-18 (no code; staging n/a) |
| 1 | Quick fixes, welcome page, email default | ✅ done 2026-12-18, staging yes |
| 2 | Circle roles, Central Circle, admin Circles tabs | ✅ done 2026-12-18, staging yes (2a and 2b) |
| 3 | Circles list cards and circle page redesign | ✅ done 2026-12-18: 3a staging yes (3.1–3.3, 3.6–3.8, one Leader per circle); 3b (3.4 Aims & Domain, 3.5 layout) staging yes |
| 4 | New-circle process and sociocratic elements menu | ✅ done 2026-12-18: 4a (4.1 side menu, 4.2 element list, Q4.7 order / side by side / clusters) staging yes; 4b (4.3–4.6, meeting notes templates Q4.8–Q4.10) staging yes |
| 5 | Events overhaul: types, approvals, pods, calendar | ✅ done 2026-12-18: 5a (5.1–5.3, 5.5 repeats, 5.6, 5.8 except pods, 5.9) staging yes; 5b (5.4 pods, 5.8 pod filter) staging yes; 5c (5.7 subscribe, 5.10 reminders, editing with "this one or all", pause and cancel, Q5.9–Q5.12) staging yes |
| 6 | Commons structure: folders, privacy levels, standard documents | ✅ done 2026-12-18: 6a (6.1–6.5, 6.8, Q6.1–Q6.6) staging yes; 6b (6.6 comments with @mentions, 6.7 Discussion placeholder, Q6.7–Q6.10) staging yes |
| 7 | Meeting notes generated from events | ✅ built 2026-12-20 (7.1–7.7, Q7.1–Q7.4; 7.6 is a "Coming soon" slot until Phase 8.3), staging yes |
| 8 | Agenda, decision log and polls | ✅ done 2026-12-20: 8a (8.1–8.4 Agenda, Decision log, Insert decision, revisit reminders; Q8.1, Q8.2, Q8.5) built 2026-12-20, staging yes; 8b (8.5 polls, 8.6 cross-circle topics; Q8.3, Q8.4, Q8.6–Q8.8) staging yes |
| 9 | Forums and messaging upgrades | ✅ done 2026-12-20: 9a (9.1 forums, 9.2 resources ↔ forums, 9.6 outside chat links; Q9.1–Q9.5) staging yes; 9b (9.3 new message, 9.5 notifications; Q9.3) staging yes; 9c (9.4 photos beside names everywhere) staging yes |
| 10 | Dashboard bento panels | ✅ done 2026-12-20 (10.1–10.3, Q10.1–Q10.3; follow-up: circle names beside icons, narrow panels side by side below laptop width), staging yes |
| 11 | Alliance email, next stage (operator-dependent) | ☐ not started |
| 12 | AI features: cross-circle topics, knowledge graph, search, email highlights (operator-dependent) | ☐ not started |
| 13 | Admin monitoring, security, ToR, undo | ☐ not started |
| 14 | Onboarding, FAQ editing, ways to meet, fundraising | ✅ built 2026-12-20 (14.1–14.3, Q14.1, Q14.3–Q14.5; 14.4 fundraising stays parked; timeline view Q14.6), staging yes |

Status values: ☐ not started · 🔄 in progress (note the item) · ⏸ waiting on operator · ✅ done (date, staging yes/no).

**Order and why:** Phase 1 is small and independent. Phase 2 changes how circle roles are stored, which Phases 3, 4, 7 and 8 depend on. Phase 5 (event types and visibility) comes before Phase 7 (notes are generated from events). Phase 6 (folders and standard documents) comes before 7 and 8 (notes go in the Meeting notes folder, and Agenda/Decision log are standard documents). Phase 9 can run any time after 6. Phases 11 and 12 depend on the operator.

---

## Part C: The phases

### Phase 0: Cross-cutting decisions (ask once, before Phase 1)

- ❓**Q0.1 Rich text editor.** Several features need one (Aims & Domain, meeting notes, agenda, email body). Options:
  - (a) **Recommended:** ask the operator to add a small, well-known editor library (for example Tiptap) through TODO.md. Meanwhile build a simple editor without libraries (bold, italic, headings, lists, links), then swap later.
  - (b) A simple editor only, with no library ever.
  - (c) Wait for the operator before any rich text work.
- ❓**Q0.2 Named roles.** Rebecca's notes refer to "named roles" (Leader, Delegate, Facilitator, Secretary) as opposed to plain members. Confirm that "admin/named roles" means: site admins **plus** anyone with a named role in that circle. Do all four named roles get the same powers, or does only the Leader edit the circle page?
- ❓**Q0.3 Scribe.** Is the "scribe" the circle's **Secretary**, or chosen per meeting?

---

### Phase 1: Quick fixes, welcome page, email default

Small, independent changes. Can ship as one.

- [x] **1.1 Sociocracy link wording:** "How sociocracy works at WEAll" → "How sociocracy works at WEAll Canada" (`src/pages/stewards/circles.astro`, `src/components/CirclesSubnav.astro`, and the page title in `circles/sociocracy.astro`).
- [x] **1.2 Label rename:** "Short description" → "One line purpose statement" in Add a circle (`circles.astro`) and Edit (`circles/[slug]/edit.astro`). Update placeholders to match. (The new-circle process in Phase 4 replaces this field with Aims and Domain. This is the interim label.)
- [x] **1.3 Admins land on the Dashboard** after logging in: `src/pages/api/login.ts` (line ~29), `src/pages/api/auth/google/callback.ts` (~86), `src/pages/stewards/login.astro` (~9). Test: an admin logging in ends on `/stewards/dashboard`.
- [x] **1.4 No duplicate circle names:** `src/pages/api/circles/create.ts` and `api/circles/update.ts` reject a name matching an existing circle (ignoring case and extra spaces) with a plain error shown in the form. Check in `db.ts`. Add a test.
- [x] **1.5 "Add a circle" is for admins only.** Regular stewards see a note in its place: "Want to start a new circle? Contact Central Circle." with a link to the Central Circle page. Admins keep the Add a circle button. Enforce on the server in `create.ts` (admin only). ❓Q1.1
- [x] **1.6 Next open meeting on each circle card** (main Circles page): right below the "How to join" button, add a labelled line like "Next open meeting: Tue Jan 6, 7pm · Title". Show only that circle's **next upcoming** event that is **open to non-members** (today: `visibility` is `stewards` or `public` and `circle_id` is that circle; after Phase 5, also only internal/loose types if Rebecca says so). Show nothing if there isn't one. Add a `db.ts` function that fetches the next open event for all circles in one query.
- [x] **1.7 Email audience default:** new campaigns start with **everyone eligible for newsletters**: every active steward with `preferences.email_updates = 1`. Filters (circle membership, role, interest) are optional additions, not a required choice. In `email/campaigns.astro`, change the audience control from a single "segment kind" dropdown to "Everyone eligible" plus "Add filter" (circle / role / interest, combinable). Update `src/lib/email-segments.ts` and `listSegmentRecipients` in `db.ts`, and keep old saved segments working. ❓Q1.2
- [x] **1.8 Welcome on the front door; separate login page:**
  - The site root and `/stewards` (for logged-out visitors) show a **welcome message and description** of the steward site, with **Apply to join**, **Activate your account** and **Login** buttons below it.
  - Then the apply form (today's `apply.astro` content). Either the same page lower down or the Apply button opens it: ❓Q1.3.
  - `/stewards/login` stays a plain login page with **no** welcome text.
  - Draft the welcome text yourself from PRD.md/STEWARD_PRD.md and **ask the client to approve or edit it** (❓Q1.4) before shipping.
- [x] **1.9 Email inbox person links:** in `email/index.astro` and `email/[id].astro`, when a thread's sender is a known steward, their name/photo links to their profile (the directory profile view or the pop-up from Phase 3; reuse whichever exists).
- [x] **1.10 Directory: "My connections only" filter and sorting** (`directory.astro`, `listDirectoryStewards` in `db.ts`). Sort options: name A–Z, newest, region. ❓Q1.5

❓ Checkpoints for Phase 1
- **Q1.1** Where should the "Contact Central Circle" note link: the Central Circle page, a message to Central Circle's leader(s), or the hello@ email?
- **Q1.2** Should the email audience filters combine as "AND" (for example circle X **and** role Y) or "OR"?
- **Q1.3** On the welcome page: does "Apply to join" go to a separate apply form page, or open the form lower on the same page?
- **Q1.4** Approve or edit the drafted welcome message (show the draft text in the question).
- **Q1.5** Which directory sort options matter most?

---

### Phase 2: Circle roles, Central Circle, admin Circles tabs

Data-model work first; later phases build on it.

- [x] **2.1 Named roles with terms.** Roles: **Leader, Delegate, Facilitator, Secretary, Member**. Every role except Member has a **term end date** (date field, may be empty).
  - Storage: a **new** table `circle_role_assignments (circle_id, user_id, role, term_ends_on, assigned_by, created_at)`, indexed on `circle_id`, `user_id` and `role`. Keep `circle_members` as the membership list.
  - Keep `circle_members.role = 'lead'` in sync for anyone who is Leader (or per Q0.2), so existing permission checks keep working. Then move checks over to a single `circlePowers(user, circle)` helper.
  - Migration: copy existing leads to Leader.
  - ❓Q2.1, Q2.2
- [x] **2.2 Who assigns roles:** per ❓Q2.3. Record every change in `activity_log`.
- [x] **2.3 Term end behaviour:** per ❓Q2.4 (display only, reminder, or auto-expire).
- [x] **2.4 Parent circles and sub-circles:** add `circles.parent_circle_id` (new column, indexed). Show "Part of: X" and "Sub-circles: …" on circle pages, and let admins set it. ❓Q2.5. (This also drives who approves Aims & Domain in Phase 3.)
- [x] **2.5 Central Circle = all Leaders and Delegates, automatically.** Anyone holding Leader or Delegate in any circle is listed as a Central Circle member, for consent-based decisions.
  - Compute this on read (a `db.ts` query that unions Central Circle's own members with all Leaders and Delegates), not by copying rows, so it never drifts.
  - Mark these members "via <circle> · Delegate".
  - Built note (2a): the old `circle_members.role = 'lead'` flag now means "holds any named role here" (Q0.2), so existing permission checks keep working. New circles: the first steward picked becomes Leader, others join as Members. Central Circle read-only access for every steward (Q2.6) is left for Phase 6.2 (privacy levels).
  - Find Central Circle by slug `central`.
  - ❓Q2.6
- [x] **2.6 Admin "Circles" area with one tab per circle:** new `src/pages/stewards/admin/circles.astro` (and add it to `AdminSubnav` and the header Admin menu). A sub-tab for each circle (reuse the `tabs` pattern). In each tab:
  - add a steward (autocomplete, reuse `StewardLeadPicker`)
  - remove a person
  - change their role and term end date
  - set the circle **active / inactive (dormant)**
  - (later) set the parent circle
  - Quick and keyboard-friendly. Server routes are admin-only.
- [x] **2.7 People page: admin role only.** Built note (2b): the Admin checkbox only adds/removes Admin, so older "Steward"/"Circle lead" data stays; the email inbox and the email "Circle leads" audience now follow "holds a named role in any circle". In `admin/people.astro`, the roles checkboxes reduce to just **Admin**. Remove the "Steward" and "Circle lead" checkboxes: circle leadership is now set in the Circles area. Keep the old `user_roles` data so nothing breaks. Make sure email access for circle leads (header `canEmail`) now uses "holds Leader in any circle" (or named role per Q0.2).
- [x] **2.8 Admin role sections (Nov 13 note):** Parked per Q2.7 (single Admin role for now). ❓Q2.7. If Rebecca wants distinct admin types (for example Email admin, People admin), design them now while touching roles. Otherwise park it.

❓ Checkpoints for Phase 2
- **Q2.1** Can one person hold more than one named role in the same circle (for example Delegate **and** Secretary)?
- **Q2.2** Can a circle have more than one Leader / Delegate?
- **Q2.3** Who can assign roles in a circle: admins only, or the circle's Leader too?
- **Q2.4** When a term end date passes: just show it as "term ended", remind the circle and admins, or remove the role automatically?
- **Q2.5** Can a circle have only one parent? Is Central Circle the default parent of top-level circles?
- **Q2.6** Should automatic Central Circle members (Leaders/Delegates) get the same rights there as regular members (see resources, post, vote), or only take part in decisions?
- **Q2.7** Do you want separate kinds of admin (for example People admin, Email admin, Events moderator), or a single Admin role for now?

---

### Phase 3: Circles list cards and circle page redesign

**On the main Circles page (each circle card):**
- [x] **3.1 Member photo row:** each card shows members as a row of profile photos (`StewardAvatar`, overlap style; "+N" past about 8).
  - **Hover** shows name and role.
  - **Click** opens a **profile pop-up** (photo, name, role(s), region, interests, about) with a **Message** button.
  - Clicking **Message** replaces the profile pop-up with a **message pop-up** (compose box; sends via `/api/messages/steward`, then offers "Open conversation").
  - Build the profile pop-up and message pop-up as **reusable components** (`ProfilePopup.astro`, `MessagePopup.astro`). They'll be reused across the site (Phase 9, item 9.4).

**On a specific circle's page (`circles/[slug].astro`):**
- [x] **3.2 Member list with photos inline:** each member shows photo + name + role(s) (+ term end for named roles) as a list, **not** hover text. Clicking a name opens the same profile pop-up.
- [x] **3.3 Table of contents under the member list:** a short "On this page" list of jump links to each section that's on (Aims & Domain, Events, Meeting notes, Agenda, Decision log, Resources, Forum…), with anchors on each section. It's built from the circle's enabled elements (ties into Phase 4's elements menu).
- [x] **3.4 Aims & Domain section:** a rich text field any **circle member** can edit, with helper text:
  - "**Aims:** What do we want to accomplish?"
  - "**Domain:** What do we have responsibility for?"
  - Changes need **approval by the parent circle** (Phase 2.4). Until approved, show the last approved version, with a "Proposed change pending approval" note visible to members.
  - ❓Q3.1, Q3.2
  - Built note (3b): two boxes (Q3.5) using the new simple editor `src/components/RichTextEditor.astro` and cleaner `src/lib/rich-text.ts` (reuse both for meeting notes, agenda and email). Every version is a row in `circle_aims_domain` (migration 0028): approved / pending / declined / superseded; a new proposal replaces the waiting one. Approvers' own edits go live (Q3.6). Waiting changes show on the circle page, the approver's Dashboard and Admin overview (Q3.7). Route: `/api/circles/aims-domain`.
- [x] **3.5 Layout:** welcome statement at the top, then Aims & Domain, then the rest.
- [x] **3.6 Non-member view (Nov 20):** non-members see **no** add/edit/invite/log controls anywhere on the page (check every section, including `CircleResources`). Server routes already refuse; also hide the buttons.
- [x] **3.7 Three views: Public / Steward / Circle member.** Each section shows according to who's looking. ❓Q3.3 (does "public" mean visible without logging in?) Built note (3a): per Q3.3 there is no logged-out view yet; any steward sees members, events, the welcome and (after 3b) Aims & Domain; members and admins also see resources, the ToR link, invite and log controls.
- [x] **3.8 Link to ToR:** a visible link to the circle's Terms of Reference (the built-in "ToR & Decision Log" Commons resource, or its replacement after Phase 6).

❓ Checkpoints for Phase 3
- **Q3.1** Who in the parent circle approves Aims & Domain changes: its Leader, any named role, or admins?
- **Q3.2** Central Circle has no parent. Who approves its Aims & Domain: admins, or its own Leader?
- **Q3.3** Should circle pages have a public version anyone can see **without logging in**? If yes, which sections show publicly (for example name, purpose, Aims & Domain, public events)?
- **Q3.4** How many photos show on a card before collapsing to "+N"?

---

### Phase 4: New-circle process and sociocratic elements menu

Rework `circles/[slug]/setup.astro` (and the edit page) around a **side menu of sociocratic elements**.

- [x] **4.1 Side menu that is both navigation and picker:**
  - Elements already added are links that jump to that part of the form/page.
  - Elements not yet added appear in an "Add an element" list. Clicking one adds it.
  - **Aims** and **Domain** are **locked in**: always present, required, can't be removed.
  - Other elements can be added or removed. This replaces today's `enabled_modules` checkboxes (keep reading that column so existing circles are unaffected).
- [x] **4.2 Element list:** proposed list below. ❓Q4.1 to confirm or edit. Built note (4a): replaced by the Q4.1/Q4.5 answers: standard elements are on every circle (Aims, Domain, Members & roles, Meeting schedule & events, Meeting notes, Agenda, Decision log, Resources, How to join, ToR, Parent circle; `enabled_modules` is no longer used to hide them); 15 optional add-ons live in `src/lib/circle-elements.ts` and the `circle_elements` table (migration 0029), edited on the Edit page's side menu through `/api/circles/elements`. Layout (Q4.7, migration 0030): the menu is one list in page order with ↑/↓ and a “Beside” box for add-ons; standard clusters are `aims_domain` (with the ToR link below), `meetings`, `agenda_decisions` and `resources` (`STANDARD_UNITS`); Parent circle, Members & roles and How to join stay in fixed places (`FIXED_ELEMENTS`). The circle page lays sections on a 6-column grid so side-by-side add-ons share a row. Follow-up (Rebecca, 2026-12-18): the menu reorders by drag and drop (⠿ handle; drop on the right half of an add-on to pair them; pairs move together); a small “Keyboard” toggle at the top right switches to the arrow buttons and “Beside” boxes for keyboard and screen-reader users (remembered per browser). Staging yes 2026-12-18.
  - Aims 🔒
  - Domain 🔒
  - Welcome statement
  - Members & roles
  - Meeting schedule / events
  - Meeting notes (+ template)
  - Agenda
  - Decision log
  - Resources
  - Forum
  - Polls
  - How to join
  - ToR link
  - Parent circle
- [x] **4.3 Setup flow order:** welcome statement → Aims & Domain (required, rich text, per the Phase 3.4 helper text) → members and roles (Leader, Delegate, Facilitator, Secretary, Member, with a term date for all but Member, using Phase 2 storage) → other chosen elements.
- [x] **4.4 Meeting notes template** element: a rich text template that auto-fills new meeting notes for this circle (feeds Phase 7).
- [x] **4.5 Minimum to start a circle:** ❓Q4.2. Enforce that minimum before "Finish setup" is enabled.
- [x] **4.6 Add a circle (admin):** after Phase 1.5 only admins create circles. The create pop-up asks name + parent circle + initial Leader(s), then the Leader finishes setup as today.
  - Built note (4b): `setup.astro` is now five steps that each save on their own (welcome → Aims and Domain → members and roles via `CircleRolesManager` → add-ons + meeting notes template → name, purpose line, How to join, colour), with a "Needed to finish setup" checklist. Finishing goes through `/api/circles/setup` (`finishCircleSetup` / `circleSetupMissing` in `db.ts`); the old `/api/circles/update` no longer marks setup done while something is missing. Aims & Domain count once written (approved or waiting); a circle whose first ones wait shows "Waiting for approval" on its page and card (`listCirclesWaitingForApproval`). Templates (Q4.8–Q4.10): the `meeting_notes_templates` table (migration 0032; the single column from 0031 is no longer used and its text moved into the internal template). Internal, External and Loose templates always exist (standard text in `src/lib/meeting-notes.ts` until changed) plus custom ones; they live on `/stewards/commons/templates/<circle>` (a built-in card in `CircleResources`, so in the Commons tab and the circle page's Resources), are listed in the circle page's Meeting notes section, and can be saved from the circle's Meeting Notes page in the Commons ("Save these notes as a template"). Route: `/api/circles/meeting-templates`. Still for Phase 7: "Save as template" in the real notes editor, and notes made from the matching template when a scheduled meeting starts. The pop-up keeps an optional purpose line and the colour (cards still show both).

❓ Checkpoints for Phase 4
- **Q4.1** Confirm or edit the list of sociocratic elements (show the list).
- **Q4.2** What is absolutely necessary to start a circle? Suggestion: name, Aims, Domain, at least one Leader, parent circle.
- **Q4.3** Should the parent circle approve a **new** circle's Aims & Domain before it becomes active?

---

### Phase 5: Events overhaul: types, approvals, pods, calendar

- [x] **5.1 Event types:** **Internal meeting**, **External meeting**, **Loose meeting**. The type decides which meeting notes template is generated (Phase 7). New column `events.event_type`. ❓Q5.1 (should presentations / tea chats / external events be sub-labels?)
- [x] **5.2 Audience set at creation:** "Circle members only" or "All stewards" (plus Public where allowed). The meeting notes inherit this automatically (Phase 7). This is today's `visibility` field. Make it required and clear in the form.
- [x] **5.3 Any steward can add events; moderators approve.** New `events.status` (`pending`/`approved`/`declined`, new column, indexed). Pending events are visible only to the creator and moderators. Moderators get an approval queue (on the Approvals page and/or the events page). Admin-created events are approved automatically. ❓Q5.2 (who moderates?)
- [x] **5.4 Pods:** a temporary pop-up group around an interest area, for organizing loose meetings.
  - **Anyone** can start a pod. **Only admins** approve it.
  - The events page gets a **Pods** tab: list of approved pods, each with its loose meetings, and "Start a pod".
  - New tables `pods` and `pod_members` (indexed).
  - ❓Q5.3, Q5.4, Q5.7, Q5.8 *(Built 2026-12-18 in 5b: Pods tab with Start a pod, Join / Leave, admin Approve / Decline and Turn into a circle; pod meetings approved by the starter or an admin.)*
- [x] **5.5 Repeating events:** weekly / every 2 weeks / monthly, with an end date. Editing asks "this one or all". ❓Q5.5 *(Built 2026-12-18 in 5a at Rebecca's request. Events can't be edited yet at all, so "this one or all" comes when event editing is added.) Editing with "this one or all", plus Pause and Cancel (Q5.9–Q5.11), built 2026-12-18 in 5c.*
- [x] **5.6 Add to Google Calendar** button on each event (a pre-filled Google link; the per-event .ics download for Apple/Outlook).
- [x] **5.7 Subscribe to the calendar:** a private per-person feed URL (`webcal://`) built from the existing `.ics` code (`src/lib/ics.ts`, `/api/events/calendar`), using a secret token per steward. It respects visibility. *(Built 2026-12-18 in 5c: "Subscribe to my calendar" on the Events page, with Copy, Apple/Outlook and Google buttons and "make a new link".)*
- [x] **5.8 Filters** on the events page: by circle, type, pod, and "my RSVPs". *(5a: circle, type and my RSVPs; 5b: pod.)*
- [x] **5.9 RSVP from the dashboard** events panel without leaving the page (existing TODO item; tick it off there too).
- [x] **5.10 Reminders / invites / follow-ups:** on-site notifications now. Emailed reminders once the email service is live (Phase 11). ❓Q5.6 *(Built 2026-12-18 in 5c: bell in the top menu and a Reminders panel on the Dashboard; 1 day and 1 hour before for "going", a follow-up after, and notices when an event changes, pauses or is cancelled. Emailed reminders wait for Phase 11.)*

❓ Checkpoints for Phase 5
- **Q5.1** Do you want sub-labels within the three types (Presentation, Tea chat, External event…), or just the three types?
- **Q5.2** Who approves events stewards submit: admins only, or also the Leader of the circle the event belongs to?
- **Q5.3** Do pods have members who "join", and an end date after which they close automatically?
- **Q5.4** Can a pod later turn into a full circle?
- **Q5.5** Which repeat patterns are needed?
- **Q5.6** Reminder timing: for example 1 day before and 1 hour before? Also, should follow-ups (link to notes) go out after a meeting?

---

### Phase 6: Commons structure: folders, privacy levels, standard documents

- [x] **6.1 Folders and documents, labelled by icon** (Google Drive as inspiration). Items in a circle's Commons are either a **folder** (holding several documents) or a **single document/file/link**, each with a clear icon. Folder view shows its contents with a breadcrumb. New column `commons_resources.parent_id` + `kind` value for folders (new column, not changing the old CHECK: use a separate `is_folder` or `item_type` column). ❓Q6.1, Q6.2
- [x] **6.2 Privacy level on every resource**, chosen when adding:
  - **Circle members only** (today's behaviour)
  - **All stewards:** shows in the circle's own tab (members) **and** in **Central Circle's tab**, with a tag naming the owning circle
  - **Public:** for outputs. Later connects to the public website (separate site; leave a hook and a TODO line)
  - Every resource still belongs to a circle. Add a new column `visibility` (indexed). Existing resources default to Circle members only.
  - ❓Q6.3
- [x] **6.3 Standard documents in every circle**, which can't be removed:
  - **Meeting notes** folder (where Phase 7 stores notes)
  - **Agenda** document (Phase 8)
  - **Decision log** document (Phase 8)
  - Today's core resources are "ToR & Decision Log", "Glossary & Contacts", "Meeting Notes" and "Outputs Archive" (`src/lib/commons.ts`). Plan: turn Meeting Notes into a folder, split the Decision log out from ToR, and add Agenda. ❓Q6.4
- [x] **6.4 Pinning and sorting** in each tab (pin to top; sort by newest, name, type).
- [x] **6.5 More resource types** (as tags or types): meeting notes, Google Docs links, other links, PDFs, external contacts, books, podcasts. ❓Q6.5
- [x] **6.6 Comments on resources, with @mentions** of stewards (notifies the mentioned person; Phase 9's notifications).
  - Built note (6b): `commons_comments` + `commons_comment_mentions` (migration 0038); `ResourceComments.astro` on the open view (not folders) with an @ picker over every active steward; `/api/commons/comments` (POST, DELETE). A mention counts only if "@Name" is in the text. Notices go in the existing bell (`notifications`, kind `mention`). Cards show the comment count. The public link page shows no comments.
- [x] **6.7 Forum link on resources:** placeholder for Phase 9 (a resource can be connected to a discussion board, and its card and open view show a "Discussion" button).
- [x] **6.8 Update `src/docs/COMMONS.md`** to describe folders, privacy levels and standard documents.

❓ Checkpoints for Phase 6
- **Q6.1** Can folders contain folders (nesting), or just one level?
- **Q6.2** Who can create folders: any member, or only named roles?
- **Q6.3** Should **Public** resources be viewable on this site without logging in (a public link), before the public website connection exists?
- **Q6.4** OK to split "ToR & Decision Log" into a separate "ToR" and "Decision log", and turn "Meeting Notes" into a folder?
- **Q6.5** Types: a fixed list to pick from, or tags?

---

### Phase 7: Meeting notes generated from events

- [x] **7.1 Auto-generate a notes document for each circle event** when it's created (or ❓Q7.1: when it starts):
  - filed in that circle's **Meeting notes** folder in the Commons (Phase 6.3), and retrievable there
  - linked both ways from the event
- [x] **7.2 Template filled from:**
  - the circle's meeting notes template (Phase 4.4)
  - the event's details (title, date, type, location, link, attendees/RSVPs)
  - the **current Agenda** items for that circle (Phase 8; until then, an empty Agenda section)
  - Different templates per event type: internal / external / loose (❓Q7.2 shows proposed templates).
- [x] **7.3 Visibility inherited** from the event (circle only / all stewards), shown on the note and enforced.
- [x] **7.4 Editing:** the **scribe** (per Q0.3) fills it in; who else can edit per ❓Q7.3. Rich text (per Q0.1). Saves automatically, with "last edited by … at …".
- [x] **7.5 Switch between meeting dates** on the circle page's Meeting notes section (newest first, date picker), plus a **+** to add notes for a meeting that wasn't scheduled as an event.
- [x] **7.6 Insert decision button** inside notes (built in Phase 8.3; leave the slot).
- [x] **7.7 Retire or connect** the existing "From meeting notes" scan (Commons) so it reads these notes too.

❓ Checkpoints for Phase 7
- **Q7.1** Create the notes document when the event is created, or on the day of the meeting?
- **Q7.2** Approve the proposed templates for internal / external / loose meetings (show them).
- **Q7.3** Who can edit meeting notes: the scribe only, any named role, or any circle member?
- **Q7.4** Do loose meetings (pods) get notes too? Where are they filed if the pod isn't a circle?

---

### Phase 8: Agenda, decision log and polls

- [x] **8.1 Agenda (standard document per circle):**
  - Items: title, details, **importance** (high/low), **urgency** (high/low), submitted by, status. Priority follows the **Eisenhower matrix** (urgent+important first, and so on). Show it as a 2×2 view and/or a sorted list.
  - Updated **manually** or **from meeting notes** (an "add to agenda" action inside notes).
  - **Admins and named roles** add items directly. **Plain members** submit suggestions that wait for approval (❓Q8.1 who approves).
  - Decisions not yet made live in the Agenda.
- [x] **8.2 Decision log (standard document per circle):** each entry has: decision, details, date decided, meeting (link to notes), and **revisit** = N/A, 1 month, 3 months, 6 months, 1 year, 3 years or 5 years (stored as a computed revisit date). Migrate the existing `circle_decisions` rows in (new columns, not a rebuild).
- [x] **8.3 "Insert decision" button:**
  - **In meeting notes:** for the scribe, Leader or Delegate.
  - **In the admin view of a circle page:** for decisions between meetings.
  - Creates a Decision log entry with the revisit field.
  - If it came from an Agenda item, the Agenda item is marked decided.
  - **Both documents point to each other** with jump links to the exact entry (anchors such as `#decision-12` / `#agenda-7`).
- [x] **8.4 Revisit reminders:** when a revisit date arrives, the decision reappears on the Agenda (or the circle gets a notification). ❓Q8.2
- [x] **8.5 Polls (gather feedback before a meeting):**
  - An optional **widget** from a widget menu inside meeting notes.
  - When adding a poll, the creator picks **who to ask** (circle members, named roles, specific stewards, all stewards).
  - The poll is **sent as a message** to those people.
  - Responses appear **live in the meeting notes poll**.
  - Tables `polls`, `poll_options`, `poll_responses` (indexed).
  - ❓Q8.3, Q8.4
- [x] **8.6 Cross-circle topics, the manual part:** in meeting notes, admins/scribes can mark a topic to **also appear on other circles' Agendas** (pick circles), shown there as "From <circle>". (The AI part is in Phase 12.)

❓ Checkpoints for Phase 8
- **Q8.1** Who approves agenda suggestions from plain members: the Leader, any named role, or admins?
- **Q8.2** When a decision is due for revisiting: put it back on the Agenda automatically, or just notify the circle?
- **Q8.3** Polls: anonymous or named responses? Single choice, multiple choice, or free text too?
- **Q8.4** Polls "sent as a message": a platform message, an email (needs Phase 11), or both?

---

### Phase 9: Forums and messaging upgrades

- [x] **9.1 Forums (discussion boards) replace "group chats":**
  - A **Forums** tab under **Connect** (header flyout + `ConnectSubnav`).
  - A **Forum** tab/section on circle pages when a forum is connected to that circle, chosen when creating the board.
  - Boards hold threads, threads hold replies.
  - Tables `forums`, `forum_threads`, `forum_posts` (indexed).
  - ❓Q9.1, Q9.2
- [x] **9.2 Resources ↔ forums:** a Commons resource can be connected to a board. Its card preview and opened view show a **Discussion** button linking to it (completes 6.7).
- [x] **9.3 New message button** on the Messages page to start a one-to-one conversation with anyone (search by name).
- [x] **9.4 Photos beside names everywhere** members appear (directory, messages, events attendees, email, Commons authors, decision log, forums), each opening the profile pop-up from Phase 3.
  - Built note (9c): `PersonName.astro` shows a photo + name as a button that opens the profile pop-up; it needs only the person's id (photo from `/api/avatar/<id>`, details from `/api/profile-card?id=`, both signed-in only, no emails; the role line lists named roles across circles, or "Steward"). The pop-up (with its Message box) is now on every signed-in page via `Base.astro`. Used in: directory cards and connections, Messages (conversation header, each message), Events (who's going, who submitted, pod starter and members), Commons cards and item pages ("Added by"), comments, Decision log and the circle page's recent decisions, forums (who started a forum or thread, each post) and polls. In the admin email inbox, steward senders get the photo pop-up and keep their "Directory card" link (Roadmap 1.9). Commons cards and inbox list rows that are links themselves show no pop-up there.
- [x] **9.5 Notifications:** optional email for new messages / forum replies / @mentions (email needs Phase 11), and on-site notification badges. Add notification settings to the profile Settings tab. ❓Q9.3
  - Built note (9b): "+ New message" on Messages searches every steward who accepts messages; someone you already talk to opens that conversation, anyone else opens the message box. New messages give one bell notice per conversation (until opened) and an unread badge on Connect (header) and the Messages tab; conversations track when each person last opened them (`steward_thread_participants.last_read_at`, migration 0047), and the Dashboard's unread count uses it. Settings → Notifications has three email switches (messages, forum replies, @mentions), all off by default (`notification_settings`, migration 0047); emails go through the existing sender (simulated locally), say what happened and link to it, never include the message text. Rules in `src/lib/notify-email.ts`.
- [x] **9.6 Links to outside group chats** (WhatsApp, Signal): a circle or forum can list its outside chat link(s). (Automatic two-way connections are out of scope unless asked.)
  - Built note (9a): tables `forums`, `forum_threads`, `forum_posts`, `chat_links` and `commons_resources.forum_id` (migration 0044). Pages `/stewards/forums` (Connect tab + header menu), `/stewards/forums/<id>`, `/stewards/forums/thread/<id>`; API `/api/forums`; rules in `src/lib/forums.ts`. Creating a circle forum adds the Forum section to the circle page (members see "+ New forum"; named roles and admins add the circle's chat links, shown to members only). Replies send a bell notice to the thread's starter and everyone who posted in it. Forums can be archived (read-only). Commons items: people who can edit an item connect it to one of its circle's (or the alliance's) forums; the card and open view then show "Discussion".
  - Follow-up (Rebecca, 2026-12-20, after trying 9a): items can be connected to a whole forum or one thread (`commons_resources.forum_thread_id`, migration 0045), from the item's Comments area ("Connected to …" line + picker) or from the forum/thread page ("Connect a Commons item", with Disconnect), for people who can edit the item. Fixed: Save on the item page didn't save.
  - Follow-up (Rebecca, 2026-12-20, Q9.5): an item can be connected to several forums and threads at once. Connections now live in `commons_resource_forums` (migration 0046, existing ones copied in; the single `forum_id` / `forum_thread_id` columns are no longer used). The item's Comments area lists every connection with Remove and a "Connect to another forum or thread" picker; cards show "Discussion (N)" linking to the item when there are several.

❓ Checkpoints for Phase 9
- **Q9.1** Who can create a forum: anyone, named roles, or admins?
- **Q9.2** Forum visibility options: same three levels as resources (circle / all stewards / public)?
- **Q9.3** Default notification settings for new members: email for everything, a daily digest, or off?

---

### Phase 10: Dashboard bento panels

- [x] **10.1 Editable, rearrangeable panels** on the dashboard (existing TODO item). Panels: Alliance updates, Circle updates, Messages, Forums, Assigned items, Upcoming events, Polls waiting for me, Agenda items to approve. Layout saved per person.
- [x] **10.2 Assigned items** panel: agenda items, polls, approvals and pending reviews assigned to me.
  - Built note (10): panels and defaults live in `src/lib/dashboard-panels.ts` (nine panels: the eight above plus Reminders, Q10.3). Each person's layout is in `dashboard_layouts` (migration 0048; no row = the standard layout, and saving the standard layout deletes the row); `/api/dashboard-layout` saves `{ panels }` or `{ reset: true }` for the signed-in steward only. "Customize dashboard" shows arrows (move), Narrow/Wide, Hide on each panel, drag and drop, an "Add a panel" list and "Reset to the standard layout"; each change saves straight away. Only showing panels load their data. Assigned items gathers what used to be "Needs attention" and "Circle notifications" plus open polls not yet answered (`listPollsWaitingFor`), suggested agenda topics to approve (`listAgendaSuggestionsToApprove`, named roles of that circle or admins) and Commons items waiting for review (`listCommonsReviewsFor`, not your own). The Forums panel uses `listRecentForumThreadsFor` (same visibility as the Forums page).
- [x] **10.3** Tick off the matching TODO.md items.
- ❓**Q10.1** Which panels show by default for a new steward?

---

### Phase 11: Alliance email, next stage (needs operator first)

Operator prerequisites, already in TODO.md: the email service key and sender address, and the inbound webhook. Mark ⏸ until they're done, then:

- [ ] **11.1 Real send and receive** through hello@ (inbound webhook into the inbox).
- [ ] **11.2 Real tracking** of delivered / opened / clicked / bounced (email service events into `stats_json`).
- [ ] **11.3 Rich text editor with images** for campaigns (per Q0.1; images need file storage, see the R2 TODO item).
- [ ] **11.4 Inbox filters** by circle / mailing list. **Email history** per group and per person (on profiles for admins).
- [ ] **11.5 Gradual sending** for large campaigns, to stay within the daily limit.
- [ ] **11.6 Semi-automatic newsletter:** pull recent alliance updates, events and new public resources into a draft for review.
- [ ] **11.7 Mailing-list-only accounts** and the related import (existing TODO items).
- [ ] **11.8** Emailed reminders and notifications switched on for Phases 5, 8 and 9.

---

### Phase 12: AI features (needs an AI connection from the operator)

Prerequisite: an AI binding (for example Workers AI) in `wrangler.jsonc`, already noted in TODO.md. Mark ⏸ until then.

- [ ] **12.1 Cross-circle topics, the AI part:** on demand, scan meeting notes across circles and suggest common topics/threads. These show in the **Commons knowledge graph**.
- [ ] **12.2 Knowledge graph upgrade:** connections between ideas, plus tensions and blind spots.
- [ ] **12.3 Ask the Commons:** a lightweight question box that answers from resources and **links its sources**. Content is turned into searchable form (vectors) on upload.
- [ ] **12.4 Email highlights:** flag important emails needing replies (with admin reminders), suspected spam/phishing, and unresponsive stewards.
- [ ] **12.5 Smarter "From meeting notes" reading** (existing TODO item).
- ❓**Q12.1** Privacy: should AI ever read circle-only content, or only all-steward and public content?

---

### Phase 13: Admin monitoring, security, ToR, undo

- [ ] **13.1 Activity by steward** on the analytics page (who's active, last seen, contributions).
- [ ] **13.2 Page speed and outage monitoring** with alerts. Partly operator work (Cloudflare settings) → TODO line.
- [ ] **13.3 Always-on security alerts** (unusual logins, many failed logins, mass changes). Operator part → TODO line.
- [ ] **13.4 Undo by admin:** from the Activity page, admins can undo a steward's change, for the kinds of change where that's safe. Needs "before" values saved in `activity_log`. ❓Q13.1
- [ ] **13.5 ToR fields and approval:** admins define the Terms of Reference fields. Circles fill them in. The parent circle or admins approve. (Builds on the Agreement page and Phase 4.)
- ❓**Q13.2** Who should get monitoring and security alerts, and how (email, site notice)?

---

### Phase 14: Onboarding, FAQ editing, ways to meet, fundraising

- [x] **14.1 Guided onboarding** for new members after activation: a short checklist (complete profile, set preferences, explore circles, join a pod, read the joining guide).
- [x] **14.2 FAQ editable by stewards:** stewards can suggest edits to existing answers. Admins approve (or edits go live straight away: ❓Q14.1). Optionally merge the FAQ into the Commons as a resource hub.
- [x] **14.3 More ways to meet:** "buddy call" suggestions for people with shared interests (uses `src/lib/matching.ts`). Possibly done through pods (Phase 5).
- [ ] **14.4 Fundraising:** parked (left parked 2026-12-20; nothing built). ❓Q14.2 when it comes up (a circle with its own tools; no banking integration).

---

## Part D: Decisions log

Record every answer here as soon as it's given: `- YYYY-MM-DD · Q#.# · answer`. Answers here override the defaults in Part C.

### Already decided (from Rebecca's notes, 2026-12-18)

- Add a circle stays **admin-only**. Regular stewards see a "contact Central Circle" note instead.
- The next open meeting preview sits **directly below "How to join"** on each circle card, with a label. It shows only that circle's next meeting **open to non-members**.
- The email audience defaults to **everyone eligible for newsletters** (any signed-up steward who allows email updates). Filters are optional extras.
- Member **photo row with hover + profile pop-up + Message** goes on the **Circles list cards only**. On a circle's own page, photos sit **beside name and role** (no hover).
- A **table of contents** of jump links goes under the member list on circle pages.
- **Central Circle membership = all Leaders and Delegates**, automatically, for consent-based decisions.
- Sociocratic elements side menu = **navigation + modular picker**. **Aims and Domain are required and locked.**
- Admin Circles area has **one tab per circle**.
- "Circle only / all stewards" is set **on the event**. Meeting notes inherit it and are **auto-generated per event** from the circle's agenda + event details, stored in the circle's **Commons Meeting notes folder**.
- **Insert decision** appears in meeting notes (scribe, Leader, Delegate) and in the admin view of a circle page.
- **Agenda** is a standard, non-removable Commons document, prioritized by **importance + urgency (Eisenhower)**. Named roles/admins add directly; plain members suggest for approval. Undecided decisions go in the Agenda, decided ones in the **Decision log**, linked to each other at the exact entry. Revisit options: N/A, 1 month, 3 months, 6 months, 1 year, 3 years, 5 years.
- **Polls**: an optional widget in meeting notes, sent as a message to chosen people, responses shown live in the notes.
- Cross-circle topics: **AI-derived** (shown in the knowledge graph) plus **manual** sharing of a topic onto other circles' agendas.
- "Group chats" = **Forums**: a tab in Connect and in circle pages (when linked to a circle). Resources can link to a forum (button on preview and open view).
- Resources always belong to a circle, with visibility **Circle members / All stewards / Public**. All-steward resources also show in **Central Circle's tab** with the owning circle's tag. Public resources will later connect to the public website.
- Commons items are **folders or documents** with icons, Google Drive style.
- Welcome message + description with **Apply / Activate / Login below it**, all on the front door. **A separate plain login page** for people with accounts.
- The circles menu hover issue is **already fixed**.
- **New:** stewards can submit events (presentations, tea chats, external events) for moderator approval. Event types **Internal / External / Loose**, which decide the notes template. Loose meetings can be organized into **Pods** (temporary interest groups) with their own tab on the events page. **Anyone starts a pod; only admins approve.**

### Answers given while running the plan

<!-- Add new answers below, newest last. -->
- 2026-12-18 · Q0.1 · Build a simple editor now (bold, italic, headings, lists, links, no library); operator asked via TODO.md to add a well-known editor library (e.g. Tiptap) later, then swap it in.
- 2026-12-18 · Q0.2 · "Named roles" = Leader, Delegate, Facilitator and Secretary. All four get the same editing powers for their circle (plus site admins).
- 2026-12-18 · Q0.3 · The scribe is the circle's Secretary; other named roles can step in.
- 2026-12-18 · Q1.1 · The "Contact Central Circle" note links to Central Circle's circle page.
- 2026-12-18 · Q1.2 · Email audience filters combine as AND (must match all).
- 2026-12-18 · Q1.3 · "Apply to join" scrolls to the apply form lower on the same welcome page.
- 2026-12-18 · Q1.4 · Welcome text approved as drafted: heading "Welcome to the WEAll Canada Stewards Platform"; para 1 "This is the home base for stewards of the Wellbeing Economy Alliance Canada: people and organizations working together to build economies that serve people and the planet."; para 2 "Here, stewards find each other, take part in circles that coordinate our work using sociocracy, share resources in the Knowledge Commons, join events, and keep up with alliance news."; then "New here? Apply to join. / Invited already? Activate your account. / Already a steward? Log in." and the three buttons.
- 2026-12-18 · Q1.5 · Directory offers all four sorts: Name A–Z (default, shown first), Newest first, Region, Most shared interests; the steward can switch between them.
- 2026-12-18 · Q2.1 · Yes: one person can hold several named roles in the same circle (for example Delegate and Secretary).
- 2026-12-18 · Q2.2 · At most one Leader and at most one Delegate per circle.
- 2026-12-18 · Q2.3 · Roles are assigned by site admins and by the circle's own named roles (Leader, Delegate, Facilitator, Secretary).
- 2026-12-18 · Q2.4 · When a term ends: show "term ended" and remind the circle's named roles and admins; the role stays until someone changes it.
- 2026-12-18 · Q2.8 · Facilitator and Secretary are also limited to one person each per circle (every named role: at most one holder per circle).
- 2026-12-18 · Q2.9 · Circles that already have several leads keep all of them as Leader for now (until an admin tidies up); new assignments are limited to one Leader.
- 2026-12-18 · Q2.5 · One parent per circle; circles without a parent count as under Central Circle.
- 2026-12-18 · Q2.6 · Central Circle: every steward can see (not edit) Central Circle resources. Anyone who is a member of at least one circle can comment on / request edits to Central Circle resources (built with comments in Phase 6.6). Only Central Circle members (its own members plus all Leaders and Delegates, automatically) can edit Central Circle resources directly and consent to decisions; anyone attending meetings can give input.
- 2026-12-18 · Q2.7 · Single Admin role for now; separate admin types parked.
- 2026-12-18 · Q3.1 · Aims & Domain changes are approved by any named role (Leader, Delegate, Facilitator, Secretary) of the parent circle, or a site admin. Circles with no parent count as under Central Circle (Q2.5).
- 2026-12-18 · Q3.2 · Central Circle's own Aims & Domain changes are approved by site admins or Central Circle's own named roles.
- 2026-12-18 · Q3.3 · No public (logged-out) circle pages yet. Two views: any steward, and circle members (who see edit controls). Public version waits for the public website.
- 2026-12-18 · Q3.4 · Circle cards show up to 8 member photos, then "+N".
- 2026-12-18 · Q2.9 (changed) · Only one Leader per circle, older data included: where a circle had several, the most recently assigned Leader stays (then whoever joined most recently); the others become plain Members, each change written to the activity log. The database now refuses a second holder of any named role (migration 0027).
- 2026-12-18 · Q3.5 · Aims and Domain are two separate text boxes, each with its helper text, proposed and approved together as one change.
- 2026-12-18 · Q3.6 · If the person editing Aims & Domain could approve it themselves (site admin, or a named role of the parent circle; for Central Circle, its own named roles), the change goes live straight away. It is still written to the activity log.
- 2026-12-18 · Q3.7 · Approvers find waiting Aims & Domain changes on the circle page (old vs new, with Approve / Decline), as a line on their Dashboard, and in a list on the Admin overview page.
- 2026-12-18 · Q4.1 · List not right as proposed. Members & roles, Meeting schedule / events, Meeting notes (+ template), Agenda, Decision log, Resources, How to join, ToR and Parent circle are **standard (locked) on every circle**, alongside Aims and Domain. The optional add-ons should be **other sociocratic elements that define a circle** beyond Aims and Domain (for example Purpose). Agent to research examples and propose the add-on list for approval (pending).
- 2026-12-18 · Q4.2 · Minimum to finish setup: name, Aims, Domain, a Leader, and a parent circle (Central Circle by default).
- 2026-12-18 · Q4.3 · Yes: a new circle's first Aims & Domain go through the existing approval (parent circle's named roles or an admin; their own entries go live straight away). The circle shows as "Waiting for approval" until then.
- 2026-12-18 · Q4.4 · Elements from later phases (Meeting notes, Agenda, Polls, Forum) show on the circle page as a "Coming soon" placeholder until built.
- 2026-12-18 · Q4.1 (add-ons) · Approved all 12 proposed optional add-ons (from Sociocracy for All and Sociocracy 3.0 domain description / Delegation Canvas): Purpose / Driver, Vision & values, Current priorities, Success measures, Key responsibilities, Deliverables, Policies & agreements, Role descriptions, Constraints, Key resources & budget, Dependencies & links, Review date.
- 2026-12-18 · Q4.5 · Welcome statement, Forum and Polls are all **optional** add-ons (Forum and Polls show "Coming soon" until Phases 8–9).
- 2026-12-18 · Q4.6 · Optional add-ons are edited directly by the circle's named roles and admins, no approval; every change goes in the activity log. Only Aims & Domain need parent approval.
- 2026-12-18 · Q4.7 (Rebecca, mid-build) · Layout: circles choose the **order** elements appear in (for example Welcome first). The menu is **one list** in page order (standard and added not separated). Add-ons can sit **side by side** instead of one under another. Standard elements come in fixed clusters, on the page and in the menu: **Aims and domain** side by side with a link to the fuller ToR just below (one menu entry, "Aims and domain"); **Meetings & events beside Meeting notes**; **Agenda beside Decision log**. **Parent circle always sits just below the circle name**, small and unobtrusive.
- 2026-12-18 · Q4.8 (Rebecca, after seeing 4b in the preview) · Meeting notes templates are **saved from the circle's meeting notes editor in its Commons**, with **several templates to choose from by meeting/event type**. Templates are **visible on the circle page**, both in the **Resources view** and in the **Meeting notes section** (not "Coming soon"). Notes are **made automatically from the template when a scheduled meeting starts** (this also answers Q7.1: on the day, when the meeting starts, not when the event is created).
- 2026-12-18 · Q4.9 · Scope: build the templates now (one per meeting type, kept with the circle's Commons resources and shown in the circle page's Resources and Meeting notes sections); "save as template" from the meeting notes editor and notes made automatically when a meeting starts come in Phase 7.
- 2026-12-18 · Q4.10 · Template types: Internal, External and Loose meetings (the Phase 5 event types), plus custom templates a circle names itself (for example "Retreat").
- 2026-12-18 · Q5.1 · Three main types (Internal, External, Loose) plus an optional sub-label from a short list: Presentation, Tea chat, Workshop, External event, Other.
- 2026-12-18 · Q5.2 · Submitted events are approved by site admins or the named roles (Leader, Delegate, Facilitator, Secretary) of the event's circle. Their own events go live straight away.
- 2026-12-18 · Q5.3 · Stewards click Join to become pod members. The starter can set an optional end date; after it the pod shows as closed (kept for reference).
- 2026-12-18 · Q5.4 · Yes: an admin can turn a pod into a new circle; its members become circle members and the circle goes through the normal setup steps.
- 2026-12-18 · Q5.5 · Repeats: weekly, every 2 weeks, and monthly on the same weekday (e.g. 2nd Tuesday), each with an end date.
- 2026-12-18 · Q5.6 · On-site reminders 1 day and 1 hour before for people who RSVP'd "going", plus a follow-up after the meeting (link to the notes once Phase 7 makes them).
- 2026-12-18 · Q5.7 · Pod meetings are approved by the pod's starter or a site admin; their own pod meetings go up straight away (like a circle's Leader).
- 2026-12-18 · Q5.8 (Rebecca, after seeing 5b) · Anyone can add meetings to a pod, not just its members; they still wait for the pod's starter or an admin to approve them (Q5.7).
- 2026-12-18 · Q5.9 · Events can be edited by the person who added them plus anyone who could approve them (admins, the circle's named roles, the pod's starter).
- 2026-12-18 · Q5.10 · When a regular steward edits their own approved event, the change goes up straight away (recorded in the activity log); no re-approval.
- 2026-12-18 · Q5.11 · The same people can cancel an event (this one or all): it stays on the list marked "Cancelled" for a week after cancelling, then is deleted entirely. There is also a Pause for events that aren't cancelled but aren't currently scheduled: a paused event shows as "Paused", takes no RSVPs, sends no reminders, leaves the calendar feed, and can be resumed (this one or all).
- 2026-12-18 · Q5.12 · Reminders and follow-ups show in a Reminders panel on the Dashboard and behind a bell with a count in the top menu. People who RSVP'd also get a notice when an event's time or place changes, or it is paused or cancelled.
- 2026-12-18 · Q6.1 · Folders can contain folders (nesting, no fixed limit), with a breadcrumb trail.
- 2026-12-18 · Q6.2 · Any circle member can create folders; plain members' folders wait for approval like other resources, named roles and admins add straight away.
- 2026-12-18 · Q6.3 · Yes: Public resources get a public link anyone can read without logging in, before the public website connection exists.
- 2026-12-18 · Q6.4 · Yes: "ToR & Decision Log" splits into "ToR" (keeps the existing text) and a new "Decision log"; add an "Agenda" document; "Meeting Notes" becomes a folder that also holds the circle's meeting notes templates.
- 2026-12-18 · Q6.5 · No type list to pick from. Stewards upload or link any kind of document or media; the site reads the type (from the file or link) and shows the matching icon automatically. The only tags people add are content/topic tags, with no limit on how many.
- 2026-12-18 · Q6.6 · Every steward gets Central Circle's Commons tab. Stewards outside Central see only Central's "All stewards" and "Public" items plus items other circles shared with all stewards; Central items marked "Circle members only" stay with Central members (this narrows Q2.6 now that each resource has its own privacy).
- 2026-12-18 · Q6.7 · Comments: anyone signed in who can see the resource (by its privacy setting) can comment. Public items can be read by anyone, but only stewards (signed in) can comment; the public link shows no comments.
- 2026-12-18 · Q6.8 · @mentions: any steward can be mentioned. If they can't see the resource, their notice says so instead of linking to it.
- 2026-12-18 · Q6.9 · Until forums exist (Phase 9), resources show a greyed-out "Discussion" button marked "Coming soon" on the card and the open view.
- 2026-12-18 · Q6.10 · A comment can be deleted by its author, the circle's named roles (Leader, Delegate, Facilitator, Secretary) or an admin.
- 2026-12-19 · Q4.11 (Rebecca, revisiting circle elements) · Standard: "Aims" is renamed "Purpose/Aim" everywhere (the cluster and menu entry is "Purpose/Aim & Domain"); Domain's question is now "What are the areas of activity?". Optional add-ons: "Purpose / Driver" and "Constraints" merge into "Authority" ("What can this circle decide on its own, and where are the limits?"; existing Constraints text is added below the Purpose text under "Limits", migration 0039); "Dependencies & links" → "Circle links"; "Key responsibilities" asks "What do we have responsibility for?"; "Key resources & budget" → "Transparency" ("What resources do we have access to, and how are we accountable for our outputs?").
- 2026-12-19 · Q4.12 (Rebecca) · Every circle page shows a non-editable "Created" date just above Parent circle (Central included). It's the date the circle was added to the site unless an admin sets the real start date on the Edit page (admins only, for circles older than the site; can be reset; migration 0040 `circles.founded_on`). Optional add-ons can also be removed with a × beside each one in the Edit page's side menu (as well as "Remove from page" in its section). "Policies & agreements" is renamed "Policies".
- 2026-12-20 · Q7.1 · Already answered by Q4.8: notes are made on the day, when the scheduled meeting starts (not when the event is created).
- 2026-12-20 · Q7.2 · Yes: notes start from the circle's template for the event type (Internal / External / Loose, as built in 4.4; circles can still edit them), with the event's details (title, date, type, place, link, who's going) at the top and the current Agenda in the Agenda section once Phase 8 exists.
- 2026-12-20 · Q7.3 · Any circle member can edit their circle's meeting notes (the Secretary leads as scribe), plus admins. Every save shows "last edited by … at …".
- 2026-12-20 · Q7.4 · Yes: pod meetings get notes from the Loose template, kept with the pod (shown on the meeting and on the Events page's Pods tab). Pod members, the starter and admins can edit.
- 2026-12-20 · Q8.1 · Agenda suggestions from plain members are approved by any named role of that circle (Leader, Delegate, Facilitator, Secretary) or a site admin.
- 2026-12-20 · Q8.2 · When a decision's revisit date arrives it goes back on the circle's Agenda automatically, and the circle's named roles get a notice in the bell.
- 2026-12-20 · Q8.3 · Polls: the creator picks single choice, multiple choice or free text, and chooses per poll whether responses are anonymous or named.
- 2026-12-20 · Q8.4 · Polls are sent as an on-site message, a bell notice and an email to the chosen people.
- 2026-12-20 · Q8.5 · Only the circle's named roles (Leader, Delegate, Facilitator, Secretary) and admins add decisions to the Decision log (from meeting notes or the circle page). Plain members no longer log decisions directly; they suggest agenda topics and write meeting notes.
- 2026-12-20 · Q8.6 · Polls: any circle member who can edit the notes can poll their own circle's members. Only the circle's named roles and admins can poll named roles, picked stewards, or all stewards.
- 2026-12-20 · Q8.7 · Topics marked in meeting notes for other circles arrive on those Agendas as suggestions shown "From <circle>"; that circle's named roles or an admin accept or decline them.
- 2026-12-20 · Q8.8 · Poll results show live to anyone who can read the meeting notes, and to the people asked once they've answered.
- 2026-12-20 · Q9.1 · Admins can create forums across circles (alliance-wide or for any circle). Within a circle, any member of that circle can create a forum for it. The circle's named roles (and admins) moderate: they can hide posts.
- 2026-12-20 · Q9.2 · Forum visibility: circle members only, or all stewards. No public forums for now.
- 2026-12-20 · Q9.3 · New members get on-site bell notices only; email notifications are off by default and each person can turn them on in their profile Settings.
- 2026-12-20 · Q9.4 (Rebecca, after trying 9a) · Commons items can be connected from the forum side as well, to a whole forum or one thread; once saved, the item's Comments area shows what it's connected to.
- 2026-12-20 · Q9.5 (Rebecca) · A Commons item can be connected to more than one forum or thread at a time.
- 2026-12-20 · Q10.1 · A new steward's dashboard starts with three panels: Assigned items, Alliance updates and Upcoming events. Every other panel (Circle updates, Messages, Forums, Polls waiting for me, Agenda items to approve, Reminders) starts hidden and can be turned on.
- 2026-12-20 · Q10.2 · Panels can be moved, hidden, and switched between narrow (half width) and wide (full width). The layout is saved per person.
- 2026-12-20 · Q10.3 · The old "Circle notifications" box moves into the Assigned items panel, and Reminders becomes a panel of its own that can be moved or hidden like the rest. (Admins' "Needs attention" also goes into Assigned items.)
- 2026-12-20 · Q14.1 · FAQ edit suggestions from stewards wait for an admin to approve them (shown in admins' Assigned items); the old answer stays up until then. Admins' own edits go live straight away.
- 2026-12-20 · Q14.3 · The getting-started checklist is a "Getting started" panel at the top of the Dashboard. Items tick themselves off as the steward does them; it can be hidden once done or skipped.
- 2026-12-20 · Q14.4 · Buddy calls: a "People you might like to meet" panel suggests a few stewards with shared interests (with the reason) and a Message button with a ready-made invitation to a call, plus open pods that match their interests.
- 2026-12-20 · Q14.5 · The FAQ stays its own page, with a link to it from the Commons (no merge).
- 2026-12-20 · Q14.6 (Rebecca, after seeing 14.1) · The Getting started steps show as nodes along a timeline. By default only the next step to do shows (with a Go button); "Show all steps" opens the whole timeline (remembered in that browser). On phones the open timeline runs top to bottom.
- 2026-12-20 · Q14.7 (Rebecca, after trying staging) · "People you might like to meet" moves above the Connect tab menu (Directory / Network search / Network map / Messages / Forums), so it shows on every Connect tab, with people side by side as small cards. The Getting started link points to the Directory.
