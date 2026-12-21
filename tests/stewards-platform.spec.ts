import "./sample-data";
import { expect, test } from "@playwright/test";

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.2.${process.pid % 250}.${++visitor}` });
const TOKEN = "test-token";

async function login(request: any, email: string, password = "local-admin-pass") {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password, turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  return res.headers()["set-cookie"]?.split(";")[0] ?? "";
}

test("active steward can update profile preferences", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/profile", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      display_name: "Alex Steward Updated",
      bio: "Updated bio for tests.",
      location: "Montreal",
      partner_org: "Local hub",
      visibility: "stewards",
      allow_directory: true,
      allow_messages: true,
      email_updates: true,
      profile_type: "steward",
      contact_links: "alex@weallcanada.local",
      regions: "Quebec",
      map_address: "",
      sector: "Network",
      sector_other: "",
      interests: ["Community Economics", "Leadership"],
      interest_other: "",
      about: "Updated about for tests.",
    },
  });
  expect(res.status()).toBe(200);
});

test("account menu opens profile and settings tabs on one page", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const dash = await request.get("/stewards/dashboard", { headers: { cookie } });
  expect(dash.status()).toBe(200);
  const dashHtml = await dash.text();
  expect(dashHtml).toContain("account-menu");
  expect(dashHtml).toContain("/stewards/profile?tab=profile");
  expect(dashHtml).toContain("/stewards/profile?tab=settings");
  expect(dashHtml).toMatch(/account-menu__with-icon[\s\S]*?>Edit profile</);
  expect(dashHtml).not.toMatch(/site-header__nav[\s\S]*?>Profile</);
  expect(dashHtml).toMatch(/account-menu__panel[\s\S]*?>Log out</);
  expect(dashHtml).not.toMatch(/site-header__actions[\s\S]*?<form method="post" action="\/api\/logout">\s*<button class="btn/);

  const profile = await request.get("/stewards/profile?tab=profile", { headers: { cookie } });
  expect(profile.status()).toBe(200);
  const profileHtml = await profile.text();
  expect(profileHtml).toContain('aria-selected="true"');
  expect(profileHtml).toContain("Save profile");
  expect(profileHtml).toContain("Upload photo");
  expect(profileHtml).not.toContain("prepared thumbnail");
  expect(profileHtml).not.toContain("avatar-presets");

  const settings = await request.get("/stewards/profile?tab=settings", { headers: { cookie } });
  expect(settings.status()).toBe(200);
  const settingsHtml = await settings.text();
  expect(settingsHtml).toContain("Save settings");
  expect(settingsHtml).toContain("Email updates and campaigns");
});

test("steward can request a circle join and admin can approve", async ({ request }) => {
  const stewardCookie = await login(request, "alex@weallcanada.local");
  const join = await request.post("/api/circles/join", {
    headers: { cookie: stewardCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { circleId: 4 }, // Liberating Tools
  });
  expect([200, 400]).toContain(join.status()); // 400 if already pending/member from prior run

  const adminCookie = await login(request, "admin@weallcanada.local");
  const adminPage = await request.get("/stewards/admin", { headers: { cookie: adminCookie } });
  expect(adminPage.status()).toBe(200);
  const html = await adminPage.text();
  if (html.includes("Liberating Tools")) {
    const sliceStart = html.indexOf("Liberating Tools");
    const slice = html.slice(Math.max(0, sliceStart - 500), sliceStart);
    const requestId = Number(slice.match(/data-kind="circle" data-id="(\d+)"/)?.[1]);
    if (requestId) {
      const review = await request.post("/api/admin/circle-joins", {
        headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
        data: { requestId, decision: "approved" },
      });
      expect(review.status()).toBe(200);
    }
  }
});

test("directory connection and messaging work", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const connect = await request.post("/api/connections", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { toUserId: 1, strength: 2, reasons: ["work", "learning"] },
  });
  expect(connect.status()).toBe(200);

  const dir = await request.get("/stewards/directory", { headers: { cookie } });
  expect(dir.status()).toBe(200);
  const dirHtml = await dir.text();
  expect(dirHtml).toContain("dir-grid");
  expect(dirHtml).toContain("Share connection");
  expect(dirHtml).toContain('aria-label="Message');
  expect(dirHtml).toContain("steward-avatar");

  const message = await request.post("/api/messages/steward", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { toUserId: 1, body: "Hello from the platform test." },
  });
  expect(message.status()).toBe(200);
  const { threadId } = await message.json();
  expect(threadId).toBeTruthy();

  const messagesPage = await request.get(`/stewards/messages?thread=${threadId}`, { headers: { cookie } });
  expect(messagesPage.status()).toBe(200);
  const msgHtml = await messagesPage.text();
  expect(msgHtml).toContain("Platform Admin");
  expect(msgHtml).toContain("steward-avatar");
  // Thread list shows only the other person as the conversation title.
  const listSlice = msgHtml.match(/class="thread-list"[\s\S]*?<\/aside>/)?.[0] ?? "";
  expect(listSlice).toContain("<strong");
  expect(listSlice).toContain("Platform Admin");
  expect(listSlice).not.toContain("Alex Steward");
});

test("steward can RSVP to an event", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/events/rsvp", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { eventId: 1, status: "going" },
  });
  expect(res.status()).toBe(200);

  const maybe = await request.post("/api/events/rsvp", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { eventId: 1, status: "maybe" },
  });
  expect(maybe.status()).toBe(200);
});

test("circles nav lists memberships and circle detail pages open", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const dash = await request.get("/stewards/dashboard", { headers: { cookie } });
  expect(dash.status()).toBe(200);
  const html = await dash.text();
  expect(html).toContain('data-circles-nav');
  expect(html).toMatch(/\/stewards\/circles\/[a-z0-9-]+/);
  expect(html).toContain("What’s new");
  expect(html).toContain("Events");
  expect(html).toContain("events-rail");

  const allCircles = await request.get("/stewards/circles", { headers: { cookie } });
  expect(allCircles.status()).toBe(200);
  const allHtml = await allCircles.text();
  expect(allHtml).toContain("All circles");
  expect(allHtml).toContain("Circles map");
  expect(allHtml).toContain("circle-map-data");
  expect(allHtml).toContain("Official link");

  const circle = await request.get("/stewards/circles/central", { headers: { cookie } });
  expect(circle.status()).toBe(200);
  const circleHtml = await circle.text();
  expect(circleHtml).toContain("Central Circle");
  expect(circleHtml).toContain('id="tab-circles-central"');
  expect(circleHtml).toContain("Members");
  expect(circleHtml).toContain("Decision log");
  expect(circleHtml).toContain("Central Circle charter draft");
  expect(circleHtml).toContain("Open circle join requests");

  const addResource = await request.post("/api/circles/resources", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      circleId: 1,
      title: `Test resource ${Date.now()}`,
      url: "https://example.com/resource",
      note: "Added by test",
    },
  });
  expect(addResource.status()).toBe(200);

  const addDecision = await request.post("/api/circles/decisions", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      circleId: 1,
      title: `Test decision ${Date.now()}`,
      detail: "Logged by automated test",
      decidedAt: "2026-11-16",
    },
  });
  // Only named roles and admins add decisions (Roadmap 8.3, Q8.5): Alex is a plain member.
  expect(addDecision.status()).toBe(403);
  const admin = await login(request, "admin@weallcanada.local");
  const adminDecision = await request.post("/api/circles/decisions", {
    headers: { cookie: admin, "Content-Type": "application/json", ...asVisitor() },
    data: { circleId: 1, title: `Test decision ${Date.now()}`, detail: "Logged by automated test", decidedAt: "2026-11-16" },
  });
  expect(adminDecision.status()).toBe(200);
});

test("circle leads can edit the circle page and manage members", async ({ request }) => {
  const adminCookie = await login(request, "admin@weallcanada.local");
  const editPage = await request.get("/stewards/circles/central/edit", {
    headers: { cookie: adminCookie },
  });
  expect(editPage.status()).toBe(200);
  const editHtml = await editPage.text();
  expect(editHtml).toContain("Edit circle page");
  // 2026-12-21: the old Welcome statement is now a Text / Photo widget named "Welcome", below Circle details.
  expect(editHtml).toContain("Circle details");
  expect(editHtml).toContain('data-widget-section="welcome"');
  expect(editHtml).toContain("Members & leads");

  const save = await request.post("/api/circles/update", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      slug: "central",
      name: "Central Circle",
      description: "Coordination hub for WeAll Canada.",
      welcomeNote: "Edited welcome note from tests.",
      resourcesBlurb: "Test resources intro.",
      colorToken: "charcoal",
      status: "active",
    },
  });
  expect(save.status()).toBe(200);

  const view = await request.get("/stewards/circles/central", { headers: { cookie: adminCookie } });
  expect(view.status()).toBe(200);
  const viewHtml = await view.text();
  expect(viewHtml).toContain("Edited welcome note from tests.");
  expect(viewHtml).toContain("Edit page");
  expect(viewHtml).toContain("Test resources intro.");

  const promote = await request.post("/api/circles/members", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { slug: "central", userId: 3, action: "set_role", role: "lead" },
  });
  expect(promote.status()).toBe(200);

  const alexCookie = await login(request, "alex@weallcanada.local");
  const alexEdit = await request.get("/stewards/circles/central/edit", {
    headers: { cookie: alexCookie },
  });
  expect(alexEdit.status()).toBe(200);

  const blocked = await request.get("/stewards/circles/policy/edit", {
    headers: { cookie: alexCookie },
    maxRedirects: 0,
  });
  expect(blocked.status()).toBe(302);
});

test("directory supports search and sector filter", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  // Keep this test self-contained — other tests may have changed Alex's sector.
  const prep = await request.post("/api/profile", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      display_name: "Alex Steward",
      bio: "Sample active steward in the directory.",
      location: "Montreal",
      partner_org: "Local hub",
      visibility: "stewards",
      allow_directory: true,
      allow_messages: true,
      email_updates: true,
      profile_type: "steward",
      contact_links: "alex@weallcanada.local",
      regions: "Quebec",
      map_address: "",
      sector: "NGO",
      sector_other: "",
      interests: ["Climate", "Justice & Equity", "Food & Agriculture"],
      interest_other: "",
      about: "Sample steward for local testing.",
    },
  });
  expect(prep.status()).toBe(200);

  const all = await request.get("/stewards/directory", { headers: { cookie } });
  expect(all.status()).toBe(200);
  const allHtml = await all.text();
  expect(allHtml).toContain('name="q"');
  expect(allHtml).toContain('name="sector"');
  expect(allHtml).toContain("Alex Steward");

  const filtered = await request.get("/stewards/directory?q=Alex&sector=NGO", { headers: { cookie } });
  expect(filtered.status()).toBe(200);
  const filteredHtml = await filtered.text();
  expect(filteredHtml).toContain("Alex Steward");
  expect(filteredHtml).toContain("Quebec");
  expect(filteredHtml).toMatch(/1 steward/);
});

test("events page has list/calendar views and collapsed add form", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const res = await request.get("/stewards/events", { headers: { cookie } });
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain('data-view="list"');
  expect(html).toContain('data-view="calendar"');
  expect(html).toContain("data-add-event");
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("Add an event");
  expect(html).toContain("/api/events/calendar");
  expect(html).toMatch(/\d+ going/);
  expect(html).toContain('data-status="maybe"');

  const ics = await request.get("/api/events/calendar", { headers: { cookie } });
  expect(ics.status()).toBe(200);
  const icsBody = await ics.text();
  expect(icsBody).toContain("BEGIN:VCALENDAR");
  expect(icsBody).toContain("BEGIN:VEVENT");
});

test("knowledge commons lists items and accepts new contributions", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const page = await request.get("/stewards/commons", { headers: { cookie } });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain("Knowledge Commons");
  expect(html).toContain("Wellbeing Economy primer");

  const create = await request.post("/api/commons", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      title: `Commons note ${Date.now()}`,
      summary: "Shared by test",
      url: "https://example.com/commons",
      bodyText: "Prototype commons entry",
      tags: "testing, commons",
    },
  });
  expect(create.status()).toBe(200);

  const blocked = await request.get("/stewards/commons", {
    headers: { cookie: await login(request, "pending@weallcanada.local") },
    maxRedirects: 0,
  });
  // Pending applicants are redirected away from active steward pages.
  expect([302, 401, 403]).toContain(blocked.status());
});

test("admin can add an FAQ item", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");
  const res = await request.post("/api/faq", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      question: "How do events work?",
      answer: "Open Events, RSVP, or create a new gathering for stewards.",
    },
  });
  expect(res.status()).toBe(200);
});

test("steward can ask an FAQ without an answer", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/faq", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      question: `Where do I find circle resources? ${Date.now()}`,
      answer: "",
    },
  });
  expect(res.status()).toBe(200);

  const page = await request.get("/stewards/faq", { headers: { cookie } });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain("Ask a question");
  expect(html).toContain("leave it blank to flag this to admins");
  expect(html).toContain("Needs an answer");
});

test("admin can reply to email and simulate a campaign", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");
  const inbox = await request.get("/stewards/email?tab=inbox", { headers: { cookie } });
  expect(inbox.status()).toBe(200);
  const inboxHtml = await inbox.text();
  expect(inboxHtml).toContain('id="tab-inbox"');
  expect(inboxHtml).toContain('aria-selected="true"');
  expect(inboxHtml).toContain("Workshop follow-up");
  expect(inboxHtml).toContain('name="q"');
  expect(inboxHtml).toContain("inbox-layout");

  const opened = await request.get("/stewards/email?tab=inbox&thread=2", { headers: { cookie } });
  expect(opened.status()).toBe(200);
  const openedHtml = await opened.text();
  expect(openedHtml).toContain("Send reply");
  expect(openedHtml).toContain("Mark closed");

  const filtered = await request.get("/stewards/email?tab=inbox&q=Halifax", { headers: { cookie } });
  expect(filtered.status()).toBe(200);
  const filteredHtml = await filtered.text();
  expect(filteredHtml).toContain("Volunteer offer from Halifax");
  expect(filteredHtml).not.toContain("Workshop follow-up");

  const campaigns = await request.get("/stewards/email?tab=campaigns", { headers: { cookie } });
  expect(campaigns.status()).toBe(200);
  const campaignsHtml = await campaigns.text();
  expect(campaignsHtml).toContain("New campaign");
  expect(campaignsHtml).toContain('id="tab-campaigns"');
  expect(campaignsHtml).toContain('role="tablist"');

  const composer = await request.get("/stewards/email/campaigns", { headers: { cookie } });
  expect(composer.status()).toBe(200);
  const composerHtml = await composer.text();
  expect(composerHtml).toContain("Load template");
  expect(composerHtml).toContain("Audience");
  expect(composerHtml).toContain("Send test to me");

  const reply = await request.post("/api/email/reply", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { threadId: 1, body: "Thanks again — simulated reply from tests." },
  });
  expect(reply.status()).toBe(200);
  expect((await reply.json()).mode).toBe("simulated");

  const draft = await request.post("/api/email/campaigns", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      action: "draft",
      name: "Draft campaign",
      subject: "Draft subject",
      bodyHtml: "<p>Hi {{display_name}}</p>",
      segmentKind: "all_opted_in",
    },
  });
  expect(draft.status()).toBe(200);
  expect((await draft.json()).mode).toBe("draft");

  // Discover opt-in count via mismatch
  const probe = await request.post("/api/email/campaigns", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      name: "Test campaign",
      subject: "Hello stewards",
      bodyHtml: "<p>This is a simulated campaign.</p>",
      confirmCount: -1,
    },
  });
  expect(probe.status()).toBe(400);
  const { recipientCount } = await probe.json();
  expect(recipientCount).toBeGreaterThan(0);

  const send = await request.post("/api/email/campaigns", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      name: "Test campaign",
      subject: "Hello stewards",
      bodyHtml: "<p>This is a simulated campaign for {{display_name}}.</p>",
      segmentKind: "all_opted_in",
      confirmCount: recipientCount,
    },
  });
  expect(send.status()).toBe(200);
  expect((await send.json()).mode).toBe("simulated");
});

test("admin people list supports search, roles, and blocks non-admins", async ({ request }) => {
  const adminCookie = await login(request, "admin@weallcanada.local");
  const page = await request.get("/stewards/admin/people?q=alex&status=active", {
    headers: { cookie: adminCookie },
  });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain('id="tab-people"');
  expect(html).toContain("Alex Steward");
  // Each person has an Edit profile link (the old "Circle lead roles are set in…" line is gone).
  expect(html).toContain("Edit profile");
  expect(html).not.toContain("Circle lead roles");

  const promote = await request.post("/api/admin/people", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      userId: 3,
      roles: ["steward", "circle_lead"],
      status: "active",
    },
  });
  expect(promote.status()).toBe(200);

  const selfLock = await request.post("/api/admin/people", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { userId: 1, roles: ["steward"] },
  });
  expect(selfLock.status()).toBe(400);

  const blocked = await request.get("/stewards/admin/people", {
    headers: { cookie: await login(request, "alex@weallcanada.local") },
    maxRedirects: 0,
  });
  expect(blocked.status()).toBe(302);
  expect(blocked.headers()["location"] || "").toContain("/stewards/dashboard");

  const forbidden = await request.post("/api/admin/people", {
    headers: {
      cookie: await login(request, "alex@weallcanada.local"),
      "Content-Type": "application/json",
      ...asVisitor(),
    },
    data: { userId: 3, roles: ["admin"] },
  });
  expect(forbidden.status()).toBe(403);
});

test("admin analytics shows ranges, steward metrics, and trends", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");
  const page = await request.get("/stewards/admin/analytics?range=30d", { headers: { cookie } });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain('id="tab-analytics"');
  expect(html).toContain("Active stewards");
  expect(html).toContain("Interest mix");
  expect(html).toContain("Connection strength");
  expect(html).toContain("Event RSVP frequency");
  expect(html).toContain("Top pages");
  expect(html).toContain('href="/stewards/admin/analytics?range=7d"');

  const blocked = await request.get("/stewards/admin/analytics", {
    headers: { cookie: await login(request, "alex@weallcanada.local") },
    maxRedirects: 0,
  });
  expect(blocked.status()).toBe(302);
  expect(blocked.headers()["location"] || "").toContain("/stewards/dashboard");
});

test("admin can edit profile questions, agreement, and see activity", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");

  const questions = await request.get("/stewards/admin/questions", { headers: { cookie } });
  expect(questions.status()).toBe(200);
  const qHtml = await questions.text();
  expect(qHtml).toContain('id="tab-questions"');
  expect(qHtml).toContain("Areas of interest");
  expect(qHtml).toContain("Climate");

  const addInterest = await request.post("/api/admin/survey-options", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { action: "add", kind: "interest", label: `Test Interest ${Date.now()}` },
  });
  expect(addInterest.status()).toBe(200);

  const agreement = await request.get("/stewards/admin/agreement", { headers: { cookie } });
  expect(agreement.status()).toBe(200);
  const aHtml = await agreement.text();
  expect(aHtml).toContain('id="tab-agreement"');
  expect(aHtml).toContain("Living Charter");

  const saveAgreement = await request.post("/api/admin/settings", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      charter_title: "Living Charter",
      charter_version: "2026.1-test",
      charter_body: "Updated charter body for automated tests.",
      tor_fields: "Care for people|Share learning",
    },
  });
  expect(saveAgreement.status()).toBe(200);

  const agreementReload = await request.get("/stewards/admin/agreement", { headers: { cookie } });
  expect(agreementReload.status()).toBe(200);
  const agreementHtml = await agreementReload.text();
  expect(agreementHtml).toContain("Updated charter body for automated tests.");
  expect(agreementHtml).toContain("Care for people");
  expect(agreementHtml).toContain("2026.1-test");

  await request.post("/api/logout", { headers: { cookie, ...asVisitor() } });
  const applyPage = await request.get("/stewards/apply");
  expect(applyPage.status()).toBe(200);
  const applyHtml = await applyPage.text();
  expect(applyHtml).toContain("Updated charter body for automated tests.");
  expect(applyHtml).toContain("Care for people");
  expect(applyHtml).toContain("2026.1-test");

  const adminCookie = await login(request, "admin@weallcanada.local");
  const activity = await request.get("/stewards/admin/activity", { headers: { cookie: adminCookie } });
  expect(activity.status()).toBe(200);
  const actHtml = await activity.text();
  expect(actHtml).toContain('id="tab-activity"');
  expect(actHtml).toMatch(/settings|survey|Updated settings/i);
});

test("demo network seed includes stewards, partners, and connections", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const network = await request.get("/stewards/network", { headers: { cookie } });
  expect(network.status()).toBe(200);
  const html = await network.text();
  const dataMatch = html.match(/<script id="network-data"[^>]*>([\s\S]*?)<\/script>/);
  expect(dataMatch?.[1]).toBeTruthy();
  const graph = JSON.parse(dataMatch![1]);
  const stewards = graph.nodes.filter((n: { profileType: string }) => n.profileType === "steward");
  const partners = graph.nodes.filter((n: { profileType: string }) => n.profileType === "partner");
  expect(stewards.length).toBeGreaterThanOrEqual(20);
  expect(partners.length).toBeGreaterThanOrEqual(15);
  expect(graph.edges.length).toBeGreaterThanOrEqual(15);
  expect(html).toContain("Ontario");
  expect(html).toContain("Maya Chen");
  expect(html).toContain("Green Futures Collective");
});

test("dashboard shows What’s new feed and events rail", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const page = await request.get("/stewards/dashboard", { headers: { cookie } });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain("dash-layout");
  expect(html).toContain("What’s new");
  expect(html).toContain("feed-panel");
  expect(html).toContain("events-rail");
  expect(html).toContain("Events");
  expect(html).toContain("feed-card");
  // One combined Updates feed (2026-12-21), newest first. (The sample welcome post is weeks old, so
  // newer forum posts and new-member cards from other tests can push it off the panel.)
  const updates = html.slice(html.indexOf('data-panel="updates"'));
  const panel = updates.slice(0, updates.indexOf("</section>"));
  const dates = [...panel.matchAll(/class="feed-card__date"[^>]*datetime="([^"]+)"/g)].map((m) => m[1]);
  expect(dates.length).toBeGreaterThan(0);
  expect([...dates].sort().reverse()).toEqual(dates);
});

test("admin can publish a network update for the dashboard feed", async ({ request }) => {
  const adminCookie = await login(request, "admin@weallcanada.local");
  const blocked = await login(request, "alex@weallcanada.local").then(async (cookie) =>
    request.post("/api/admin/network-updates", {
      headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
      data: { action: "create", title: "Nope", body: "Stewards cannot post.", publish: true },
    }),
  );
  expect(blocked.status()).toBe(403);

  const create = await request.post("/api/admin/network-updates", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      action: "create",
      title: "Test Alliance update",
      body: "Published from automated test.",
      publish: true,
    },
  });
  expect(create.status()).toBe(200);
  const created = await create.json();
  expect(created.ok).toBe(true);
  expect(created.id).toBeTruthy();

  const adminPage = await request.get("/stewards/admin/updates", { headers: { cookie: adminCookie } });
  expect(adminPage.status()).toBe(200);
  const adminHtml = await adminPage.text();
  expect(adminHtml).toContain("Test Alliance update");
  expect(adminHtml).toContain('id="tab-updates"');

  const dash = await request.get("/stewards/dashboard", { headers: { cookie: adminCookie } });
  expect(dash.status()).toBe(200);
  expect(await dash.text()).toContain("Test Alliance update");
});

test("interest matching finds stewards by topic and network map renders", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");

  const connectHome = await request.get("/stewards/connect", { headers: { cookie } });
  expect(connectHome.status()).toBe(200);
  const homeHtml = await connectHome.text();
  expect(homeHtml).toContain("Network search");
  expect(homeHtml).toContain("/stewards/network");
  expect(homeHtml).toContain("Climate");

  const climate = await request.get("/stewards/connect?q=Climate", { headers: { cookie } });
  expect(climate.status()).toBe(200);
  const climateHtml = await climate.text();
  expect(climateHtml).toMatch(/match/i);
  expect(climateHtml).toContain("Climate");
  // Seeded directory stewards include Climate interest (Alex excluded as viewer; Admin matches).
  expect(climateHtml).toMatch(/Platform Admin|Imported Steward/);

  const network = await request.get("/stewards/network", { headers: { cookie } });
  expect(network.status()).toBe(200);
  const networkHtml = await network.text();
  expect(networkHtml).toContain("network-map");
  expect(networkHtml).toContain("network-data");
  expect(networkHtml).toContain('"edges"');
  expect(networkHtml).toContain('"nodes"');
  expect(networkHtml).toContain("data-map-fullscreen");
  expect(networkHtml).toContain("data-map-filters-toggle");
  expect(networkHtml).toContain("data-map-filters");
  expect(networkHtml).toContain("data-filter-province");
  expect(networkHtml).toContain("data-filter-type");
  expect(networkHtml).toContain("data-filter-interest");
  expect(networkHtml).toContain('"profileType"');
  expect(networkHtml).toContain("swatch--steward");
  expect(networkHtml).toContain("swatch--partner");
  expect(networkHtml).toMatch(/Drag a person to rearrange/i);
  expect(networkHtml).not.toMatch(/>\s*Full screen\s*</);
});

test("dashboard and connect first-pass feedback", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");

  const dash = await request.get("/stewards/dashboard", { headers: { cookie } });
  expect(dash.status()).toBe(200);
  const dashHtml = await dash.text();
  expect(dashHtml).not.toContain("Stewards home");
  expect(dashHtml).toContain("events-rail");
  expect(dashHtml).toContain("What’s new");
  expect(dashHtml).not.toContain("dash-bento");

  await request.post("/api/connections", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: { toUserId: 1, strength: 2, reasons: ["work"] },
  });

  const dir = await request.get("/stewards/directory", { headers: { cookie } });
  expect(dir.status()).toBe(200);
  const dirHtml = await dir.text();
  expect(dirHtml).toContain('id="tab-directory"');
  expect(dirHtml).toContain("Network search");
  expect(dirHtml).toContain('class="icon-btn message-btn"');
  expect(dirHtml).toContain('id="connect-cancel"');
  expect(dirHtml).toContain("Share connection");
  expect(dirHtml).toContain("Update connection");
  expect(dirHtml).toContain("dir-card__bio");
  // Directory lives under Connect in the header flyout (hover bridge, no dead gap).
  expect(dirHtml).toMatch(/data-connect-panel[\s\S]*href="\/stewards\/directory"/);
  expect(dirHtml).toContain("nav-flyout__panel");

  // With "Newest first" sorting, newer joins appear before older ones (Imported > Alex > Admin).
  // (Name A–Z became the default in roadmap Phase 1, Q1.5.)
  const newestHtml = await (await request.get("/stewards/directory?sort=newest", { headers: { cookie } })).text();
  const cardNames = [...newestHtml.matchAll(/dir-card"[^>]*data-name="([^"]+)"/g)].map((m) => m[1]);
  const imported = cardNames.indexOf("Imported Steward");
  const alex = cardNames.findIndex((n) => n.startsWith("Alex Steward"));
  const admin = cardNames.indexOf("Platform Admin");
  expect(imported).toBeGreaterThan(-1);
  expect(alex).toBeGreaterThan(-1);
  expect(admin).toBeGreaterThan(-1);
  expect(imported).toBeLessThan(alex);
  expect(alex).toBeLessThan(admin);
});

test("circle map page embeds graph data and official link API still works", async ({ request }) => {
  const adminCookie = await login(request, "admin@weallcanada.local");
  const page = await request.get("/stewards/circles", { headers: { cookie: adminCookie } });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain('id="circle-map-data"');
  expect(html).toContain("Circles map");
  expect(html).toContain("data-circle-map-svg");
  expect(html).not.toContain("Official link roles");
  expect(html).not.toContain("Nominate myself");

  // Admin can still assign an official link via API (UI section removed for now).
  const nominate = await request.post("/api/circles/links", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { action: "nominate", userId: 3, circleAId: 1, circleBId: 2 },
  });
  // 200 if newly set/refreshed, 400 if already active from seed
  expect([200, 400]).toContain(nominate.status());
});

test("a display name with </script> can't inject a script into the network or circle maps", async ({ request }) => {
  const evil = 'Theo</script><script>window.__xss=1</script>';
  const cookie = await login(request, "theo@demo.weall.local");
  const res = await request.post("/api/profile", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      display_name: evil,
      bio: "",
      location: "",
      partner_org: "",
      visibility: "stewards",
      allow_directory: true,
      allow_messages: true,
      email_updates: true,
      profile_type: "steward",
      contact_links: "theo@demo.weall.local",
      regions: "Ontario",
      map_address: "",
      sector: "Network",
      sector_other: "",
      interests: ["Community Economics"],
      interest_other: "",
      about: "Testing escaping.",
    },
  });
  expect(res.status()).toBe(200);

  for (const [path, id] of [
    ["/stewards/network", "network-data"],
    ["/stewards/circles", "circle-map-data"],
  ]) {
    const page = await request.get(path, { headers: { cookie } });
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html).not.toContain("<script>window.__xss=1</script>");
    // The embedded JSON still parses and keeps the name exactly as typed.
    const json = html.match(new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`))?.[1] ?? "";
    expect(JSON.parse(json)).toBeTruthy();
    if (id === "network-data") {
      expect(JSON.parse(json).nodes.some((n: { name: string }) => n.name === evil)).toBe(true);
    }
  }
});

test("only people in a conversation can post to it", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const first = await request.post("/api/messages/steward", {
    headers: { cookie: maya, "Content-Type": "application/json", ...asVisitor() },
    data: { toUserId: 101, body: "Hi Samir, private note." },
  });
  expect(first.status()).toBe(200);
  const { threadId } = await first.json();

  const elena = await login(request, "elena@demo.weall.local");
  const intrude = await request.post("/api/messages/steward", {
    headers: { cookie: elena, "Content-Type": "application/json", ...asVisitor() },
    data: { threadId, body: "I should not be able to post here." },
  });
  expect(intrude.status()).toBe(404);

  const reply = await request.post("/api/messages/steward", {
    headers: { cookie: maya, "Content-Type": "application/json", ...asVisitor() },
    data: { threadId, body: "Follow-up in my own conversation." },
  });
  expect(reply.status()).toBe(200);
});

test("stewards can create organizations and save org affiliations; admins can switch profile type", async ({
  request,
}) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const orgName = `Test Alliance Org ${Date.now()}`;
  const created = await request.post("/api/organizations", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      name: orgName,
      website: "https://example.org",
      description: "Community org",
    },
  });
  expect(created.status()).toBe(201);
  const { organization } = await created.json();
  expect(organization.name).toBe(orgName);

  const list = await request.get("/api/organizations");
  expect(list.status()).toBe(200);
  const { organizations } = await list.json();
  expect(organizations.some((o: { id: number }) => o.id === organization.id)).toBe(true);

  const saved = await request.post("/api/profile", {
    headers: { cookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      display_name: "Alex Steward",
      visibility: "stewards",
      profile_type: "steward",
      sector: "NGO",
      interests: ["Climate"],
      org_affiliations: [{ organization_id: organization.id, relationship: "Co-founder" }],
    },
  });
  expect(saved.status()).toBe(200);

  const profilePage = await request.get("/stewards/profile", { headers: { cookie } });
  expect(profilePage.status()).toBe(200);
  expect(await profilePage.text()).toContain(orgName);

  const adminCookie = await login(request, "admin@weallcanada.local");
  const switched = await request.post("/api/admin/people", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { userId: organization.id, profile_type: "steward" },
  });
  expect(switched.status()).toBe(200);
});

test("circles show a How to join link to the Commons guide instead of a join request button", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const list = await request.get("/stewards/circles", { headers: { cookie } });
  const listHtml = await list.text();
  expect(listHtml).not.toContain("Request to join");
  expect(listHtml).toContain('href="/stewards/commons/how-to-join"');

  const guide = await request.get("/stewards/commons/how-to-join", { headers: { cookie } });
  expect(guide.status()).toBe(200);
  expect(await guide.text()).toContain("How to join a circle");
});

test("navigation defaults Connect to Directory, puts Messages under Connect, and Email under Admin", async ({ request }) => {
  const adminCookie = await login(request, "admin@weallcanada.local");
  const dash = await request.get("/stewards/dashboard", { headers: { cookie: adminCookie } });
  expect(dash.status()).toBe(200);
  const html = await dash.text();
  expect(html).toMatch(/href="\/stewards\/directory"[^>]*data-connect-trigger/);
  expect(html).toMatch(/data-connect-panel[\s\S]*href="\/stewards\/messages"/);
  expect(html).toMatch(/data-admin-panel[\s\S]*href="\/stewards\/email"/);

  const msgPage = await request.get("/stewards/messages", { headers: { cookie: adminCookie } });
  expect(msgPage.status()).toBe(200);
  expect(await msgPage.text()).toContain('id="tab-messages"');
});

test("Network Search supports similarity/difference sample searches, Dashboard shows dates, Network map has timeline", async ({
  request,
}) => {
  const cookie = await login(request, "alex@weallcanada.local");

  const similar = await request.get("/stewards/connect?q=Who+are+most+similar+to+me%3F", {
    headers: { cookie },
  });
  expect(similar.status()).toBe(200);
  const similarHtml = await similar.text();
  expect(similarHtml).toContain("Who are most similar to me?");
  expect(similarHtml).toContain("Who is the most different from me?");
  expect(similarHtml).toContain("match");

  const different = await request.get("/stewards/connect?q=Who+is+the+most+different+from+me%3F", {
    headers: { cookie },
  });
  expect(different.status()).toBe(200);
  expect(await different.text()).toContain("match");

  const dash = await request.get("/stewards/dashboard", { headers: { cookie } });
  expect(dash.status()).toBe(200);
  const dashHtml = await dash.text();
  expect(dashHtml).toContain("feed-card__date");

  const net = await request.get("/stewards/network", { headers: { cookie } });
  expect(net.status()).toBe(200);
  const netHtml = await net.text();
  expect(netHtml).toContain("data-timeline-slider");
  expect(netHtml).toContain("View over time");
});

test("admin can add a circle for a steward to set up, members can invite, and sociocracy + How to join work", async ({
  request,
}) => {
  const adminCookie = await login(request, "admin@weallcanada.local");
  const alexCookie = await login(request, "alex@weallcanada.local");
  const mayaCookie = await login(request, "maya@demo.weall.local");

  // Sociocracy explainer page
  const soc = await request.get("/stewards/circles/sociocracy", { headers: { cookie: alexCookie } });
  expect(soc.status()).toBe(200);
  expect(await soc.text()).toContain("How sociocracy works at WEAll");

  // Admin cannot create a circle using a colour already taken by another circle
  const dupColor = await request.post("/api/circles/create", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      name: "Duplicate Colour Circle",
      description: "Should fail because charcoal is already used.",
      colorToken: "charcoal",
      leadUserIds: [3],
    },
  });
  expect(dupColor.status()).toBe(400);

  // Circles page uses autocomplete search for leads (not checkboxes) and hides used colours
  const circlesRes = await request.get("/stewards/circles", { headers: { cookie: adminCookie } });
  expect(circlesRes.status()).toBe(200);
  const circlesHtml = await circlesRes.text();
  expect(circlesHtml).toContain("data-lead-search");
  expect(circlesHtml).not.toContain('type="checkbox" name="leadUserIds"');
  expect(circlesHtml).toContain('<option value="coral"');
  expect(circlesHtml).not.toContain('<option value="charcoal"');

  // Admin creates a circle assigned to Alex (id 3)
  const circleName = `Test Circle ${Date.now()}`;
  const created = await request.post("/api/circles/create", {
    headers: { cookie: adminCookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      name: circleName,
      description: "Testing admin circle creation.",
      colorToken: "coral",
      leadUserIds: [3],
    },
  });
  expect(created.status()).toBe(200);
  const { slug } = await created.json();

  // Used colour (coral) disappears from Add Circle options
  const circlesAfter = await request.get("/stewards/circles", { headers: { cookie: adminCookie } });
  const circlesAfterHtml = await circlesAfter.text();
  expect(circlesAfterHtml).not.toContain('<option value="coral"');

  // Alex sees the setup notification on dashboard and setup page, and can pick a colour during setup
  const alexDash = await request.get("/stewards/dashboard", { headers: { cookie: alexCookie } });
  expect(alexDash.status()).toBe(200);
  expect(await alexDash.text()).toContain(`/stewards/circles/${slug}/setup`);

  const setupPage = await request.get(`/stewards/circles/${slug}/setup`, { headers: { cookie: alexCookie } });
  expect(setupPage.status()).toBe(200);
  const setupHtml = await setupPage.text();
  expect(setupHtml).toContain('name="colorToken"');
  expect(setupHtml).toContain('<option value="coral"');
  expect(setupHtml).toContain('<option value="plum"');
  expect(setupHtml).not.toContain('<option value="charcoal"');

  const setupRes = await request.post("/api/circles/update", {
    headers: { cookie: alexCookie, "Content-Type": "application/json", ...asVisitor() },
    data: {
      slug,
      name: circleName,
      description: "Updated purpose",
      welcomeNote: "Welcome to our new circle",
      howToJoin: "Attend our Tuesday call or send a note.",
      resourcesBlurb: "",
      enabledModules: ["members", "resources"],
      setupCompleted: true,
      status: "active",
      colorToken: "plum",
    },
  });
  expect(setupRes.status()).toBe(200);

  // Switching to plum in setup frees coral for new circles
  const circlesFreed = await request.get("/stewards/circles", { headers: { cookie: adminCookie } });
  const circlesFreedHtml = await circlesFreed.text();
  expect(circlesFreedHtml).toContain('<option value="coral"');
  expect(circlesFreedHtml).not.toContain('<option value="plum"');

  // Non-member Maya sees "How to join" with the drafted text
  const mayaCircle = await request.get(`/stewards/circles/${slug}`, { headers: { cookie: mayaCookie } });
  expect(mayaCircle.status()).toBe(200);
  const mayaHtml = await mayaCircle.text();
  expect(mayaHtml).toContain("How to join");
  expect(mayaHtml).toContain("Attend our Tuesday call or send a note.");

  // Alex invites Maya (userId 100) to the circle, and Maya accepts
  const inviteRes = await request.post("/api/circles/invite", {
    headers: { cookie: alexCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { action: "send", slug, userId: 100, message: "Join us!" },
  });
  expect(inviteRes.status()).toBe(200);

  const mayaCirclesPage = await request.get("/stewards/circles", { headers: { cookie: mayaCookie } });
  const mayaCirclesHtml = await mayaCirclesPage.text();
  const invMatch = mayaCirclesHtml.match(/data-invite-id="(\d+)"/);
  expect(invMatch).toBeTruthy();

  const acceptRes = await request.post("/api/circles/invite", {
    headers: { cookie: mayaCookie, "Content-Type": "application/json", ...asVisitor() },
    data: { action: "accept", invitationId: Number(invMatch![1]) },
  });
  expect(acceptRes.status()).toBe(200);
});

test("commons shows circle tabs, built-in resources and the knowledge graph data", async ({ request }) => {
  const cookie = await login(request, "alex@weallcanada.local");
  const res = await request.get("/stewards/commons?circle=knowledge-building", { headers: { cookie } });
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain("Resource Repository");
  // Q6.4: "ToR & Decision Log" is now a separate ToR and Decision Log; Meeting Notes is a folder.
  expect(html).toContain("ToR");
  expect(html).toContain("Decision Log");
  expect(html).toContain("Meeting Notes");
  expect(html).toContain('href="https://weallcanada.org/resources"');
  expect(html).toContain('id="commons-data"');
  // Alex is a member of Knowledge Building, not a lead: no approve buttons, only their own pending items.
  expect(html).not.toContain('data-review="approved"');
});

test("commons: member submissions wait for a lead, who can approve them", async ({ request }) => {
  const member = await login(request, "alex@weallcanada.local");
  const title = `Pending resource ${Date.now()}`;
  const create = await request.post("/api/commons/resources", {
    headers: { cookie: member, "Content-Type": "application/json" },
    data: { circleId: 2, title, kind: "link", url: "https://example.com/doc", tags: "testing" },
  });
  expect(create.status()).toBe(200);
  const { id, status } = await create.json();
  expect(status).toBe("pending");

  const memberReview = await request.post("/api/commons/review", {
    headers: { cookie: member, "Content-Type": "application/json" },
    data: { id, decision: "approved" },
  });
  expect(memberReview.status()).toBe(403);

  const lead = await login(request, "admin@weallcanada.local");
  const approve = await request.post("/api/commons/review", {
    headers: { cookie: lead, "Content-Type": "application/json" },
    data: { id, decision: "approved" },
  });
  expect(approve.status()).toBe(200);

  const again = await request.post("/api/commons/review", {
    headers: { cookie: lead, "Content-Type": "application/json" },
    data: { id, decision: "declined" },
  });
  expect(again.status()).toBe(409);

  const page = await request.get("/stewards/commons?circle=knowledge-building", { headers: { cookie: member } });
  expect(await page.text()).toContain(title);
});

test("commons: link resources need a web address and non-members can't add to a circle", async ({ request }) => {
  const member = await login(request, "alex@weallcanada.local");
  const bad = await request.post("/api/commons/resources", {
    headers: { cookie: member, "Content-Type": "application/json" },
    data: { circleId: 1, title: "No link", kind: "link", url: "javascript:alert(1)" },
  });
  expect(bad.status()).toBe(400);

  // Alex is not in the Policy circle (id 3).
  const outsider = await request.post("/api/commons/resources", {
    headers: { cookie: member, "Content-Type": "application/json" },
    data: { circleId: 3, title: "Not my circle", kind: "document", body: "Hello" },
  });
  expect(outsider.status()).toBe(404);
});

test("commons: built-in resources can't be deleted", async ({ request }) => {
  const lead = await login(request, "admin@weallcanada.local");
  const page = await request.get("/stewards/commons?circle=central", { headers: { cookie: lead } });
  const html = await page.text();
  const data = JSON.parse(html.match(/<script type="application\/json" id="commons-data">([\s\S]*?)<\/script>/)![1]);
  const core = data.resources.find((r: { core: boolean }) => r.core);
  expect(core).toBeTruthy();
  const del = await request.delete("/api/commons/resources", {
    headers: { cookie: lead, "Content-Type": "application/json" },
    data: { id: core.id },
  });
  expect(del.status()).toBe(403);
});

test("commons: scanning meeting notes adds suggestions once, not twice", async ({ request }) => {
  const member = await login(request, "alex@weallcanada.local");
  const first = await request.post("/api/commons/scan", {
    headers: { cookie: member, "Content-Type": "application/json" },
    data: { circleId: 1 },
  });
  expect(first.status()).toBe(200);
  const second = await request.post("/api/commons/scan", {
    headers: { cookie: member, "Content-Type": "application/json" },
    data: { circleId: 1 },
  });
  expect(second.status()).toBe(200);
  expect((await second.json()).added).toBe(0);
});

test("commons: older alliance items and circle-page resources appear in the Commons", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");
  const html = await (await request.get("/stewards/commons?circle=central", { headers: { cookie } })).text();
  expect(html).toContain("Festivals as learning labs");
  expect(html).toContain("Circle meeting template");
  expect(html).toContain("Central Circle charter draft");
  expect(html).not.toContain("Alliance Knowledge Commons");
});

test("commons: a circle page shows the same resources as its Commons tab", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");
  const title = `Shared view ${Date.now()}`;
  const create = await request.post("/api/commons/resources", {
    headers: { cookie, "Content-Type": "application/json" },
    data: { circleId: 3, title, kind: "document", body: "Shown in both places", tags: "Linked, views" },
  });
  expect(create.status()).toBe(200);
  const circlePage = await (await request.get("/stewards/circles/policy", { headers: { cookie } })).text();
  const commonsTab = await (await request.get("/stewards/commons?circle=policy", { headers: { cookie } })).text();
  for (const html of [circlePage, commonsTab]) {
    expect(html).toContain(title);
    expect(html).toContain("Linked");
    expect(html).toContain("data-add-form");
  }
});

test("commons: files can be uploaded, downloaded, and unsafe types are refused", async ({ request }) => {
  const cookie = await login(request, "admin@weallcanada.local");
  const text = "Facilitation tips\nRotate the facilitator.";
  const upload = await request.post("/api/commons/resources", {
    headers: { cookie },
    multipart: {
      circleId: "1",
      kind: "file",
      title: `Uploaded ${Date.now()}`,
      tags: "Facilitation",
      file: { name: "tips.txt", mimeType: "text/plain", buffer: Buffer.from(text) },
    },
  });
  expect(upload.status()).toBe(200);
  const { id } = await upload.json();

  const file = await request.get(`/api/commons/file/${id}`, { headers: { cookie } });
  expect(file.status()).toBe(200);
  expect(await file.text()).toBe(text);
  expect(file.headers()["x-content-type-options"]).toBe("nosniff");
  expect(file.headers()["content-security-policy"]).toContain("sandbox");

  const page = await (await request.get(`/stewards/commons/${id}`, { headers: { cookie } })).text();
  expect(page).toContain("tips.txt");
  expect(page).toContain("Download");

  const unsafe = await request.post("/api/commons/resources", {
    headers: { cookie },
    multipart: {
      circleId: "1",
      kind: "file",
      title: "Unsafe",
      file: { name: "page.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") },
    },
  });
  expect(unsafe.status()).toBe(400);

  // People outside the circle can't download it.
  const outsider = await login(request, "pending@weallcanada.local");
  const blocked = await request.get(`/api/commons/file/${id}`, { headers: { cookie: outsider } });
  expect([401, 404]).toContain(blocked.status());
});
