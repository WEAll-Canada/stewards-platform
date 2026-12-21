import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 6b (src/docs/ROADMAP.md): comments on Commons resources with @mentions (6.6) and
// the "Discussion" placeholder until forums exist (6.7). Decisions: Q6.7 (anyone signed in who can
// see it comments; public items: only stewards), Q6.8 (any steward can be mentioned; if they can't
// see it, the notice says so), Q6.9 (Discussion shows "Coming soon"), Q6.10 (author, named roles
// and admins delete).
//
// Sample data: Policy (id 3); Owen (107) is a plain Policy member; Jonas (109) and Alex (3) aren't
// in Policy.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.7.${process.pid % 250}.${++visitor}` });
const POLICY = 3;

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const page = async (request: any, cookie: string, path: string) =>
  (await request.get(path, { headers: { cookie } })).text();
const stamp = Date.now();

let circleOnly = 0;
let shared = 0;
let publicId = 0;
let owenComment = 0;
let jonasComment = 0;

test("6.6 / Q6.8: comments with @mentions notify the people mentioned", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const add = async (title: string, visibility: string) => {
    const res = await request.post("/api/commons/resources", {
      headers: json(admin),
      data: { circleId: POLICY, kind: "document", title, body: "Text", visibility },
    });
    expect(res.status()).toBe(200);
    return (await res.json()).id as number;
  };
  circleOnly = await add(`Comment me ${stamp}`, "circle");
  shared = await add(`Shared for comments ${stamp}`, "stewards");
  publicId = await add(`Public for comments ${stamp}`, "public");

  // Owen (a plain Policy member) mentions the admin, who can see it, and Alex, who can't.
  const owen = await login(request, "owen@demo.weall.local");
  const res = await request.post("/api/commons/comments", {
    headers: json(owen),
    data: {
      resourceId: circleOnly,
      body: `Thoughts, @Platform Admin and @Alex Steward? ${stamp}`,
      mentions: [1, 3, 109],
    },
  });
  expect(res.status()).toBe(200);
  owenComment = (await res.json()).id;

  // The comment shows on the page, with the mentions highlighted. (The Discussion button was a
  // "Coming soon" placeholder until Phase 9a connected Commons items to forums.)
  const html = await page(request, owen, `/stewards/commons/${circleOnly}`);
  expect(html).toContain(`id="comment-${owenComment}"`);
  expect(html).toContain('<span class="mention">@Platform Admin</span>');
  expect(html).toContain('<span class="mention">@Alex Steward</span>');
  expect(html).not.toContain("Discussion boards are coming soon");

  // The admin's notice links to the comment; Alex's says he can't open it and hides the title.
  const adminDash = await page(request, admin, "/stewards/dashboard");
  expect(adminDash).toContain(`Owen MacLeod mentioned you in a comment on “Comment me ${stamp}”`);
  expect(adminDash).toContain(`/stewards/commons/${circleOnly}#comment-${owenComment}`);
  const alex = await login(request, "alex@weallcanada.local");
  const alexDash = await page(request, alex, "/stewards/dashboard");
  expect(alexDash).toContain("mentioned you in a comment on a Policy resource you can&#39;t open");
  expect(alexDash).not.toContain(`Comment me ${stamp}`);

  // Jonas was in the list but not named in the text, so he gets nothing.
  const jonas = await login(request, "jonas@demo.weall.local");
  expect(await page(request, jonas, "/stewards/dashboard")).not.toContain("Owen MacLeod mentioned you");

  // The card in the Commons shows the comment count.
  const commons = await page(request, owen, "/stewards/commons?circle=policy");
  expect(commons).toMatch(new RegExp(`href="/stewards/commons/${circleOnly}#comments"[\\s\\S]*?1[\\s\\S]*?comment on`));
});

test("Q6.7: only people who can see a resource can comment, and public items need a steward", async ({ request, playwright, baseURL }) => {
  const jonas = await login(request, "jonas@demo.weall.local");
  // Not in Policy: can't comment on a circle-only item, can on one shared with all stewards.
  const blocked = await request.post("/api/commons/comments", {
    headers: json(jonas),
    data: { resourceId: circleOnly, body: "Let me in" },
  });
  expect(blocked.status()).toBe(404);
  const ok = await request.post("/api/commons/comments", {
    headers: json(jonas),
    data: { resourceId: shared, body: `Useful, thanks ${stamp}` },
  });
  expect(ok.status()).toBe(200);
  jonasComment = (await ok.json()).id;

  // Empty comments are refused.
  const empty = await request.post("/api/commons/comments", { headers: json(jonas), data: { resourceId: shared, body: "  " } });
  expect(empty.status()).toBe(400);

  // Signed out: can read the public item's page, but there's no comment box and posting is refused.
  const anon = await playwright.request.newContext({ baseURL });
  const pub = await anon.get(`/commons/${publicId}`, { headers: asVisitor() });
  expect(pub.status()).toBe(200);
  expect(await pub.text()).not.toContain("data-comment-form");
  const post = await anon.post("/api/commons/comments", {
    headers: { "Content-Type": "application/json", ...asVisitor() },
    data: { resourceId: publicId, body: "Hello" },
  });
  expect(post.status()).toBe(401);
  await anon.dispose();
});

test("Q6.10: the author, the circle's named roles or an admin can delete a comment", async ({ request }) => {
  const jonas = await login(request, "jonas@demo.weall.local");
  const owen = await login(request, "owen@demo.weall.local");
  const admin = await login(request, "admin@weallcanada.local");

  // Jonas can't see Owen's comment's resource at all; Owen can't delete Jonas's comment.
  expect((await request.delete("/api/commons/comments", { headers: json(jonas), data: { id: owenComment } })).status()).toBe(404);
  expect((await request.delete("/api/commons/comments", { headers: json(owen), data: { id: jonasComment } })).status()).toBe(403);

  // Owen sees a Delete button only on his own comment.
  const html = await page(request, owen, `/stewards/commons/${shared}`);
  expect(html).toContain(`id="comment-${jonasComment}"`);
  expect(html).not.toContain(`data-delete-comment="${jonasComment}"`);

  // His own: yes. An admin can remove anyone's.
  expect((await request.delete("/api/commons/comments", { headers: json(owen), data: { id: owenComment } })).status()).toBe(200);
  expect((await request.delete("/api/commons/comments", { headers: json(admin), data: { id: jonasComment } })).status()).toBe(200);
  expect(await page(request, admin, `/stewards/commons/${shared}`)).not.toContain(`id="comment-${jonasComment}"`);
});
