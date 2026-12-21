import "./sample-data";
import { expect, test } from "@playwright/test";
import { describeRepeat, repeatOccurrences } from "../src/lib/events";

// Roadmap 5.5 / Q5.5 (src/docs/ROADMAP.md): repeating events, weekly / every 2 weeks / monthly on
// the same weekday, with an end date. Each meeting is its own event; a submitted series is
// approved or declined as a whole. Maya (100) is a plain member of Knowledge Building (2).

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

test("5.5: weekly, every 2 weeks and monthly dates; the end date is included", () => {
  const weekly = repeatOccurrences("2027-01-05T17:00:00Z", "2027-01-05T18:00:00Z", "weekly", "2027-01-26");
  expect(weekly.map((o) => o.startsAt)).toEqual([
    "2027-01-05T17:00:00Z", "2027-01-12T17:00:00Z", "2027-01-19T17:00:00Z", "2027-01-26T17:00:00Z",
  ]);
  expect(weekly[3].endsAt).toBe("2027-01-26T18:00:00Z");

  const fortnightly = repeatOccurrences("2027-01-05T17:00:00Z", null, "biweekly", "2027-02-01");
  expect(fortnightly.map((o) => o.startsAt)).toEqual(["2027-01-05T17:00:00Z", "2027-01-19T17:00:00Z"]);
  expect(fortnightly[0].endsAt).toBeNull();

  // 2027-01-12 is the 2nd Tuesday of January.
  const monthly = repeatOccurrences("2027-01-12T17:00:00Z", null, "monthly", "2027-04-30");
  expect(monthly.map((o) => o.startsAt.slice(0, 10))).toEqual(["2027-01-12", "2027-02-09", "2027-03-09", "2027-04-13"]);
  // A 5th weekday counts as "last": 2027-03-31 is the last Wednesday of March.
  const last = repeatOccurrences("2027-03-31T17:00:00Z", null, "monthly", "2027-05-31");
  expect(last.map((o) => o.startsAt.slice(0, 10))).toEqual(["2027-03-31", "2027-04-28", "2027-05-26"]);

  expect(describeRepeat("monthly", "2027-01-12T17:00:00Z", "2027-04-30")).toBe(
    "Monthly on the 2nd Tuesday until 2027-04-30",
  );
  expect(describeRepeat("biweekly", "2027-01-05T17:00:00Z", null)).toBe("Every 2 weeks on Tuesdays");
});

test("5.5: a repeating event needs a sensible end date", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const base = { title: "Repeat check", startsAt: "2027-05-04T17:00:00Z", visibility: "stewards", eventType: "internal" };
  const noUntil = await request.post("/api/events", { headers: json(admin), data: { ...base, repeat: "weekly" } });
  expect(noUntil.status()).toBe(400);
  const before = await request.post("/api/events", {
    headers: json(admin),
    data: { ...base, repeat: "weekly", repeatUntil: "2027-05-01" },
  });
  expect(before.status()).toBe(400);
  const tooLong = await request.post("/api/events", {
    headers: json(admin),
    data: { ...base, repeat: "weekly", repeatUntil: "2030-01-01" },
  });
  expect(tooLong.status()).toBe(400);
  const bad = await request.post("/api/events", {
    headers: json(admin),
    data: { ...base, repeat: "daily", repeatUntil: "2027-06-01" },
  });
  expect(bad.status()).toBe(400);
});

test("5.5: a member's weekly series waits as one item and is approved as a whole", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const title = `Maya weekly reading ${Date.now()}`;
  const res = await request.post("/api/events", {
    headers: json(maya),
    data: {
      title,
      startsAt: "2027-06-01T17:00:00Z",
      endsAt: "2027-06-01T18:00:00Z",
      visibility: "stewards",
      eventType: "loose",
      circleId: 2,
      repeat: "weekly",
      repeatUntil: "2027-06-22",
    },
  });
  expect(res.status()).toBe(201);
  const created = await res.json();
  expect(created).toMatchObject({ status: "pending", count: 4 });

  const admin = await login(request, "admin@weallcanada.local");
  const queue = await (await request.get("/stewards/events", { headers: { cookie: admin } })).text();
  const section = queue.match(/data-approval-queue[\s\S]*?<\/section>/)?.[0] ?? "";
  expect(section.split(title).length - 1).toBe(1);
  expect(section).toContain("4 meetings, approved or declined together");

  const ok = await request.post("/api/events/review", {
    headers: json(admin),
    data: { eventId: created.id, decision: "approved" },
  });
  expect(ok.status()).toBe(200);

  const theo = await login(request, "theo@demo.weall.local");
  const html = await (await request.get("/stewards/events", { headers: { cookie: theo } })).text();
  expect(html.split(`>${title}</strong>`).length - 1).toBe(4);
  expect(html).toContain("Weekly on Tuesdays until 2027-06-22");
});
