import "./sample-data";
import { expect, test } from "@playwright/test";
import { CORE_RESOURCES, folderTrail, insideFolder, parseTags, resourceType, scanMeetingNotes, uploadTypeFor } from "../src/lib/commons";

// Roadmap Phase 6a (src/docs/ROADMAP.md): folders (6.1), privacy levels (6.2), standard documents
// (6.3), pinning and sorting (6.4), types read automatically and unlimited topic tags (6.5).
// Decisions: Q6.1 (folders inside folders), Q6.2 (any member makes folders; members' wait for
// approval), Q6.3 (Public = readable without signing in), Q6.4 (ToR / Decision Log / Agenda split,
// Meeting Notes is a folder holding the templates), Q6.5 (no type list; topic tags unlimited),
// Q6.6 (every steward gets Central's tab, but only its shared items).
//
// Sample data: Policy (id 3); Owen (107) is a plain Policy member and not in Central; Jonas (109)
// is only in Liberating Tools; Alex (3) is a plain member of Central and Knowledge Building (2).

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.6.${process.pid % 250}.${++visitor}` });
const POLICY = 3;
const KNOWLEDGE_BUILDING = 2;

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const stamp = Date.now();

// ---------- Helpers that don't need the site running ----------

test("6.5: the type and icon are read from the file or link, no choosing needed", () => {
  const t = (r: Parameters<typeof resourceType>[0]) => resourceType(r).label;
  expect(t({ kind: "link", url: "https://docs.google.com/document/d/abc/edit" })).toBe("Google Doc");
  expect(t({ kind: "link", url: "https://docs.google.com/spreadsheets/d/abc" })).toBe("Google Sheet");
  expect(t({ kind: "link", url: "https://docs.google.com/presentation/d/abc" })).toBe("Google Slides");
  expect(t({ kind: "link", url: "https://www.youtube.com/watch?v=abc" })).toBe("Video");
  expect(t({ kind: "link", url: "https://open.spotify.com/episode/abc" })).toBe("Podcast");
  expect(t({ kind: "link", url: "https://openlibrary.org/works/OL1W" })).toBe("Book");
  expect(t({ kind: "link", url: "https://example.org/report.pdf" })).toBe("PDF");
  expect(t({ kind: "link", url: "https://example.org/about" })).toBe("Link");
  expect(t({ kind: "document", file_name: "minutes.docx" })).toBe("Word document");
  expect(t({ kind: "document", file_name: "talk.mp3" })).toBe("Audio");
  expect(t({ kind: "document", file_name: "people.vcf" })).toBe("Contact card");
  expect(t({ kind: "document", is_folder: 1 })).toBe("Folder");
  expect(t({ kind: "document", in_meeting_notes: true })).toBe("Meeting notes");
  expect(t({ kind: "document" })).toBe("Document");
});

test("6.5: any document or media file can be uploaded; programs and web pages can't", () => {
  expect(uploadTypeFor("song.mp3")?.type).toBe("audio/mpeg");
  expect(uploadTypeFor("book.epub")?.label).toBe("E-book");
  expect(uploadTypeFor("plan.xyz")?.type).toBe("application/octet-stream");
  expect(uploadTypeFor("page.html")).toBeNull();
  expect(uploadTypeFor("setup.exe")).toBeNull();
  expect(uploadTypeFor("run.sh")).toBeNull();
});

test("Q6.5: topic tags have no limit", () => {
  const many = Array.from({ length: 30 }, (_, i) => `topic ${i}`).join(", ");
  expect(parseTags(many)).toHaveLength(30);
});

test("6.3: standard documents are ToR, Agenda, Decision Log, Meeting Notes (a folder) and the rest", () => {
  expect(CORE_RESOURCES.map((c) => c.title)).toEqual([
    "ToR",
    "Agenda",
    "Decision Log",
    "Meeting Notes",
    "Glossary & Contacts",
    "Outputs Archive",
  ]);
  expect(CORE_RESOURCES.find((c) => c.key === "meeting_notes")?.folder).toBe(true);
  // Decisions in meeting notes now go to the Decision Log.
  expect(scanMeetingNotes("Decision: Meet monthly")[0]).toMatchObject({ target: "decision_log" });
});

test("6.1: folder helpers find what's inside a folder and the trail down to it", () => {
  const rows = [
    { id: 1, parent_id: null, is_folder: 1, title: "A" },
    { id: 2, parent_id: 1, is_folder: 1, title: "B" },
    { id: 3, parent_id: 2, is_folder: 0, title: "doc" },
    { id: 4, parent_id: null, is_folder: 0, title: "other" },
  ];
  expect([...insideFolder(rows, 1)].sort()).toEqual([2, 3]);
  expect(folderTrail(rows, 2).map((f) => f.title)).toEqual(["A", "B"]);
});

// ---------- Folders ----------

let outer = 0;
let inner = 0;
let doc = 0;

test("6.1 / Q6.1: folders can hold folders, shown with a breadcrumb trail", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const a = await request.post("/api/commons/resources", {
    headers: json(admin),
    data: { circleId: POLICY, kind: "folder", title: `Budget work ${stamp}`, summary: "Everything about budgets" },
  });
  expect(a.status()).toBe(200);
  outer = (await a.json()).id;
  const b = await request.post("/api/commons/resources", {
    headers: json(admin),
    data: { circleId: POLICY, kind: "folder", title: `Drafts ${stamp}`, parentId: outer },
  });
  expect(b.status()).toBe(200);
  inner = (await b.json()).id;
  const c = await request.post("/api/commons/resources", {
    headers: json(admin),
    data: { circleId: POLICY, kind: "link", title: `Draft budget ${stamp}`, url: "https://docs.google.com/document/d/x", parentId: inner },
  });
  expect(c.status()).toBe(200);
  doc = (await c.json()).id;

  const html = await (await request.get(`/stewards/commons?circle=policy&folder=${inner}`, { headers: { cookie: admin } })).text();
  expect(html).toContain('aria-label="Folders"');
  expect(html).toContain(`Budget work ${stamp}`);
  expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>[\\s\\S]*?Drafts ${stamp}`));
  // The item in this folder is shown; the folder card says Google Doc for the link inside.
  expect(html).toMatch(new RegExp(`data-resource-card="${doc}"[^>]*data-here="1"`));
  expect(html).toContain("Google Doc");

  // The same folders on the circle's own page.
  const circlePage = await (await request.get(`/stewards/circles/policy?folder=${outer}`, { headers: { cookie: admin } })).text();
  expect(circlePage).toContain(`/stewards/circles/policy?folder=${inner}#resources`);
});

test("6.1: a folder can't go inside itself, and a folder with things in it can't be deleted", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const loop = await request.patch("/api/commons/resources", {
    headers: json(admin),
    data: { id: outer, title: `Budget work ${stamp}`, parentId: inner },
  });
  expect(loop.status()).toBe(400);
  const notEmpty = await request.delete("/api/commons/resources", { headers: json(admin), data: { id: outer } });
  expect(notEmpty.status()).toBe(409);

  // Move the document to the top level, then the empty inner folder can be deleted.
  const moved = await request.patch("/api/commons/resources", {
    headers: json(admin),
    data: { id: doc, title: `Draft budget ${stamp}`, url: "https://docs.google.com/document/d/x", parentId: "" },
  });
  expect(moved.status()).toBe(200);
  const del = await request.delete("/api/commons/resources", { headers: json(admin), data: { id: inner } });
  expect(del.status()).toBe(200);
});

test("Q6.2: a plain member's new folder waits for approval", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/commons/resources", {
    headers: json(alex),
    data: { circleId: KNOWLEDGE_BUILDING, kind: "folder", title: `Alex folder ${stamp}` },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).status).toBe("pending");
  // Someone outside the circle can't add a folder to it.
  const jonas = await login(request, "jonas@demo.weall.local");
  const outsider = await request.post("/api/commons/resources", {
    headers: json(jonas),
    data: { circleId: POLICY, kind: "folder", title: "Not mine" },
  });
  expect(outsider.status()).toBe(404);
});

// ---------- Privacy ----------

let sharedId = 0;
let circleOnlyId = 0;
let publicId = 0;

test("6.2: privacy is chosen when adding; circle-only items stay with the circle", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const add = async (title: string, visibility: string) => {
    const res = await request.post("/api/commons/resources", {
      headers: json(admin),
      data: { circleId: POLICY, kind: "document", title, body: "Text", visibility },
    });
    expect(res.status()).toBe(200);
    return (await res.json()).id as number;
  };
  sharedId = await add(`Shared with stewards ${stamp}`, "stewards");
  circleOnlyId = await add(`Policy only ${stamp}`, "circle");
  publicId = await add(`Public output ${stamp}`, "public");

  // Jonas isn't in Policy: he can open the all-stewards item, not the circle-only one.
  const jonas = await login(request, "jonas@demo.weall.local");
  expect((await request.get(`/stewards/commons/${sharedId}`, { headers: { cookie: jonas } })).status()).toBe(200);
  expect((await request.get(`/stewards/commons/${circleOnlyId}`, { headers: { cookie: jonas } })).status()).toBe(404);

  // Policy's page shows him only what it shares, and no way to add.
  const page = await (await request.get("/stewards/circles/policy", { headers: { cookie: jonas } })).text();
  expect(page).toContain(`Shared with stewards ${stamp}`);
  expect(page).not.toContain(`Policy only ${stamp}`);
  expect(page).not.toContain("data-add-form");
});

test("6.2 / Q6.6: Central's tab shows every steward the items circles share, tagged with the circle", async ({ request }) => {
  const owen = await login(request, "owen@demo.weall.local");
  const html = await (await request.get("/stewards/commons?circle=central", { headers: { cookie: owen } })).text();
  expect(html).toContain("Shared by other circles");
  expect(html).toContain(`Shared with stewards ${stamp}`);
  expect(html).toContain(`Public output ${stamp}`);
  expect(html).not.toContain(`Policy only ${stamp}`);
  // Owen isn't in Central: no Central circle-only items, and he can't add there.
  expect(html).not.toContain("Earlier meeting notes");
  expect(html).not.toContain("data-add-form");
  const add = await request.post("/api/commons/resources", {
    headers: json(owen),
    data: { circleId: 1, kind: "document", title: "Sneaky", body: "x" },
  });
  expect(add.status()).toBe(404);
});

// A fresh browser context with no cookies: truly signed out.
async function signedOut(playwright: any, baseURL: string | undefined) {
  return playwright.request.newContext({ baseURL });
}

test("Q6.3: Public items have a public link that works without signing in", async ({ playwright, baseURL }) => {
  const anon = await signedOut(playwright, baseURL);
  const pub = await anon.get(`/commons/${publicId}`);
  expect(pub.status()).toBe(200);
  expect(await pub.text()).toContain(`Public output ${stamp}`);
  expect((await anon.get(`/commons/${sharedId}`)).status()).toBe(404);
  expect((await anon.get(`/commons/${circleOnlyId}`)).status()).toBe(404);
  expect([302, 401, 404]).toContain((await anon.get(`/stewards/commons/${publicId}`, { maxRedirects: 0 })).status());

  const list = await (await anon.get("/api/commons/public")).json();
  const titles = list.items.map((i: { title: string }) => i.title);
  expect(titles).toContain(`Public output ${stamp}`);
  expect(titles).not.toContain(`Shared with stewards ${stamp}`);
});

test("Q6.3: a Public file downloads without signing in; a circle-only file doesn't", async ({ request, playwright, baseURL }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const upload = async (visibility: string) => {
    const res = await request.post("/api/commons/resources", {
      headers: { cookie: admin, ...asVisitor() },
      multipart: {
        circleId: String(POLICY),
        kind: "file",
        title: `Poster ${visibility} ${stamp}`,
        visibility,
        file: { name: "poster.txt", mimeType: "text/plain", buffer: Buffer.from("Wellbeing poster") },
      },
    });
    expect(res.status()).toBe(200);
    return (await res.json()).id as number;
  };
  const open = await upload("public");
  const closed = await upload("circle");
  const anon = await signedOut(playwright, baseURL);
  const got = await anon.get(`/api/commons/file/${open}`);
  expect(got.status()).toBe(200);
  expect(await got.text()).toBe("Wellbeing poster");
  expect([401, 404]).toContain((await anon.get(`/api/commons/file/${closed}`)).status());
});

// ---------- Pinning ----------

test("6.4: named roles and admins pin items to the top; plain members can't", async ({ request }) => {
  const owen = await login(request, "owen@demo.weall.local");
  const denied = await request.post("/api/commons/pin", { headers: json(owen), data: { id: sharedId, pinned: true } });
  expect(denied.status()).toBe(403);

  const admin = await login(request, "admin@weallcanada.local");
  const pinned = await request.post("/api/commons/pin", { headers: json(admin), data: { id: sharedId, pinned: true } });
  expect(pinned.status()).toBe(200);
  const html = await (await request.get("/stewards/commons?circle=policy", { headers: { cookie: admin } })).text();
  expect(html).toMatch(new RegExp(`data-resource-card="${sharedId}"[^>]*data-pinned="20`));
  expect(html).toContain('data-sort');
  const unpinned = await request.post("/api/commons/pin", { headers: json(admin), data: { id: sharedId, pinned: false } });
  expect(unpinned.status()).toBe(200);
});

// ---------- Standard documents and meeting notes ----------

test("6.3 / Q6.4: every circle has ToR, Agenda and Decision Log, and Meeting Notes is a folder with the templates", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const html = await (await request.get("/stewards/commons?circle=policy", { headers: { cookie: admin } })).text();
  for (const title of ["ToR", "Agenda", "Decision Log", "Meeting Notes"]) {
    expect(html).toMatch(new RegExp(`class="card__link"[^>]*>\\s*${title}\\s*<`));
  }
  const folder = html.match(/href="\/stewards\/commons\?circle=policy&(?:amp;)?folder=(\d+)"[^>]*>\s*Meeting Notes/);
  expect(folder).toBeTruthy();
  const inside = await (await request.get(`/stewards/commons?circle=policy&folder=${folder![1]}`, { headers: { cookie: admin } })).text();
  expect(inside).toContain("Meeting notes templates");

  // A document in the folder counts as meeting notes: its "Decision:" lines go to the Decision Log.
  const notes = await request.post("/api/commons/resources", {
    headers: json(admin),
    data: { circleId: POLICY, kind: "document", title: `Notes ${stamp}`, body: `Decision: Review budgets quarterly ${stamp}`, parentId: Number(folder![1]) },
  });
  expect(notes.status()).toBe(200);
  const notesPage = await (await request.get(`/stewards/commons/${(await notes.json()).id}`, { headers: { cookie: admin } })).text();
  expect(notesPage).toContain("Meeting notes");
  expect(notesPage).toContain("Save these notes as a template");
  const scan = await request.post("/api/commons/scan", { headers: json(admin), data: { circleId: POLICY } });
  expect((await scan.json()).added).toBeGreaterThan(0);
  const after = await (await request.get("/stewards/commons?circle=policy", { headers: { cookie: admin } })).text();
  expect(after).toContain("Update: Decision Log");
});
