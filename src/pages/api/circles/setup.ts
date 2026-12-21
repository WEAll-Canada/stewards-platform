import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { finishCircleSetup, getCircleBySlug, logActivity } from "../../../lib/db";

// Finish a new circle's setup (Roadmap 4.3, 4.5). Only the circle's named roles or an admin.
// Refused until the minimum from Q4.2 is in place: name, Aims, Domain, a Leader and a parent
// circle (Central Circle by default). A new circle's first Purpose/Aim & Domain still need the parent
// circle's approval (Q4.3); until then the circle shows "Waiting for approval".
export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  const body = (input ?? {}) as Record<string, unknown>;
  const slug = String(body.slug ?? "").trim();
  const circle = slug ? await getCircleBySlug(slug, user.id) : null;
  if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });
  if (circle.membership !== "lead" && !hasRole(user, "admin")) {
    return Response.json({ error: "Only this circle’s named roles or an admin can finish its setup." }, { status: 403 });
  }
  if (String(body.action ?? "") !== "finish") {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }

  const result = await finishCircleSetup(circle.id);
  if (!result.ok) {
    return Response.json(
      { error: `Before finishing setup, ${circle.name} still needs ${joinList(result.missing)}.`, missing: result.missing },
      { status: 400 },
    );
  }
  await logActivity({
    actorId: user.id,
    action: "circle.setup_finished",
    subjectType: "circle",
    subjectId: String(circle.id),
    detail: `Finished setting up ${circle.name}.`,
  });
  return Response.json({ ok: true, slug: circle.slug });
};

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
