import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap 9.2 follow-up (Rebecca, 2026-12-20):
// - Bug fix: on a Commons item, "Connect a forum" → Save only reloaded the page (adding ?forumId= to
//   the address) and nothing was saved, because the button's code was never added to the page.
//   Now it saves, and the Comments area says which forum (or thread) the item is connected to.
// - New: items can be connected to one thread, and connected or disconnected from the forum and
//   thread pages too. An item can be connected to several forums and threads at once (Q9.5).
//
// Sample data: forum 1 "Alliance commons" (whole alliance) with thread 1 "Welcome! Introduce
// yourself here"; thread 2 belongs to forum 2. Commons items 1002 and 1003 are Central Circle's.
// Jonas (109) isn't in Central Circle.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.12.${process.pid % 250}.${++visitor}` });
const creds = (email: string) => ({ email, password: "local-admin-pass", turnstileToken: "test-token" });

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", { headers: asVisitor(), data: creds(email) });
  expect(res.status()).toBe(200);
}
async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", { headers: asVisitor(), data: creds(email) });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const getPage = (request: any, cookie: string, path: string) => request.get(path, { headers: { cookie }, maxRedirects: 0 });
const forumsApi = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/forums", { headers: { cookie, "Content-Type": "application/json", ...asVisitor() }, data });
const connect = (request: any, cookie: string, data: Record<string, unknown>) => forumsApi(request, cookie, { action: "connect_resource", ...data });
const disconnect = (request: any, cookie: string, data: Record<string, unknown>) => forumsApi(request, cookie, { action: "disconnect_resource", ...data });

test("Saving 'Connect to a forum' on a Commons item connects it and says so under Comments", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/commons/1003");
  await expect(page.locator("[data-no-forum]")).toBeVisible();
  await page.locator("[data-connect-forum] summary").click();
  await page.locator("[data-connect-forum-form] select").selectOption("t:1:1");
  await page.locator("[data-connect-forum-form] button[type=submit]").click();

  const line = page.locator('[data-connected-forum="t:1:1"]');
  await expect(line).toContainText("Welcome! Introduce yourself here");
  await expect(line).toContainText("in Alliance commons");
  await expect(page).not.toHaveURL(/[?&](target|forumId)=/);
  await expect(page.locator("[data-discussion-link]")).toHaveAttribute("href", "/stewards/forums/thread/1");

  // Q9.5: connect it to the whole forum as well; both connections stay.
  await page.locator("[data-connect-forum] summary").click();
  // Already connected, so it can't be picked again. (toBeDisabled doesn't apply to <option>.)
  await expect(page.locator('[data-connect-forum-form] option[value="t:1:1"]')).toHaveAttribute("disabled", "");
  await page.locator("[data-connect-forum-form] select").selectOption("f:1");
  await page.locator("[data-connect-forum-form] button[type=submit]").click();
  await expect(page.locator('[data-connected-forum="f:1"]')).toBeVisible();
  await expect(page.locator('[data-connected-forum="t:1:1"]')).toBeVisible();

  // Removing one keeps the other.
  await page.locator('[data-connected-forum="f:1"] [data-remove-connection]').click();
  await expect(page.locator('[data-connected-forum="f:1"]')).toHaveCount(0);
  await expect(page.locator('[data-connected-forum="t:1:1"]')).toBeVisible();
});

test("Items can be connected and disconnected from the forum and thread pages", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const before = await (await getPage(request, admin, "/stewards/forums/thread/1")).text();
  expect(before).toContain("data-connect-item-form");
  expect(before).toContain("Connect a Commons item to this thread");

  expect((await connect(request, admin, { resourceId: 1002, forumId: 1, threadId: 1 })).status()).toBe(200);
  const thread = await (await getPage(request, admin, "/stewards/forums/thread/1")).text();
  expect(thread).toContain('data-forum-item="1002"');
  expect(thread).toContain('data-disconnect-item="1002"');
  // The board lists it too, with the thread it's in.
  const board = await (await getPage(request, admin, "/stewards/forums/1")).text();
  expect(board).toMatch(/data-forum-item="1002"[\s\S]*?in <a href="\/stewards\/forums\/thread\/1">/);

  // Q9.5: it can also be connected to the whole forum at the same time.
  expect((await connect(request, admin, { resourceId: 1002, forumId: 1, threadId: null })).status()).toBe(200);
  const both = await (await getPage(request, admin, "/stewards/forums/1")).text();
  expect(both.match(/data-forum-item="1002"/g)?.length).toBe(2);
  const item = await (await getPage(request, admin, "/stewards/commons/1002")).text();
  expect(item).toContain('data-connected-forum="f:1"');
  expect(item).toContain('data-connected-forum="t:1:1"');

  // A thread from another forum can't be picked.
  expect((await connect(request, admin, { resourceId: 1002, forumId: 1, threadId: 2 })).status()).toBe(400);

  // Someone who can't edit the item gets no Disconnect button and can't change it.
  const jonas = await login(request, "jonas@demo.weall.local");
  expect(await (await getPage(request, jonas, "/stewards/forums/thread/1")).text()).not.toContain('data-disconnect-item="1002"');
  expect((await disconnect(request, jonas, { resourceId: 1002, forumId: 1, threadId: 1 })).status()).not.toBe(200);

  // Disconnecting the thread keeps the whole-forum connection; removing that clears it.
  expect((await disconnect(request, admin, { resourceId: 1002, forumId: 1, threadId: 1 })).status()).toBe(200);
  expect(await (await getPage(request, admin, "/stewards/forums/thread/1")).text()).not.toContain('data-forum-item="1002"');
  expect(await (await getPage(request, admin, "/stewards/forums/1")).text()).toContain('data-forum-item="1002"');
  expect((await disconnect(request, admin, { resourceId: 1002, forumId: 1, threadId: null })).status()).toBe(200);
  expect(await (await getPage(request, admin, "/stewards/commons/1002")).text()).toContain("Not connected to a forum yet.");
});
