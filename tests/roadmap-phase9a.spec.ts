import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 9a (src/docs/ROADMAP.md): forums (9.1), Commons items connected to a forum (9.2)
// and outside group chat links (9.6).
// Decisions: Q9.1 (admins create forums for the whole alliance or any circle; any circle member
// creates forums for their circle; the circle's named roles and admins hide posts), Q9.2 (circle
// members only, or all stewards).
//
// Sample data (seed/0034_forums.sql): forum 1 whole alliance; forum 2 Knowledge Building, members
// only, made by Noah (Leader), with Leo's post 6 hidden by Noah; forum 3 Policy, all stewards.
// Knowledge Building: Noah (103) Leader, Amara (104) Delegate, Leo (105) Secretary; Alex (3) and
// Maya (100) plain members.
// Jonas (109) isn't in Knowledge Building. Commons item 1001 is connected to forum 1.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.9.${process.pid % 250}.${++visitor}` });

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
const forums = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/forums", { headers: json(cookie), data });
const stamp = Date.now();
/** The forum Alex (a plain member) makes in the Q9.1 test. */
let alexForumId = 0;

test("9.1: Forums tab under Connect lists only the boards each steward can open (Q9.2)", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const page = await (await getPage(request, alex, "/stewards/forums")).text();
  expect(page).toContain('id="tab-forums"');
  expect(page).toContain("Alliance commons");
  expect(page).toContain("Spring learning series");
  expect(page).toContain("Federal budget consultation");

  const jonas = await login(request, "jonas@demo.weall.local");
  const theirs = await (await getPage(request, jonas, "/stewards/forums")).text();
  expect(theirs).toContain("Alliance commons");
  expect(theirs).toContain("Federal budget consultation");
  expect(theirs).not.toContain("Spring learning series");
  expect((await getPage(request, jonas, "/stewards/forums/2")).status()).toBe(404);
  expect((await getPage(request, jonas, "/stewards/forums/thread/2")).status()).toBe(404);
  expect((await forums(request, jonas, { action: "reply", threadId: 2, html: "<p>Hi</p>" })).status()).toBe(404);
});

test("Q9.1: who can create forums", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  // A plain member can make one for their own circle…
  const ok = await forums(request, alex, {
    action: "create_forum",
    circleId: 2,
    title: `Book club ${stamp}`,
    description: "Monthly reads",
    visibility: "circle",
  });
  expect(ok.status()).toBe(200);
  const { id } = await ok.json();
  alexForumId = id;
  const board = await (await getPage(request, alex, `/stewards/forums/${id}`)).text();
  expect(board).toContain(`Book club ${stamp}`);
  expect(board).toContain("Circle members only");
  // …and it shows in the circle page's Forum section.
  expect(await (await getPage(request, alex, "/stewards/circles/knowledge-building")).text()).toContain(`Book club ${stamp}`);

  // …but not for a circle they're not in, nor for the whole alliance.
  expect((await forums(request, alex, { action: "create_forum", circleId: 3, title: "Nope", visibility: "stewards" })).status()).toBe(403);
  expect((await forums(request, alex, { action: "create_forum", circleId: null, title: "Nope", visibility: "stewards" })).status()).toBe(403);

  // Admins can make one for the whole alliance; it's always for all stewards.
  const admin = await login(request, "admin@weallcanada.local");
  const res = await forums(request, admin, { action: "create_forum", circleId: null, title: `Alliance news ${stamp}`, visibility: "circle" });
  expect(res.status()).toBe(200);
  const jonas = await login(request, "jonas@demo.weall.local");
  expect(await (await getPage(request, jonas, "/stewards/forums")).text()).toContain(`Alliance news ${stamp}`);
});

test("9.1: start a thread, reply, edit your own post; repliers get a bell notice", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const started = await forums(request, maya, { action: "create_thread", forumId: 2, title: `Venue ideas ${stamp}`, html: "<p>Library?</p><script>x()</script>" });
  expect(started.status()).toBe(200);
  const threadId = (await started.json()).id;

  const alex = await login(request, "alex@weallcanada.local");
  const reply = await forums(request, alex, { action: "reply", threadId, html: `<p onclick="x()">The community hall ${stamp}</p>` });
  expect(reply.status()).toBe(200);
  const postId = (await reply.json()).id;

  const thread = await (await getPage(request, alex, `/stewards/forums/thread/${threadId}`)).text();
  expect(thread).toContain("Library?");
  expect(thread).toContain(`The community hall ${stamp}`);
  expect(thread).not.toContain("<script>x()");
  expect(thread).not.toContain('onclick="x()"');

  // Maya started the thread, so she hears about Alex's reply.
  const bell = await (await getPage(request, maya, "/stewards/dashboard")).text();
  // (Not checking Alex's name: another test file renames him for a moment while tests run side by side.)
  expect(bell).toContain(`replied in “Venue ideas ${stamp}”`);

  // Only the author edits a post.
  expect((await forums(request, maya, { action: "edit_post", postId, html: "<p>Changed</p>" })).status()).toBe(403);
  expect((await forums(request, alex, { action: "edit_post", postId, html: `<p>The town hall ${stamp}</p>` })).status()).toBe(200);
  expect(await (await getPage(request, alex, `/stewards/forums/thread/${threadId}`)).text()).toContain(`The town hall ${stamp}`);

  // Empty messages are refused.
  expect((await forums(request, alex, { action: "reply", threadId, html: "<p> </p>" })).status()).toBe(400);
});

test("Q9.1: named roles and admins hide posts; others see 'hidden by a moderator'", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const asMember = await (await getPage(request, alex, "/stewards/forums/thread/2")).text();
  expect(asMember).toContain("This post was hidden by a moderator.");
  expect(asMember).not.toContain("Off-topic post moved elsewhere.");
  expect(asMember).not.toContain('data-hide-post="');
  // A plain member can't hide posts, not even in a forum they made (they can still edit its details).
  expect((await forums(request, alex, { action: "hide_post", postId: 5 })).status()).toBe(403);
  const started = await forums(request, alex, { action: "create_thread", forumId: alexForumId, title: "First read", html: "<p>Ideas?</p>" });
  const threadId = (await started.json()).id;
  const maya = await login(request, "maya@demo.weall.local");
  const reply = await (await forums(request, maya, { action: "reply", threadId, html: "<p>Braiding Sweetgrass</p>" })).json();
  expect((await forums(request, alex, { action: "hide_post", postId: reply.id })).status()).toBe(403);
  expect((await forums(request, alex, { action: "update_forum", id: alexForumId, title: `Book club ${stamp}`, description: "Renamed", visibility: "stewards" })).status()).toBe(200);

  // The author still sees their own hidden post.
  const leo = await login(request, "leo@demo.weall.local");
  expect(await (await getPage(request, leo, "/stewards/forums/thread/2")).text()).toContain("Off-topic post moved elsewhere.");

  // The Leader can hide and unhide, also in a forum a member made.
  const noah = await login(request, "noah@demo.weall.local");
  expect((await forums(request, noah, { action: "hide_post", postId: 5 })).status()).toBe(200);
  expect(await (await getPage(request, alex, "/stewards/forums/thread/2")).text()).not.toContain("Could we add something on Indigenous economics?");
  expect((await forums(request, noah, { action: "unhide_post", postId: 5 })).status()).toBe(200);
  expect(await (await getPage(request, alex, "/stewards/forums/thread/2")).text()).toContain("Could we add something on Indigenous economics?");
  expect((await forums(request, noah, { action: "hide_post", postId: reply.id })).status()).toBe(200);

  // Moderators of one circle can't moderate another circle's forum.
  expect((await forums(request, noah, { action: "hide_post", postId: 8 })).status()).toBe(403);
});

test("9.6: outside chat links: https only, managed by the right people, circle links for members only", async ({ request }) => {
  // A plain member who didn't make forum 2 can't change its links or the circle's.
  const maya = await login(request, "maya@demo.weall.local");
  expect((await forums(request, maya, { action: "add_chat_link", forumId: 2, url: "https://chat.whatsapp.com/x" })).status()).toBe(403);
  expect((await forums(request, maya, { action: "add_chat_link", circleId: 2, url: "https://chat.whatsapp.com/x" })).status()).toBe(403);

  const noah = await login(request, "noah@demo.weall.local");
  expect((await forums(request, noah, { action: "add_chat_link", forumId: 2, url: "javascript:alert(1)" })).status()).toBe(400);
  const added = await forums(request, noah, { action: "add_chat_link", forumId: 2, url: `https://signal.group/#test-${stamp}` });
  expect(added.status()).toBe(200);
  const board = await (await getPage(request, noah, "/stewards/forums/2")).text();
  expect(board).toContain(`https://signal.group/#test-${stamp}`);
  expect(board).toContain("Signal");
  expect((await forums(request, maya, { action: "remove_chat_link", id: (await added.json()).id })).status()).toBe(403);
  expect((await forums(request, noah, { action: "remove_chat_link", id: (await added.json()).id })).status()).toBe(200);

  // Circle chat links show to members, not to other stewards.
  expect(await (await getPage(request, noah, "/stewards/circles/knowledge-building")).text()).toContain("signal.group/#example-knowledge-building");
  const jonas = await login(request, "jonas@demo.weall.local");
  expect(await (await getPage(request, jonas, "/stewards/circles/knowledge-building")).text()).not.toContain("signal.group/#example-knowledge-building");
});

test("9.2: a Commons item connected to a forum shows a Discussion link; editors can connect it", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const item = await (await getPage(request, alex, "/stewards/commons/1001")).text();
  expect(item).toContain("data-discussion-link");
  expect(item).toMatch(/data-connected-forum="f:1"[\s\S]*?<a href="\/stewards\/forums\/1">Alliance commons<\/a>/);
  expect(item).not.toContain("Coming soon");

  // Jonas isn't in Central Circle, so he can't connect its items to a forum.
  const jonas = await login(request, "jonas@demo.weall.local");
  expect((await forums(request, jonas, { action: "disconnect_resource", resourceId: 1001, forumId: 1 })).status()).not.toBe(200);
  // Only the item's circle's forums (or the whole alliance's) can be picked.
  const admin = await login(request, "admin@weallcanada.local");
  expect((await forums(request, admin, { action: "connect_resource", resourceId: 1001, forumId: 2 })).status()).toBe(400);
  expect((await forums(request, admin, { action: "connect_resource", resourceId: 1001, forumId: 1 })).status()).toBe(200);
});
