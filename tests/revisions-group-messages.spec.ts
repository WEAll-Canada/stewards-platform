import "./sample-data";
import { expect, test } from "@playwright/test";

// Group messages: message several people at once and name the group chat. Up to 20 people
// (including you). Anyone in a group can rename it, add or remove people, and anyone can leave.
// People who leave or are removed stop seeing new messages. One-to-one messages work as before.
//
// Sample data (tests/fixtures/sample-data.sql): every active sample steward accepts messages.
// Iris Belanger (115), Theo Marais (116), Jonas Berg (109), Maya Chen (100).
// Pending Applicant (2) is not an active steward, so can't be added.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.54.${process.pid % 250}.${++visitor}` });

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const getPage = async (request: any, cookie: string, path: string) =>
  (await request.get(path, { headers: { cookie }, maxRedirects: 0 })).text();
const group = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/messages/group", { headers: json(cookie), data });
// The thread list without opening (and so marking read) any conversation.
const listOnly = "/stewards/messages?thread=999999999";
// Look only in the conversation list (the bell in the header links to threads too).
const threadRow = (html: string, id: number) =>
  html.slice(Math.max(0, html.indexOf('class="thread-list"'))).match(new RegExp(`href="/stewards/messages\\?thread=${id}"[\\s\\S]*?</a>`))?.[0] ?? "";

const groupName = `Book club ${Date.now()}`;
let threadId = 0;

test("group messages: create a named group of 3; members see it, get a notice and unread badge", async ({ request }) => {
  const iris = await login(request, "iris@demo.weall.local");
  const theo = await login(request, "theo@demo.weall.local");
  const jonas = await login(request, "jonas@demo.weall.local");

  // The Messages page offers "New group".
  const page = await getPage(request, iris, "/stewards/messages");
  expect(page).toContain("data-new-group");
  expect(page).toContain("data-group-dialog");

  // A group needs at least two other people.
  const tooFew = await group(request, iris, { action: "create", memberIds: [116], name: "Too small" });
  expect(tooFew.status()).toBe(400);

  const res = await group(request, iris, { action: "create", memberIds: [116, 109], name: groupName });
  expect(res.status()).toBe(200);
  threadId = (await res.json()).threadId;
  expect(threadId).toBeGreaterThan(0);

  // Theo sees the group by name, with the system line, and got a bell notice.
  const theoList = await getPage(request, theo, listOnly);
  expect(threadRow(theoList, threadId)).toContain(groupName);
  expect(theoList).toContain(`Iris Belanger added you to the group “${groupName}”.`);
  const theoThread = await getPage(request, theo, `/stewards/messages?thread=${threadId}`);
  expect(theoThread).toContain("data-group-header");
  expect(theoThread).toContain("Iris Belanger started the group");
  expect(theoThread).toContain("3 people in this group");

  // A message from Iris shows as unread for Jonas, with the group's name in the bell notice.
  const sent = await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { threadId, body: "Welcome to the group!" },
  });
  expect(sent.status()).toBe(200);
  expect((await sent.json()).threadId).toBe(threadId);
  const jonasList = await getPage(request, jonas, listOnly);
  expect(threadRow(jonasList, threadId)).toContain("data-unread");
  const jonasThread = await getPage(request, jonas, `/stewards/messages?thread=${threadId}`);
  expect(jonasThread).toContain("Welcome to the group!");

  // One-to-one messages still work and never land in the group.
  const dm = await request.post("/api/messages/steward", {
    headers: json(iris),
    // To Jonas, not Theo: tests/roadmap-phase9b.spec.ts counts Theo's notices from Iris.
    data: { toUserId: 109, body: "Just between us" },
  });
  expect(dm.status()).toBe(200);
  expect((await dm.json()).threadId).not.toBe(threadId);
  // (The conversation list on the left previews the one-to-one message; the group's own pane mustn't show it.)
  const groupPage = await getPage(request, jonas, `/stewards/messages?thread=${threadId}`);
  expect(groupPage.slice(groupPage.indexOf('class="thread-pane"'))).not.toContain("Just between us");
});

test("group messages: another member adds and removes people, and renames the group", async ({ request }) => {
  const iris = await login(request, "iris@demo.weall.local");
  const theo = await login(request, "theo@demo.weall.local");
  const jonas = await login(request, "jonas@demo.weall.local");
  const maya = await login(request, "maya@demo.weall.local");

  // Theo (not the creator) adds Maya.
  const add = await group(request, theo, { action: "add", threadId, memberIds: [100] });
  expect(add.status()).toBe(200);
  expect(await getPage(request, iris, `/stewards/messages?thread=${threadId}`)).toContain("Theo Marais added Maya Chen");
  expect(threadRow(await getPage(request, maya, listOnly), threadId)).toContain(groupName);

  // Someone who isn't an active steward can't be added.
  const pending = await group(request, theo, { action: "add", threadId, memberIds: [2] });
  expect(pending.status()).toBe(404);

  // Theo removes Jonas. Jonas keeps the old messages, read-only, but sees nothing new.
  const remove = await group(request, theo, { action: "remove", threadId, userId: 109 });
  expect(remove.status()).toBe(200);
  await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { threadId, body: "Message after Jonas was removed" },
  });
  const jonasList = await getPage(request, jonas, listOnly);
  expect(jonasList).toContain(`data-former-thread="${threadId}"`);
  const jonasView = await getPage(request, jonas, `/stewards/messages?thread=${threadId}`);
  expect(jonasView).toContain("data-former-note");
  expect(jonasView).toContain("Welcome to the group!");
  expect(jonasView).toContain("Theo Marais removed Jonas Berg");
  expect(jonasView).not.toContain("Message after Jonas was removed");
  expect(jonasView).not.toContain('id="msg-form"');
  // Jonas can't post or change the group any more.
  const jonasPost = await request.post("/api/messages/steward", {
    headers: json(jonas),
    data: { threadId, body: "Can I still post?" },
  });
  expect(jonasPost.status()).toBe(404);
  expect((await group(request, jonas, { action: "add", threadId, memberIds: [101] })).status()).toBe(404);

  // Any member can rename the group.
  const renamed = `${groupName} (renamed)`;
  const rename = await group(request, maya, { action: "rename", threadId, name: renamed });
  expect(rename.status()).toBe(200);
  const irisView = await getPage(request, iris, `/stewards/messages?thread=${threadId}`);
  expect(irisView).toContain(`Maya Chen renamed the group “${renamed}”`);
  expect(irisView).toContain(renamed);
});

test("group messages: a member can leave, and stops seeing new messages", async ({ request }) => {
  const iris = await login(request, "iris@demo.weall.local");
  const maya = await login(request, "maya@demo.weall.local");

  const leave = await group(request, maya, { action: "leave", threadId });
  expect(leave.status()).toBe(200);
  expect(await getPage(request, iris, `/stewards/messages?thread=${threadId}`)).toContain("Maya Chen left the group");

  await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { threadId, body: "Message after Maya left" },
  });
  const mayaView = await getPage(request, maya, `/stewards/messages?thread=${threadId}`);
  expect(mayaView).toContain("data-former-note");
  expect(mayaView).not.toContain("Message after Maya left");
  const mayaPost = await request.post("/api/messages/steward", {
    headers: json(maya),
    data: { threadId, body: "Hello?" },
  });
  expect(mayaPost.status()).toBe(404);

  // Only Iris and Theo are left; it's still a group, not their one-to-one conversation.
  const dm = await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { toUserId: 116, body: "Still a separate one-to-one" },
  });
  expect((await dm.json()).threadId).not.toBe(threadId);
});

test("group messages: a group can have at most 20 people, including you", async ({ request }) => {
  const iris = await login(request, "iris@demo.weall.local");
  // 19 other active stewards who accept messages: with Iris, 20 people.
  const nineteen = [1, 3, 4, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 116];

  const over = await group(request, iris, { action: "create", memberIds: [...nineteen, 120], name: "Too big" });
  expect(over.status()).toBe(400);
  expect((await over.json()).error).toContain("up to 20");

  const full = await group(request, iris, { action: "create", memberIds: nineteen, name: `Big group ${Date.now()}` });
  expect(full.status()).toBe(200);
  const bigId = (await full.json()).threadId;
  const page = await getPage(request, iris, `/stewards/messages?thread=${bigId}`);
  expect(page).toContain("20 people in this group");
  expect(page).toContain("This group is full (20 people).");

  const addMore = await group(request, iris, { action: "add", threadId: bigId, memberIds: [120] });
  expect(addMore.status()).toBe(400);
  expect((await addMore.json()).error).toContain("full");
});
