# Commons: resource repository

Dec 15, 2026 · Covers the Commons rebuild (Commons page, circle-page resources, uploads, approvals, knowledge graph)
Updated Dec 18, 2026 · Roadmap Phase 6a: folders, privacy levels, standard documents, pinning and sorting, types and icons read automatically, unlimited topic tags

This document explains everything the Commons does, who can do what, how it looks and why, and how it is built. The first half is for everyone (stewards, circle leads, admins). The second half (from **How it's built**) is for whoever maintains the site.

Related: [DESIGN.md](../../DESIGN.md) (visual system), [TESTS.md](../../TESTS.md) (test list), [TODO.md](../../TODO.md) (follow-ups).

---

## In one paragraph

The Commons is where each sociocracy circle keeps its shared resources: documents written on the site, files uploaded from a computer, and links to documents elsewhere (such as Google Docs). Every circle gets four built-in resources automatically. Anything a regular member adds waits in **Pending approval** until a circle lead approves it. Resources carry **tags**, and the **knowledge graph** shows how resources connect through shared tags. A circle's own page shows exactly the same resources view as that circle's tab in the Commons. They are one shared view, so a change in either place shows in both.

---

## What's new in Phase 6b (Dec 18, 2026)

- **Comments.** Every document, file and link (not folders) has a **Comments** section at the bottom of its page. Anyone signed in who can open the item can comment, so items shared with all stewards (or Public) can get comments from any steward. Visitors who aren't signed in can read Public items but can't comment, and the public link shows no comments (decision Q6.7).
- **@mentions.** Type **@** in the comment box and a list of stewards appears; pick one with the mouse or the arrow keys and Enter. Any steward can be mentioned. Each person mentioned gets a notice in the **bell** (and the Dashboard's Reminders panel) that jumps to the comment, which is highlighted. Someone who can't open the item gets a notice saying so, without its title, and a suggestion to ask a member of that circle (Q6.8).
- **Deleting.** The person who wrote a comment, the circle's named roles (Leader, Delegate, Facilitator, Secretary) and admins can delete it (Q6.10).
- **Comment count and Discussion on cards.** Each card shows how many comments the item has (or **Comment** when there are none), linking straight to them. A greyed-out **Discussion** button sits beside it on the card and on the item's page, marked **Coming soon**: when forums arrive (Phase 9), an item can be connected to a discussion board there (Q6.9).

## What's new in Phase 6a (Dec 18, 2026)

- **Folders.** A circle's Commons holds **folders** and **single items** (a document written here, an uploaded file, or a link). Folders can sit inside folders. Opening a folder shows its contents with a breadcrumb trail (**All resources › Reading & references › Podcasts**); click any part of the trail to go back up. **New folder** sits next to **Add resource**. Members' new folders wait for approval like anything else they add; named roles' and admins' appear straight away. A folder's own page (**Folder details**) lists what's inside and lets you rename it, move it into another folder, or delete it (only once it's empty). Any item can be moved with the **Folder** choice in its Edit section.
- **Privacy on every item** (chosen when adding, changeable in Edit):
  - **Circle members only** (what everything was before, and still the default).
  - **All stewards:** any steward can open it. It shows in the circle's own tab and also in **Central Circle's tab** under **Shared by other circles**, tagged with the circle's name. On the circle's page, stewards who aren't members see these items (and only these).
  - **Public:** anyone with the link can read it without signing in, at `/commons/<id>`. The item's page shows the public link with a **Copy link** button. The public website can list them later from `/api/commons/public` (a JSON list).
  - Folders have no privacy setting: they organise the circle's own view. Shared items appear to other stewards without folders.
  - Only named roles and admins can change the privacy of a standard document.
- **Central Circle's tab for everyone.** Every steward now has Central Circle's tab. Stewards outside Central see only Central's shared items plus what other circles share; Central's circle-only items stay with its members (decision Q6.6).
- **Standard documents** (can be renamed, never deleted): **ToR**, **Agenda**, **Decision Log**, **Meeting Notes** (a folder), **Glossary & Contacts**, **Outputs Archive**. "ToR & Decision Log" became **ToR** (keeping its text) plus a separate **Decision Log**. Notes already written in Meeting Notes moved into a document called **Earlier meeting notes** inside the folder. The **Meeting notes templates** card now lives inside the Meeting Notes folder, and any document in that folder is treated as meeting notes ("Save these notes as a template", and "From meeting notes" reads them all).
- **Pin and sort.** Named roles and admins can pin an item to the top of its folder (the pin button on the card, or **Pin to the top** on its page). Pinned items always come first. **Sort** offers Suggested (standard documents, then folders, then newest), Newest first, Name (A–Z) and Type; the choice is remembered on that computer.
- **Types and icons are automatic** (decision Q6.5). Nobody picks a type: the site reads it from the file's extension or where a link points, and shows the matching icon in the card's corner and on the item's page. It recognises Google Docs, Sheets, Slides and Drive files; videos (YouTube, Vimeo and others); podcasts (Spotify episodes, Apple Podcasts and others); books (Open Library, Goodreads and others); PDFs; Word, spreadsheet and presentation files; images; audio; video; e-books; contact cards; archives; meeting notes; and folders. Anything else is a plain link or file.
- **Any document or media file can be uploaded** (up to 10 MB). Programs, scripts and web pages are still refused because opening them could run code. Audio, video and images play or show right on the item's page.
- **Topic tags have no limit.**
- **Searching** looks through every folder at once; each match shows which folder it's in.

## Where to find it

| Place | Address | What you see |
| --- | --- | --- |
| Commons page | `/stewards/commons` | One tab per circle you belong to (admins see every active circle). |
| A specific circle's tab | `/stewards/commons?circle=<slug>` (for example `?circle=policy`) | That circle's resources. |
| A circle's own page | `/stewards/circles/<slug>` | The same resources view, under the circle's members and events. |
| A folder | `/stewards/commons?circle=<slug>&folder=<id>` (or `/stewards/circles/<slug>?folder=<id>#resources`) | What's in the folder, with a breadcrumb trail. |
| A single resource | `/stewards/commons/<id>` | Read, open/download, edit, move, change privacy, pin, rename, delete, approve or decline. |
| A Public resource | `/commons/<id>` | Anyone can read it, signed in or not. |

The page heading is **Commons**, with **Resource Repository** as the subheading. The site's usual logo and menu sit above it, as on every page.

---

## Who can do what

| Action | Circle member | Circle lead | Admin | Not in the circle |
| --- | --- | --- | --- | --- |
| See the circle's resources | ✓ | ✓ | ✓ (every circle) | No. A circle page shows "This circle's resources are shared with its members." |
| Add a resource | ✓ (waits for approval) | ✓ (appears right away) | ✓ (appears right away) | No |
| See pending items | Only their own, under "Your submissions awaiting review" | All of them | All of them | No |
| Approve / decline | No | ✓ | ✓ | No |
| Edit a resource they added | ✓ | ✓ (any resource) | ✓ (any resource) | No |
| Edit the text of a built-in resource | ✓ | ✓ | ✓ | No |
| Rename a built-in resource | No | ✓ | ✓ | No |
| Delete a resource | Only ones they added | ✓ (except built-in) | ✓ (except built-in) | No |
| Scan meeting notes for suggestions | ✓ (suggestions wait for approval) | ✓ | ✓ | No |
| Download an uploaded file | ✓ | ✓ | ✓ | No |

"Lead" means the person's role in that circle is `lead` (set on the circle's Edit page). "Admin" means the site-wide `admin` role.

---

## The page, top to bottom

### 1. Circle tabs

- One tab per circle. The selected tab is joined to the panel below, has a thick stripe along its top edge in the circle's colour, and is marked as the current page for screen readers. Colour is never the only sign of which tab is selected.
- The **+** tab goes to the Circles page. Hovering or focusing it shows "Join another circle".

### 2. Search and Public site (top right)

- **Search** (magnifying glass with a visible "Search" label) opens the search pop-up. See [Search](#search).
- **Public site** (house icon with a visible label) opens WEAll Canada's public resources page, https://weallcanada.org/resources, in a new tab.
- Both show a short explanation when hovered or focused.

### 3. Pending approval

Shown only when something is waiting.

- A dashed orange-outlined area with a clock icon, the heading **Pending approval**, and a count (for example **5**).
- Each pending card has a **✕ (decline)** button on the left and a **✓ (approve)** button on the right. The words "Decline" and "Approve" appear when you hover or focus a button, and screen readers read them out with the resource's name. They are not printed on the card, to keep it uncluttered.
- Clicking either button opens a **confirmation** before anything happens:
  - Approve a new resource: "'…' will be added for everyone in the circle."
  - Approve a suggested addition: "This text will be added to the end of '…'."
  - Decline: "'…' won't be added. The person who suggested it can submit it again later."
- Regular members see their own waiting items here with a "Waiting for review" label instead of buttons.

### 4. Resource cards

Each card shows a short preview, the title, who added it and when, and up to three tags (with "+2" when there are more). The whole card is clickable.

| Mark on the card | Meaning |
| --- | --- |
| 🔒 lock before the title | **Standard resource.** Every circle gets it automatically. It can be renamed, but never deleted. |
| 📌 pin before the title | **Pinned** to the top by a named role or admin. |
| Icon in the corner | **The item's type**, read automatically (folder, document, Google Doc, PDF, video, podcast, book…). Hovering says the type, and for files the size, for example "PDF — PDF · 1.2 MB". Links open in a new tab. |
| "All stewards" or "Public" pill | Who else can see it. No pill means circle members only. |
| Circle name with a coloured bar (Central's tab) | Shared by that circle. |
| Dashed card outline | Pending (only in Pending approval). |

The last tiles, **Add resource** and **New folder**, have a dashed outline.

### 5. Knowledge graph

See [Knowledge graph](#knowledge-graph).

---

## Built-in resources

Every circle automatically gets these six standard resources, created the first time anyone opens the circle's Commons (existing circles got them when each change was installed):

| Resource | Purpose |
| --- | --- |
| **ToR** | The circle's terms of reference. (Was "ToR & Decision Log" until Phase 6.) |
| **Agenda** | Topics waiting for the next meetings. Filled in properly by Roadmap Phase 8. |
| **Decision Log** | Decisions the circle has made. "Decision:" lines from meeting notes are suggested here. Phase 8 links it to the Agenda. |
| **Meeting Notes** (folder) | Notes from each meeting (documents inside it), plus the circle's meeting notes templates. This is what "From meeting notes" reads. |
| **Glossary & Contacts** | Shared terms, and the people and organizations the circle works with. |
| **Outputs Archive** | Finished work the circle has produced. |

Any member can edit their text. Only leads and admins can rename them. Nobody can delete them; the site refuses even if asked directly.

---

## Adding a resource

Click **Add resource**. The form asks:

1. **Title**
2. **How are you adding it?**
   - **Create it here.** Write the document on the site (up to 20,000 characters).
   - **Upload a file from your computer.** See [Uploaded files](#uploaded-files).
   - **Link to something elsewhere** (Google Docs, a video, a podcast, a book…). The address must start with `http://` or `https://`.
3. **Short description** (optional; shown as the card's preview)
4. **Who can see it?** Circle members only (default), All stewards, or Public.
5. **Tags.** See [Tags](#tags).

It goes into the folder that's open (the form says where). The type and icon are worked out automatically.

Members see a note that a circle lead will review their resource, and the button reads **Submit for review**. Leads and admins see **Add resource**, and their resource appears right away.

---

## Tags

- Type a tag and press **Enter** or type a **comma**, and it becomes a chip. Remove a chip with its **×** button, or with Backspace in an empty box.
- Tags the circle already uses appear under the box as **+ tag** buttons. One click adds that tag. A suggestion disappears once it has been added.
- The browser's own suggestion list also offers existing tags as you type.
- Anything still typed in the box when you save is added as a tag too.
- No limit on how many topic tags a resource has; each can be up to 40 characters. Tags are matched without regard to capitals, so "AI" and "ai" count as the same tag.
- Tags appear as blue outlined pills with a small ◆ diamond on cards and resource pages. On a resource page, clicking a tag shows the circle's resources with that tag.
- Tags can be changed later in the resource's **Edit** section.

---

## Uploaded files

- **Allowed types:** any document or media file (Phase 6a). Known types (PDF, Word, Excel, PowerPoint, OpenDocument, Pages/Numbers/Keynote, text, CSV, images, audio, video, e-books, contact cards, zip archives and more) get their own icon and label; anything else is offered as a plain download. **Programs, scripts and web pages** (`.exe`, `.sh`, `.js`, `.html` and similar) are refused. The type is judged by the file's extension, not by what the browser claims.
- **Size limit:** 10 MB per file. Bigger files get a plain message suggesting a link to a copy elsewhere. The check happens in the browser first and again on the site.
- **Opening vs downloading:** PDFs, text files, common images, audio and video can open in the browser (**Open file**), and audio, video and images play or show on the item's page. Every file has a **Download** button.
- **Search:** the words inside text and CSV files are kept so search can find them. The insides of PDFs and Office files are not searched (their title, description and tags are).
- **Replacing a file:** not possible yet. Add a new resource and delete the old one.
- **Safety:** circle members (and admins) can download a circle's files; any steward can download files shared with all stewards; anyone can download Public files. Files are sent with settings that stop browsers from running anything inside them, SVG images only download (never open), and web pages and programs can't be uploaded at all.
- **Where files are kept:** for now, in the site's own database, split into pieces under 1 MB each (a database row can hold about 2 MB). This is why the limit is 10 MB. See [Known limitations](#known-limitations-and-follow-ups).

---

## Approvals

- Members' additions and all meeting-note suggestions start as **pending**.
- A lead or admin approves or declines each one, with a confirmation step. This can be done from the card or from the resource's own page.
- **Approving a new resource** makes it visible to the whole circle.
- **Approving a suggested addition** (from meeting notes) appends its text to the end of the target resource, separated by a blank line. The suggestion is then marked "Added to …".
- **Declining** keeps a record but hides the item. The person can submit again.
- An item can only be reviewed once. A second attempt gets "That item was already reviewed."
- Every approve/decline is recorded in the admin **Activity** log.

---

## Search

The **Search** button opens a pop-up with two tabs.

### Keywords tab

- Type words and choose **Show results**. This filters **both** the resource cards **and** the knowledge graph.
- It looks in titles, descriptions, tags, the text of documents written on the site, the text of uploaded text files, and file names. All the words must match.
- A bar above the cards says, for example, "Showing 3 of 11 resources for 'sociocracy'." with a **Clear search** button.
- The search is kept in the page address (`?q=…`), so a filtered view can be shared or bookmarked.
- Pending items always stay visible, since they need action.

### From meeting notes tab

Reads the circle's **Meeting Notes** and suggests updates. Lines that start with these words are picked up (bullets and numbers in front are fine):

| Line starts with | What happens |
| --- | --- |
| `Decision:` (or `Decided:`) | Suggested addition to **ToR & Decision Log** |
| `Term:`, `Definition:` or `Glossary:` | Suggested addition to **Glossary & Contacts** |
| `Contact:` | Suggested addition to **Glossary & Contacts** |
| `Output:` (or `Deliverable:`) | Suggested addition to **Outputs Archive** |
| `Resource:`, `Reading:`, `Read:` or `Link:` | Suggested **new resource**. If the line has a web address, it becomes a link resource. |

Nothing changes right away: each suggestion lands in Pending approval. Scanning again won't repeat suggestions that are already pending, already added, already declined, or already in the target resource. If no tagged lines are found, the pop-up explains which words to use.

Example meeting notes:

```
2026-12-02 — Central Circle monthly meeting
- Decision: Pilot the new Commons page with Central and Policy circles first.
- Term: Knowledge graph — a map of how our resources and tags connect.
- Output: Steward onboarding guide, version 2.
- Resource: AI and democratic governance reading https://weall.org/resources
```

---

## Knowledge graph

The panel at the bottom maps the circle's approved resources and their tags.

| Shape | Meaning |
| --- | --- |
| ● Filled black circle | Document written on the site |
| ▮ Filled black rectangle | Uploaded file |
| ○ Hollow circle with a small ↗ | Link to a document elsewhere |
| ◆ Blue diamond | Tag |

Lines connect each resource to its tags, so resources that share a tag are two steps apart.

- **Select a resource** to open it (links elsewhere open in a new tab).
- **Select a tag** to filter the whole page (cards and graph) to that tag.
- Every item is reachable with the keyboard (Tab, then Enter or Space). Labels are always shown, with a white outline so lines never run through the text.
- The graph's own **search button** (top right of the panel) filters **only the graph**, leaving the cards as they are. A bar shows "Graph shows N of M resources for '…'" with **Clear**.
- The **graph / list switch** offers a **list view** of the same thing: resources grouped under each tag. It's easier for screen readers, keyboards and anyone who prefers lists.
- The layout is worked out once when the page loads and doesn't animate, which suits people sensitive to motion.

---

## Circle pages and the Commons are one view

Each circle's page (`/stewards/circles/<slug>`) shows the same resources component as its Commons tab: pending approvals, cards, the knowledge graph, search and Add resource. Both read and write the same data, so adding, approving, editing or deleting in one place shows immediately in the other. The circle page adds a **Resources** heading, a **Search** button, and a link to the circle's Commons tab. The circle's optional resources intro (set on its Edit page) still appears above it.

---

## What moved into the Commons

- **Alliance-wide Knowledge Commons items** ("Wellbeing Economy primer", "Circle meeting template", "Festivals as learning labs", and any others on the live site) are now **Central Circle** resources, keeping their author, date and tags.
- **Resources from circle pages** (for example "Central Circle charter draft") are now resources in their own circle's Commons.
- The dashboard's "What's new" feed now shows new Commons resources from your circles.
- Each item is copied only once, and the originals are left untouched in the database.

---

## Visual language and accessibility

The page was designed so that **colour is never the only way to tell things apart**, so it works for people with colour blindness (about 1 in 12 men and 1 in 200 women).

### Principles

1. **Every meaning has a non-colour cue:** an icon (✕ ✓ 🔒 ↗ 📎 🕒), a shape (graph circles, rectangles, diamonds), a position (decline always left, approve always right), a line style (dashed for pending), or text.
2. **Labels without clutter:** icon-only buttons show their name in a tooltip on hover **and** on keyboard focus, and always have a screen-reader name.
3. **Contrast:** normal text is at least 4.5:1 against its background; icons, outlines and control edges are at least 3:1.
4. **Keyboard:** everything works without a mouse, with a visible blue focus ring (3 px).
5. **Touch targets:** buttons are at least 44 × 44 px where possible.
6. **Motion:** respects the "reduce motion" setting; the graph doesn't animate.
7. **Confirm before acting:** approve, decline and delete always ask first.

### Palette

The Commons uses the **Okabe-Ito** palette, a set of colours chosen to stay distinguishable for the common kinds of colour blindness. The values live in `src/styles/tokens.css` (`--oi-*`), and the Commons uses them through `--commons-*` tokens.

| Token | Colour | Used for | Contrast |
| --- | --- | --- | --- |
| `--commons-approve` | `#007a5a` (deeper Okabe-Ito green-blue) | ✓ Approve | White on it: 5.3:1 |
| `--commons-decline` | `#b84f00` (deeper Okabe-Ito red-orange) | ✕ Decline, error messages | White on it / it on white: 5.1:1 |
| `--commons-pending-bg` | `#fdf3dc` (light orange tint) | Pending approval area | Black text: well above 4.5:1 |
| `--commons-pending-edge` | `#946500` (deeper orange) | Dashed pending outline | 4.6:1 on the tint |
| `--commons-topic` / `--oi-blue` | `#0072b2` | Tags, graph tag diamonds, links | 5.2:1 on white |
| `--focus-ring` | `#0072b2` | Keyboard focus ring | 5.2:1 on white |
| `--commons-muted` | `#595959` | Secondary text | 6.4–7:1 |
| `--commons-card-edge` | `#8a8a8a` | Card and control outlines | 3.2–3.4:1 |
| `--commons-panel-bg` | `#f5f5f5` | Panel background | n/a |

The approve and decline colours are deeper than the standard Okabe-Ito values (`#009e73`, `#d55e00`) because the standard ones fall just short of text contrast with white. The page was checked with red–green (deuteranopia and protanopia) simulations and in grayscale. In grayscale the two buttons look the same, but their ✕/✓ shapes and fixed left/right positions still tell them apart.

**To check it yourself:** in Chrome, open DevTools → More tools → Rendering → "Emulate vision deficiencies". Figma plugins such as Stark do the same for designs.

---

## How it's built

*For maintainers. The site is Astro on Cloudflare Workers with a D1 (SQLite) database. All SQL lives in `src/lib/db.ts`.*

### Files

| File | What it does |
| --- | --- |
| `src/pages/stewards/commons.astro` | Commons page: heading, circle tabs, Search / Public site buttons, then the shared view. |
| `src/pages/stewards/circles/[slug].astro` | Circle page; its Resources section is the shared view (`toolbar` mode). |
| `src/pages/stewards/commons/[id].astro` | Single-resource page: read, open/download, edit (with tag picker), delete, approve/decline. |
| `src/components/CircleResources.astro` | **The shared view**: pending, cards, knowledge graph, search / add / confirm pop-ups, and all page scripts (filtering, graph layout via `d3-force`, list view, meeting-notes scan, uploads). |
| `src/components/CommonsCard.astro` | One resource card (badges, tags, approve/decline buttons). |
| `src/components/TagInput.astro` | Tag picker (chips, suggestions, hidden `tags` field). |
| `src/components/CommonsIcon.astro` | Line icons used across the Commons. |
| `src/styles/commons.css` | All Commons styles (tokens only, no raw colours). |
| `src/styles/tokens.css` | Okabe-Ito palette and `--commons-*` tokens. |
| `src/lib/commons.ts` | No-database helpers: built-in resource list, tag parsing, card previews, meeting-notes scanner, allowed upload types, size formatting, circle colours. |
| `src/lib/commons-access.ts` | Shared permission checks for the API routes (member / lead / admin). |
| `src/lib/db.ts` | Commons queries: `listCommonsCircles`, `getCircleRole`, `ensureCoreResources`, `listCommonsResources`, `getCommonsResource`, `getCoreResource`, `addCommonsResource`, `updateCommonsResource`, `deleteCommonsResource`, `reviewCommonsResource`, `commonsSuggestionExists`, `addCommonsFile`, `getCommonsFile`. The dashboard feed reads the Commons too. |

### API routes

All require a signed-in, active steward. Circle access is checked on every call, and people outside a circle get "not found".

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/commons/resources` | `POST` | Add a resource. Multipart form (needed for files) or JSON. Fields: `circleId`, `title`, `kind` (`document` / `file` / `link`), `url`, `summary`, `body`, `tags` (comma-separated), `file`. Returns `{ ok, id, status }`. |
| `/api/commons/resources` | `PATCH` | Edit: `{ id, title, url, summary, body, tags }`. |
| `/api/commons/resources` | `DELETE` | Delete: `{ id }`. Built-in resources return 403. |
| `/api/commons/review` | `POST` | `{ id, decision: "approved" \| "declined" }`. Leads/admins only; 409 if already reviewed. |
| `/api/commons/scan` | `POST` | `{ circleId }`. Scans Meeting Notes; returns `{ found, added, skipped }`. |
| `/api/commons/comments` | `POST` | `{ resourceId, body, mentions: number[] }`. Anyone who can see the item (Roadmap 6.6). A mention counts only if "@Name" appears in the text. Returns `{ ok, id }`. |
| `/api/commons/comments` | `DELETE` | `{ id }`. The comment's author, the circle's named roles or an admin; 403 otherwise. |
| `/api/commons/file/<id>` | `GET` | Download a file. `?download=1` forces download. Sends `nosniff`, `private, no-cache`, and a sandboxing Content-Security-Policy (except PDFs, which need the browser's viewer). |
| `/api/commons` | `POST` | Older alliance route; now adds a resource to the **Central Circle** (members only). |
| `/api/circles/resources` | `POST` | Older circle-page route; now adds a resource to that circle's Commons. |

### Database

Two new migrations. They run automatically on staging and production when the change is deployed.

**`migrations/0023_commons_resources.sql`**

- `commons_resources`: one row per resource or pending suggestion.
  - `circle_id`, `title`, `kind` (`document` | `link`; uploaded files are `document` rows with a `commons_files` row), `url`, `summary`, `body`, `tags` (pipe-separated, `a|b|c`).
  - `core_key`: set on the four built-in resources (`tor_decisions`, `glossary_contacts`, `meeting_notes`, `outputs_archive`); unique per circle.
  - `status`: `pending` | `approved` | `declined` | `merged` (an approved suggestion folded into `update_of_id`).
  - `update_of_id` (target of a suggested addition), `source` (`member` | `meeting_notes` | `system`), `created_by`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at`.
  - Indexes: `(circle_id, status)`, `update_of_id`, `created_by`, and unique `(circle_id, core_key)`.
- Creates the four built-in resources for every existing circle.

**`migrations/0024_commons_files_and_merge.sql`**

- Adds `legacy_source` / `legacy_id` to `commons_resources` (unique together) so copied items are never copied twice.
- `commons_files`: one row per uploaded file (`resource_id`, `file_name`, `content_type`, `size_bytes`, `chunk_count`).
- `commons_file_chunks`: file bytes in pieces of at most 900,000 bytes (`resource_id`, `seq`, `data`).
- Copies `knowledge_items` into the Central Circle, and `circle_resources` into their circles, as approved resources.

**`migrations/0037_commons_structure.sql`** (Roadmap Phase 6a)

- Adds to `commons_resources`: `parent_id` (the folder it sits in; NULL = top level), `is_folder` (1 for folders; the old `kind` CHECK can't take a new value), `visibility` (`circle` | `stewards` | `public`, default `circle`), `pinned_at` / `pinned_by`.
- Indexes: `parent_id`, `(visibility, status)`, `(circle_id, is_folder)`.
- Renames "ToR & Decision Log" to "ToR" (only where it still had that name), adds `decision_log` and `agenda` standard documents for every circle, moves any text in Meeting Notes into an "Earlier meeting notes" document inside it, and turns Meeting Notes into a folder.
- Sample data: `seed/0030_commons_structure.sql` repeats that conversion for the preview's circles and adds a "Reading & references" folder with a "Podcasts" folder inside, an all-stewards item, a Public item (Policy's budget submission) and a pinned item.
- New routes: `POST /api/commons/pin` (pin/unpin; named roles and admins), `GET /api/commons/public` (Public items as JSON, no sign-in), page `/commons/<id>` (Public items, no sign-in). `POST`/`PATCH /api/commons/resources` take `parentId`, `visibility` and `kind: "folder"`; `DELETE` refuses a folder that isn't empty.
- Who can open an item is decided in one place: `canSeeResource` in `src/lib/commons-access.ts`. Types and icons: `resourceType` in `src/lib/commons.ts`.
- Tests: `tests/roadmap-phase6a.spec.ts`.

**`migrations/0038_commons_comments.sql`** (Roadmap Phase 6b)

- `commons_comments`: `resource_id` (deleted with the resource), `user_id`, `body` (plain text, up to 4,000 characters), `created_at`. Indexes: `(resource_id, created_at)`, `user_id`.
- `commons_comment_mentions`: who each comment mentions (`comment_id`, `user_id`). Index: `user_id`.
- Notices use the `notifications` table from Phase 5c (kind `mention`). Component: `src/components/ResourceComments.astro`. Tests: `tests/roadmap-phase6b.spec.ts`.

**Old tables:** `knowledge_items` and `circle_resources` are no longer read or written by the site. They were kept, not deleted, so nothing is lost. Retiring them is an operator decision (see TODO.md).

**Sample data:** `seed/0020_commons_resources.sql` fills the local preview with sample resources, meeting notes containing tagged lines, two pending items, and the same copying of older items.

### Tests

Automated tests (run with `npm run test`; also run by `npm run ship`):

- `tests/commons-notes.spec.ts`: meeting-notes scanner and tag parsing.
- `tests/stewards-platform.spec.ts` (tests starting "commons…"): tabs and built-in resources render; member submissions wait and only leads/admins approve; an item can't be reviewed twice; link addresses are validated; non-members are blocked; built-in resources can't be deleted; scanning twice doesn't duplicate; older items appear in the Commons; circle page and Commons tab match; uploads round-trip, are sandboxed, unsafe types are refused, and outsiders can't download.

Manual checks for staging are listed at the bottom of `TESTS.md`.

---

## Known limitations and follow-ups

| Limitation | Why | Follow-up (in TODO.md) |
| --- | --- | --- |
| Files are capped at 10 MB and stored in the database | Proper file storage (Cloudflare R2) needs operator setup. Storing files in the database uses up its free storage over time. | Move uploads to R2 once the bucket exists, then raise the limit. |
| "From meeting notes" only understands lines starting with the keywords above | Reading free-form notes needs an AI service connected to the site (operator setup). | Add an AI binding so the scan can summarise free-form notes. |
| PDF and Office file contents aren't searchable | Extracting text from them isn't set up. | Possible later improvement. |
| An uploaded file can't be replaced in place | Kept simple for the first version. | Add a new resource and delete the old one. |
| The graph and search only cover the current circle | Each tab is one circle's space. | Possible later "search all my circles". |
| `knowledge_items` and `circle_resources` tables still exist, unused | Kept so nothing was lost during the move. | Operator can retire them. |
