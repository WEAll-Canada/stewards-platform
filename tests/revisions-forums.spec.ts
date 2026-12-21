import "./sample-data";
import { expect, test } from "@playwright/test";

// Forums rework (client revisions, 2026-12-21; migration 0055_forum_sections.sql):
// - One forum section per circle, plus one Alliance-wide section. No "Other circles" list.
// - Any member of a circle starts threads in its section; each thread is public (every steward can
//   read and reply) or private (circle members and admins only). Stewards outside the circle can
//   open the section and its public threads and reply, but can't start threads there.
// - Notices: on by default for the circle's members, the starter and anyone who posted; each person
//   turns a thread on or off. @mentions always notify. Mentioning someone who can't read a private
//   thread asks the writer to confirm first.
// - Every circle gets "General" (public) and "Circle chat" (private).
// - Moderators: circle leads in their own section, admins everywhere.
//
// Sample data: section 1 Alliance-wide, section 2 Knowledge Building (thread 2 private), section 3
// Policy (thread 3 public). Knowledge Building: Noah (103) Leader, Alex (3) and Maya (100) plain
// members. Jonas (109) isn't in Knowledge Building. Rina (106) leads Policy.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.21.${process.pid % 250}.${++visitor}` });

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const getPage = (request: any, cookie: string, path: string) => request.get(path, { headers: { cookie }, maxRedirects: 0 });
const text = async (request: any, cookie: string, path: string) => (await getPage(request, cookie, path)).text();
const forums = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/forums", { headers: json(cookie), data });
const stamp = Date.now();
const KNOWLEDGE_BUILDING = 2;
const POLICY = 3;

test("A steward outside a circle sees its section and public threads, not private ones, and can't start a thread there", async ({ request }) => {
  const jonas = await login(request, "jonas@demo.weall.local");
  const section = await getPage(request, jonas, "/stewards/forums/2");
  expect(section.status()).toBe(200);
  const html = await section.text();
  expect(html).toContain("Knowledge Building");
  expect(html).not.toContain("Reading list for March"); // private thread 2
  expect(html).toContain("data-not-member-note");
  expect(html).not.toContain("data-open-thread-form");

  // A public thread in Knowledge Building, started by a member…
  const alex = await login(request, "alex@weallcanada.local");
  const started = await forums(request, alex, {
    action: "create_thread",
    circleId: KNOWLEDGE_BUILDING,
    title: `Open question ${stamp}`,
    html: "<p>Anyone welcome</p>",
    visibility: "public",
  });
  expect(started.status()).toBe(200);
  const publicId = (await started.json()).id;
  // …shows to Jonas, who can reply to it.
  expect(await text(request, jonas, "/stewards/forums/2")).toContain(`Open question ${stamp}`);
  expect((await forums(request, jonas, { action: "reply", threadId: publicId, html: "<p>Hello from outside</p>" })).status()).toBe(200);

  // The private thread stays closed to him.
  expect((await getPage(request, jonas, "/stewards/forums/thread/2")).status()).toBe(404);
  expect((await forums(request, jonas, { action: "reply", threadId: 2, html: "<p>Hi</p>" })).status()).toBe(404);

  // He can't start a thread in a circle he isn't in, public or private.
  for (const visibility of ["public", "private"]) {
    expect((await forums(request, jonas, { action: "create_thread", circleId: KNOWLEDGE_BUILDING, title: "Nope", html: "<p>x</p>", visibility })).status()).toBe(403);
    expect((await forums(request, jonas, { action: "create_thread", forumId: 2, title: "Nope", html: "<p>x</p>", visibility })).status()).toBe(403);
  }
  // Anyone can start one in the Alliance-wide section.
  expect((await forums(request, jonas, { action: "create_thread", circleId: null, title: `Alliance hello ${stamp}`, html: "<p>Hi all</p>" })).status()).toBe(200);

  // The Forums page lists Alliance-wide and his own circles only (no "Other circles").
  const index = await text(request, jonas, "/stewards/forums");
  expect(index).toContain("Alliance-wide");
  expect(index).toContain(`Alliance hello ${stamp}`);
  expect(index).not.toContain('data-forum-section="2"');
  expect(index).not.toContain("Other circles");
});

test("A member starts a private thread; only members (and admins) can open it", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const res = await forums(request, maya, {
    action: "create_thread",
    forumId: 2,
    title: `Members only ${stamp}`,
    html: "<p>Just us</p>",
    visibility: "private",
  });
  expect(res.status()).toBe(200);
  const id = (await res.json()).id;

  const alex = await login(request, "alex@weallcanada.local");
  const thread = await text(request, alex, `/stewards/forums/thread/${id}`);
  expect(thread).toContain("Just us");
  expect(thread).toContain('data-thread-visibility="private"');
  expect(await text(request, alex, "/stewards/forums/2")).toContain(`Members only ${stamp}`);

  const jonas = await login(request, "jonas@demo.weall.local");
  expect((await getPage(request, jonas, `/stewards/forums/thread/${id}`)).status()).toBe(404);
  expect(await text(request, jonas, "/stewards/forums/2")).not.toContain(`Members only ${stamp}`);

  const admin = await login(request, "admin@weallcanada.local");
  expect((await getPage(request, admin, `/stewards/forums/thread/${id}`)).status()).toBe(200);

  // Only the starter (or a moderator) can make it public; then everyone sees it.
  expect((await forums(request, alex, { action: "update_thread", threadId: id, visibility: "public" })).status()).toBe(403);
  expect((await forums(request, maya, { action: "update_thread", threadId: id, visibility: "public" })).status()).toBe(200);
  expect((await getPage(request, jonas, `/stewards/forums/thread/${id}`)).status()).toBe(200);
});

test("A new circle gets the General (public) and Circle chat (private) starter threads", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const made = await request.post("/api/circles/create", {
    headers: json(admin),
    data: { name: `Forum Starter Circle ${stamp}`, description: "", colorToken: "rose", leadUserIds: [3] },
  });
  expect(made.status()).toBe(200);
  const circleId = (await made.json()).id;

  // Alex leads it, so its section is on his Forums page with both starter threads.
  const alex = await login(request, "alex@weallcanada.local");
  const index = await text(request, alex, "/stewards/forums");
  const start = index.indexOf(`data-forum-section="${circleId}"`);
  expect(start).toBeGreaterThan(-1);
  const block = index.slice(start, index.indexOf("</section>", start));
  expect(block).toContain(">General</a>");
  expect(block).toContain(">Circle chat</a>");
  expect(block).toContain("data-private-thread"); // Circle chat is private
  const sectionId = Number(block.match(/href="\/stewards\/forums\/(\d+)"/)?.[1]);
  expect(sectionId).toBeGreaterThan(0);

  // Jonas (not a member) sees General but not Circle chat.
  const jonas = await login(request, "jonas@demo.weall.local");
  const theirs = await text(request, jonas, `/stewards/forums/${sectionId}`);
  expect(theirs).toContain(">General</a>");
  expect(theirs).not.toContain(">Circle chat</a>");
});

test("Each person can turn notifications for a thread off and on", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const maya = await login(request, "maya@demo.weall.local");
  const started = await forums(request, alex, { action: "create_thread", forumId: 2, title: `Quiet please ${stamp}`, html: "<p>Start</p>" });
  const threadId = (await started.json()).id;

  // Maya is a member of Knowledge Building, so she hears about the new thread by default.
  const before = await text(request, maya, "/stewards/dashboard");
  expect(before).toContain(`started “Quiet please ${stamp}”`);
  expect(await text(request, maya, `/stewards/forums/thread/${threadId}`)).toContain('data-thread-subscribe="off"');

  // She turns it off: Alex's reply doesn't reach her.
  expect((await forums(request, maya, { action: "subscribe", threadId, on: false })).status()).toBe(200);
  expect(await text(request, maya, `/stewards/forums/thread/${threadId}`)).toContain('data-thread-subscribe="on"');
  await forums(request, alex, { action: "reply", threadId, html: `<p>First follow-up ${stamp}</p>` });
  expect(await text(request, maya, "/stewards/dashboard")).not.toContain(`replied in “Quiet please ${stamp}”`);

  // Back on: the next reply reaches her.
  expect((await forums(request, maya, { action: "subscribe", threadId, on: true })).status()).toBe(200);
  await forums(request, alex, { action: "reply", threadId, html: `<p>Second follow-up ${stamp}</p>` });
  expect(await text(request, maya, "/stewards/dashboard")).toContain(`replied in “Quiet please ${stamp}”`);
});

test("@mentions notify the person mentioned", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const started = await forums(request, alex, { action: "create_thread", circleId: null, title: `Mention test ${stamp}`, html: "<p>Hi</p>" });
  const threadId = (await started.json()).id;
  const reply = await forums(request, alex, { action: "reply", threadId, html: "<p>What do you think, @Jonas Berg?</p>", mentions: [109] });
  expect(reply.status()).toBe(200);
  const jonas = await login(request, "jonas@demo.weall.local");
  expect(await text(request, jonas, "/stewards/dashboard")).toContain(`mentioned you in “Mention test ${stamp}”`);
  // A picked person whose "@Name" isn't in the text isn't notified.
  const maya = await login(request, "maya@demo.weall.local");
  await forums(request, alex, { action: "reply", threadId, html: `<p>No mention here ${stamp}</p>`, mentions: [100] });
  expect(await text(request, maya, "/stewards/dashboard")).not.toContain(`mentioned you in “Mention test ${stamp}”`);
});

test("Mentioning someone who can't see a private thread warns first", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  // The mention box on a thread lists people to pick.
  expect(await text(request, alex, "/stewards/forums/thread/2")).toContain("data-mention-pick");
  const html = `<p>Looping in @Jonas Berg ${stamp}</p>`;

  const warned = await forums(request, alex, { action: "reply", threadId: 2, html, mentions: [109] });
  expect(warned.status()).toBe(409);
  const body = await warned.json();
  expect(body.needsConfirm).toBe(true);
  expect(body.outsiders).toContain("Jonas Berg");
  // Nothing was posted yet.
  expect(await text(request, alex, "/stewards/forums/thread/2")).not.toContain(`Looping in`);

  // Posting anyway works; Jonas gets a notice without the thread's title.
  expect((await forums(request, alex, { action: "reply", threadId: 2, html, mentions: [109], confirmMentions: true })).status()).toBe(200);
  const jonas = await login(request, "jonas@demo.weall.local");
  expect(await text(request, jonas, "/stewards/dashboard")).toContain("mentioned you in a private Knowledge Building thread you can");

  // Mentioning a member in a private thread needs no warning.
  expect((await forums(request, alex, { action: "reply", threadId: 2, html: `<p>@Maya Chen ${stamp}</p>`, mentions: [100] })).status()).toBe(200);
});

test("A circle lead can delete a thread in their own section but not in another circle's", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const mine = (await (await forums(request, maya, { action: "create_thread", forumId: 2, title: `Delete me ${stamp}`, html: "<p>x</p>" })).json()).id;
  const rina = await login(request, "rina@demo.weall.local");
  const policy = await forums(request, rina, { action: "create_thread", circleId: POLICY, title: `Policy keep ${stamp}`, html: "<p>y</p>" });
  expect(policy.status()).toBe(200);
  const theirs = (await policy.json()).id;

  // A plain member can't delete.
  const alex = await login(request, "alex@weallcanada.local");
  expect((await forums(request, alex, { action: "delete_thread", threadId: mine })).status()).toBe(403);

  const noah = await login(request, "noah@demo.weall.local");
  expect(await text(request, noah, `/stewards/forums/thread/${mine}`)).toContain("data-thread-delete");
  expect((await forums(request, noah, { action: "delete_thread", threadId: mine })).status()).toBe(200);
  expect((await getPage(request, noah, `/stewards/forums/thread/${mine}`)).status()).toBe(404);

  // Noah doesn't lead Policy.
  expect(await text(request, noah, `/stewards/forums/thread/${theirs}`)).not.toContain("data-thread-delete");
  expect((await forums(request, noah, { action: "delete_thread", threadId: theirs })).status()).toBe(403);
  // Admins moderate everywhere.
  const admin = await login(request, "admin@weallcanada.local");
  expect((await forums(request, admin, { action: "hide_thread", threadId: theirs })).status()).toBe(200);
  expect((await forums(request, admin, { action: "unhide_thread", threadId: theirs })).status()).toBe(200);
});
