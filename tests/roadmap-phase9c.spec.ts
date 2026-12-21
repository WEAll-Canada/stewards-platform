import "./sample-data";
import { expect, request as playwrightRequest, test } from "@playwright/test";

// Roadmap Phase 9c (src/docs/ROADMAP.md, 9.4): photos beside names wherever members appear, each
// opening the profile pop-up from Phase 3. Names carry data-profile-id; the pop-up loads details
// from /api/profile-card and the photo comes from /api/avatar/<id> (signed-in stewards only).
//
// Sample data: forum thread 1 has posts by Admin (1) and Alex (3); Knowledge Building's decision
// 101 was logged by Noah (103) (seed/0032_agenda_decisions.sql); Alex is a Knowledge Building member.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.29.${process.pid % 250}.${++visitor}` });

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
/** How many <dialog> elements carry this attribute. */
const dialogs = (html: string, attr: string) => (html.match(new RegExp(`<dialog[^>]*${attr}`, "g")) ?? []).length;
const getPage = async (request: any, cookie: string, path: string) => {
  const res = await request.get(path, { headers: { cookie }, maxRedirects: 0 });
  expect(res.status()).toBe(200);
  return res.text();
};

test("9.4: names open the profile pop-up on forums, the decision log, Commons, events and the directory", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");

  // Every signed-in page has the pop-up (from the shared layout), exactly once.
  const forums = await getPage(request, alex, "/stewards/forums");
  expect(dialogs(forums, "data-profile-popup")).toBe(1);

  const thread = await getPage(request, alex, "/stewards/forums/thread/1");
  expect(thread).toContain('data-profile-id="1"');
  expect(thread).toContain('data-profile-id="3"');

  const decisions = await getPage(request, alex, "/stewards/circles/knowledge-building/decisions");
  expect(decisions).toMatch(/Logged by <button[^>]*data-profile-id="103"/);
  expect(decisions).toContain('src="/api/avatar/103"');

  const directory = await getPage(request, alex, "/stewards/directory");
  expect(directory).toContain('data-profile-id="1"');

  const messages = await getPage(request, alex, "/stewards/messages");
  expect(dialogs(messages, "data-message-popup")).toBe(1);

  const circles = await getPage(request, alex, "/stewards/circles");
  expect(dialogs(circles, "data-profile-popup")).toBe(1);
});

test("9.4: going list on events shows each person with their photo", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const events = await getPage(request, alex, "/stewards/events");
  const going = events.match(/data-going-people[\s\S]*?<\/ul>/);
  expect(going).not.toBeNull();
  expect(going![0]).toMatch(/data-profile-id="\d+"/);
  expect(going![0]).toMatch(/src="\/api\/avatar\/\d+"/);
});

test("9.4: profile card and photo are for signed-in stewards only, and never show an email", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const card = await request.get("/api/profile-card?id=1", { headers: { cookie: alex } });
  expect(card.status()).toBe(200);
  const data = await card.json();
  expect(data.id).toBe(1);
  expect(data.name).toBe("Platform Admin");
  expect(typeof data.role).toBe("string");
  expect(JSON.stringify(data)).not.toContain("@");

  expect((await request.get("/api/profile-card?id=999999", { headers: { cookie: alex } })).status()).toBe(404);

  const photo = await request.get("/api/avatar/3", { headers: { cookie: alex } });
  expect(photo.status()).toBe(200);
  expect(photo.headers()["content-type"]).toMatch(/^image\//);

  // Signed out: refused (a fresh connection, with no sign-in cookie).
  const signedOut = await playwrightRequest.newContext({ baseURL: test.info().project.use.baseURL });
  expect((await signedOut.get("/api/profile-card?id=1")).status()).toBe(401);
  expect((await signedOut.get("/api/avatar/1")).status()).toBe(401);
  await signedOut.dispose();
});
