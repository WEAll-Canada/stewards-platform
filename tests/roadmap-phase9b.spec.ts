import "./sample-data";
import { expect, request as playwrightRequest, test } from "@playwright/test";

// Roadmap Phase 9b (src/docs/ROADMAP.md): "New message" on the Messages page (9.3) and
// notifications (9.5): bell notices and unread badges for new messages, plus optional emails
// a steward turns on in Settings (Q9.3: off by default, bell notices always on).
//
// Sample data: Iris (115) and Theo (116) both accept messages; Jonas (109) has no notification
// settings row (so every email is off). seed/0035_notification_settings.sql turns on @mention
// emails for Alex (3).

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.19.${process.pid % 250}.${++visitor}` });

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
const count = (html: string, needle: string) => html.split(needle).length - 1;

test("9.3: Messages has a New message picker listing stewards who accept messages", async ({ request }) => {
  const iris = await login(request, "iris@demo.weall.local");
  const page = await getPage(request, iris, "/stewards/messages");
  expect(page).toContain("data-new-message");
  const catalog = JSON.parse(page.match(/data-nm-catalog[^>]*>([\s\S]*?)<\/script>/)![1]);
  const ids = catalog.map((s: { id: number }) => s.id);
  expect(ids).toContain(116);
  expect(ids).not.toContain(115); // not yourself
  // No email addresses in the picker.
  expect(JSON.stringify(catalog)).not.toContain("@demo.weall.local");
});

test("9.5: a new message gives one bell notice and an unread badge until the conversation is opened", async ({ request }) => {
  const iris = await login(request, "iris@demo.weall.local");
  const theo = await login(request, "theo@demo.weall.local");
  const notice = "New message from Iris Belanger.";
  // Counted through /api/notifications: Theo's bell lists only his 8 newest notices, and forum posts
  // from other tests running at the same time keep adding more.
  const unreadNotices = async () => {
    const res = await request.get("/api/notifications?q=" + encodeURIComponent(notice), { headers: { cookie: theo } });
    const list = (await res.json()).notifications as { message: string; read_at: string | null }[];
    return list.filter((n) => n.message === notice && !n.read_at).length;
  };
  // Other tests also message Theo from Iris, so start from a conversation Theo has already read.
  const opener = await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { toUserId: 116, body: `Hello Theo ${Date.now()}` },
  });
  expect(opener.status()).toBe(200);
  const { threadId } = await opener.json();
  await getPage(request, theo, `/stewards/messages?thread=${threadId}`);
  const before = await unreadNotices();

  const first = await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { threadId, body: "Are you around?" },
  });
  expect(first.status()).toBe(200);
  // A second message before Theo looks doesn't add another notice.
  const second = await request.post("/api/messages/steward", {
    headers: json(iris),
    data: { threadId, body: "One more thing" },
  });
  expect(second.status()).toBe(200);

  const other = await getPage(request, theo, "/stewards/forums");
  expect(await unreadNotices()).toBe(before + 1);
  expect(other).toContain("data-unread-messages"); // badge on Connect in the header
  expect(other).toContain("data-messages-badge"); // badge on the Messages tab
  // Opening the conversation marks it read and clears the bell notice.
  await getPage(request, theo, `/stewards/messages?thread=${threadId}`);
  const res = await request.get(`/stewards/messages?thread=${threadId}`, { headers: { cookie: theo } });
  const html = await res.text();
  // Look only in the conversation list (the bell in the header links to threads too).
  const list = html.slice(Math.max(0, html.indexOf('class="thread-list"')));
  const row = list.match(new RegExp(`href="/stewards/messages\\?thread=${threadId}"[\\s\\S]*?</a>`))![0];
  expect(row).not.toContain("data-unread");
});

test("Q9.3: email notifications are off by default and each steward sets only their own", async ({ request }) => {
  const jonas = await login(request, "jonas@demo.weall.local");
  const settings = await getPage(request, jonas, "/stewards/profile?tab=settings");
  expect(settings).toContain("Notifications");
  for (const name of ["email_messages", "email_forum_replies", "email_mentions"]) {
    expect(settings).toMatch(new RegExp(`name="${name}"(?![^>]*checked)`));
  }

  const save = await request.post("/api/notification-settings", {
    headers: json(jonas),
    data: { email_messages: true, email_forum_replies: false, email_mentions: true },
  });
  expect(save.status()).toBe(200);
  const after = await getPage(request, jonas, "/stewards/profile?tab=settings");
  expect(after).toMatch(/name="email_messages"[^>]*checked/);
  expect(after).toMatch(/name="email_forum_replies"(?![^>]*checked)/);
  expect(after).toMatch(/name="email_mentions"[^>]*checked/);

  // Saving someone's settings never changes anyone else's.
  const iris = await login(request, "iris@demo.weall.local");
  expect(await getPage(request, iris, "/stewards/profile?tab=settings")).toMatch(/name="email_messages"(?![^>]*checked)/);

  // Turn Jonas's back off so the test can run again.
  await request.post("/api/notification-settings", { headers: json(jonas), data: {} });

  // Signed out: refused (a fresh connection, with no sign-in cookie).
  const signedOut = await playwrightRequest.newContext({ baseURL: test.info().project.use.baseURL });
  const anon = await signedOut.post("/api/notification-settings", {
    headers: { "Content-Type": "application/json", ...asVisitor() },
    data: { email_messages: true },
  });
  expect(anon.status()).toBe(401);
  await signedOut.dispose();
});
