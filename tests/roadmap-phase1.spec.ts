import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 1 (src/docs/ROADMAP.md): quick fixes, welcome page, email default.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.7.${process.pid % 250}.${++visitor}` });
const TOKEN = "test-token";
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });

async function login(request: any, email: string, password = "local-admin-pass") {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password, turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  return {
    cookie: res.headers()["set-cookie"]?.split(";")[0] ?? "",
    redirect: (await res.json()).redirect as string,
  };
}

test("1.1–1.3: sociocracy wording, purpose statement label, admins land on the Dashboard", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  expect(admin.redirect).toBe("/stewards/dashboard");

  // Visiting the login page while signed in as admin also goes to the Dashboard.
  const loginPage = await request.get("/stewards/login", { headers: { cookie: admin.cookie }, maxRedirects: 0 });
  expect(loginPage.status()).toBe(302);
  expect(loginPage.headers().location).toBe("/stewards/dashboard");

  const circles = await (await request.get("/stewards/circles", { headers: { cookie: admin.cookie } })).text();
  expect(circles).toContain("How sociocracy works at WEAll Canada");
  expect(circles).toContain("One line purpose statement");
  expect(circles).not.toContain("Short description");

  const edit = await (await request.get("/stewards/circles/policy/edit", { headers: { cookie: admin.cookie } })).text();
  expect(edit).toContain("One line purpose statement");
});

test("1.4: circle names can't repeat, ignoring case and extra spaces", async ({ request }) => {
  const { cookie } = await login(request, "admin@weallcanada.local");

  const created = await request.post("/api/circles/create", {
    headers: json(cookie),
    data: { name: "  pOLICY  ", description: "", colorToken: "coral", leadUserIds: [3] },
  });
  expect(created.status()).toBe(400);
  expect((await created.json()).error).toContain("already exists");

  const renamed = await request.post("/api/circles/update", {
    headers: json(cookie),
    data: {
      slug: "liberating-tools",
      name: "central   circle",
      description: "",
      welcomeNote: "",
      resourcesBlurb: "",
      status: "active",
      colorToken: "tangerine",
    },
  });
  expect(renamed.status()).toBe(400);
  expect((await renamed.json()).error).toContain("already exists");

  // Saving a circle under its own name still works.
  const same = await request.post("/api/circles/update", {
    headers: json(cookie),
    data: {
      slug: "liberating-tools",
      name: "Liberating Tools",
      description: "Practical tools and methods.",
      welcomeNote: "",
      resourcesBlurb: "",
      status: "active",
      colorToken: "tangerine",
    },
  });
  expect(same.status()).toBe(200);
});

test("1.5: only admins can add circles; stewards see a Contact Central Circle note", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const html = await (await request.get("/stewards/circles", { headers: { cookie: alex.cookie } })).text();
  expect(html).toContain("Want to start a new circle?");
  expect(html).toContain('href="/stewards/circles/central"');
  expect(html).not.toContain('id="open-add-circle"');

  const refused = await request.post("/api/circles/create", {
    headers: json(alex.cookie),
    data: { name: "Steward Made Circle", description: "", colorToken: "coral", leadUserIds: [3] },
  });
  expect(refused.status()).toBe(403);

  const admin = await login(request, "admin@weallcanada.local");
  const adminHtml = await (await request.get("/stewards/circles", { headers: { cookie: admin.cookie } })).text();
  expect(adminHtml).toContain('id="open-add-circle"');
  expect(adminHtml).not.toContain("Want to start a new circle?");
});

test("1.6: circle cards show the next meeting open to non-members, not members-only ones", async ({ request }) => {
  const { cookie } = await login(request, "admin@weallcanada.local");
  const make = (title: string, startsAt: string, visibility: string) =>
    request.post("/api/events", {
      headers: json(cookie),
      data: { title, startsAt, visibility, eventType: "internal", circleId: 4, location: "Online" },
    });
  // Liberating Tools (circle 4): a members-only meeting comes first, then an open one.
  expect((await make("Tools members-only huddle", "2099-01-05T17:00:00Z", "circle")).status()).toBe(201);
  expect((await make("Tools open work session", "2099-01-20T17:00:00Z", "stewards")).status()).toBe(201);
  expect((await make("Tools later open session", "2099-03-01T17:00:00Z", "public")).status()).toBe(201);

  const html = await (await request.get("/stewards/circles", { headers: { cookie } })).text();
  const card = html.match(/<li class="circle-card" data-id="4"[\s\S]*?<\/li>/)?.[0] ?? "";
  expect(card).toContain("Next open meeting:");
  expect(card).toContain("Tools open work session");
  expect(card).not.toContain("Tools members-only huddle");
  expect(card).not.toContain("Tools later open session");
});

test("1.7: email audience starts as everyone eligible; filters are optional and must all match", async ({ request }) => {
  const { cookie } = await login(request, "admin@weallcanada.local");
  const count = async (extra: Record<string, unknown>) => {
    const res = await request.post("/api/email/campaigns", {
      headers: json(cookie),
      data: { action: "count", name: "c", subject: "c", bodyHtml: "<p>x</p>", ...extra },
    });
    expect(res.status()).toBe(200);
    return (await res.json()) as { recipientCount: number; segment: string };
  };

  const everyone = await count({ filters: [] });
  expect(everyone.segment).toBe("all_opted_in");
  const central = await count({ filters: [{ kind: "circle", value: "1" }] });
  expect(central.segment).toBe("circle:1");
  const both = await count({
    filters: [
      { kind: "circle", value: "1" },
      { kind: "role", value: "admin" },
    ],
  });
  expect(both.segment).toMatch(/^filters:/);
  expect(central.recipientCount).toBeLessThanOrEqual(everyone.recipientCount);
  expect(both.recipientCount).toBeLessThanOrEqual(central.recipientCount);

  // Older single-segment requests still work.
  const legacy = await count({ segmentKind: "circle", segmentValue: "1" });
  expect(legacy.recipientCount).toBe(central.recipientCount);

  // A draft with two filters reopens with both filter rows.
  const draft = await request.post("/api/email/campaigns", {
    headers: json(cookie),
    data: {
      action: "draft",
      name: "Two-filter draft",
      subject: "Hi",
      bodyHtml: "<p>Hello</p>",
      filters: [
        { kind: "circle", value: "1" },
        { kind: "interest", value: "Leadership" },
      ],
    },
  });
  expect(draft.status()).toBe(200);
  const { id } = await draft.json();
  const composer = await (await request.get(`/stewards/email/campaigns?draft=${id}`, { headers: { cookie } })).text();
  expect(composer).toContain("Everyone eligible");
  expect(composer).toContain('data-kind="circle"');
  expect(composer).toContain('data-kind="interest"');
  expect(composer).toContain("+ Add filter");

  // A brand-new campaign has no filters.
  const fresh = await (await request.get("/stewards/email/campaigns", { headers: { cookie } })).text();
  expect(fresh).not.toMatch(/data-kind="(circle|role|interest)"/);
});

test("1.8: the front door welcomes visitors with Apply / Activate / Login; the login page stays plain", async ({
  request,
}) => {
  const front = await request.get("/stewards/apply");
  expect(front.status()).toBe(200);
  const html = await front.text();
  expect(html).toContain("Welcome to the WEAll Canada Stewards Platform");
  expect(html).toContain('href="#apply"');
  expect(html).toContain('href="/stewards/activate"');
  expect(html).toContain('href="/stewards/login"');
  expect(html).toContain('id="apply"');
  expect(html).toContain('id="apply-form"');
  // Welcome comes before the form.
  expect(html.indexOf("Welcome to the WEAll Canada")).toBeLessThan(html.indexOf('id="apply-form"'));

  for (const path of ["/", "/stewards"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(res.headers().location).toBe("/stewards/apply");
  }

  const loginHtml = await (await request.get("/stewards/login")).text();
  expect(loginHtml).not.toContain("Welcome to the WEAll Canada Stewards Platform");
});

test("1.9: inbox senders who are stewards link to their directory card", async ({ request }) => {
  const { cookie } = await login(request, "admin@weallcanada.local");
  const html = await (await request.get("/stewards/email?tab=inbox&thread=101", { headers: { cookie } })).text();
  expect(html).toContain('href="/stewards/directory#steward-3"');
  expect(html).toContain("(steward)");

  // Outside senders stay plain text.
  const outside = await (await request.get("/stewards/email?tab=inbox&thread=1", { headers: { cookie } })).text();
  const header = outside.match(/class="thread-pane__header"[\s\S]*?<\/header>/)?.[0] ?? "";
  expect(header).toContain("partner@example.org");
  expect(header).not.toContain("/stewards/directory#steward-");

  const dir = await (await request.get("/stewards/directory", { headers: { cookie } })).text();
  expect(dir).toContain('id="steward-3"');
});

test("1.10: directory sorts by name first and can show only my connections", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const connect = await request.post("/api/connections", {
    headers: json(maya.cookie),
    data: { toUserId: 1, strength: 2, reasons: ["work"] },
  });
  expect(connect.status()).toBe(200);

  const all = await (await request.get("/stewards/directory", { headers: { cookie: maya.cookie } })).text();
  expect(all).toContain("Name A–Z");
  expect(all).toContain("Newest first");
  expect(all).toContain("Region");
  expect(all).toContain("Most shared interests");
  expect(all).toMatch(/aria-current="true"[^>]*>\s*Name A–Z/);

  // Default order is by name (checked on plain-ASCII names, which sort the same everywhere).
  const names = [...all.matchAll(/class="dir-card" id="steward-\d+" data-id="\d+" data-name="([^"]*)"/g)]
    .map((m) => m[1].toLowerCase())
    .filter((n) => /^[a-z0-9 .'-]+$/.test(n));
  expect(names.length).toBeGreaterThan(2);
  expect(names).toEqual([...names].sort());

  const mine = await (await request.get("/stewards/directory?connections=1", { headers: { cookie: maya.cookie } })).text();
  expect(mine).toContain('name="connections" value="1" checked');
  expect(mine).toContain('id="steward-1"');
  const countOf = (html: string) => (html.match(/class="dir-card"/g) ?? []).length;
  expect(countOf(mine)).toBeLessThanOrEqual(countOf(all));

  for (const sort of ["newest", "region", "shared"]) {
    const res = await request.get(`/stewards/directory?sort=${sort}`, { headers: { cookie: maya.cookie } });
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(countOf(html)).toBe(countOf(all));
  }
});
