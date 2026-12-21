import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import {
  circleSetupMissing,
  getCircleBySlug,
  getCircleFamily,
  logActivity,
  setCircleCreatedDate,
  setCircleParent,
  updateCircleDetails,
} from "../../../lib/db";
import { RICH_TEXT_MAX, cleanRichText } from "../../../lib/rich-text";

// Circle details (client revisions 2026-12-21): any member who holds a role in the circle, or a
// site admin, can change them. Fields left out of the request keep their current value.
// About this circle's two approval boxes are trust-based: whoever edits can tick either one, and
// changing the text never unticks them. The Created date stays admins-only.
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
  if (!slug) return Response.json({ error: "Missing circle." }, { status: 400 });

  const circle = await getCircleBySlug(slug, user.id);
  if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });

  const isAdmin = hasRole(user, "admin");
  const canEdit = circle.membership === "lead" || isAdmin;
  if (!canEdit) {
    return Response.json(
      { error: "Only members who hold a role in this circle, or an admin, can edit its details." },
      { status: 403 },
    );
  }

  const enabledModules = Array.isArray(body.enabledModules)
    ? body.enabledModules.map((m) => String(m))
    : undefined;

  let aboutHtml: string | undefined;
  if (body.aboutHtml !== undefined) {
    const raw = String(body.aboutHtml ?? "");
    if (raw.length > RICH_TEXT_MAX) {
      return Response.json({ error: "About this circle is too long. Please shorten it." }, { status: 400 });
    }
    aboutHtml = cleanRichText(raw);
  }

  // Setup can only be finished once the minimum is in place (Roadmap 4.5, Q4.2). If it isn't,
  // the details are still saved and the circle stays "setup not finished".
  let setupCompleted = body.setupCompleted !== undefined ? Boolean(body.setupCompleted) : undefined;
  let missing: string[] = [];
  if (setupCompleted && circle.setup_completed === 0) {
    missing = await circleSetupMissing(circle.id);
    if (missing.length) setupCompleted = undefined;
  }

  const result = await updateCircleDetails(circle.id, {
    name: String(body.name ?? circle.name),
    description: String(body.description ?? circle.description),
    welcomeNote: body.welcomeNote !== undefined ? String(body.welcomeNote) : undefined,
    resourcesBlurb: String(body.resourcesBlurb ?? circle.resources_blurb),
    howToJoin: body.howToJoin !== undefined ? String(body.howToJoin) : undefined,
    enabledModules,
    setupCompleted,
    status: String(body.status ?? circle.status) as "active" | "dormant",
    colorToken: String(body.colorToken ?? circle.color_token),
    aboutHtml,
    aboutApprovedCircle: body.aboutApprovedCircle !== undefined ? Boolean(body.aboutApprovedCircle) : undefined,
    aboutApprovedParent: body.aboutApprovedParent !== undefined ? Boolean(body.aboutApprovedParent) : undefined,
  });

  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  // Subcircle of: role holders and admins (Central Circle has no parent). Only when it changed.
  if (body.parentId !== undefined && circle.slug !== "central") {
    const raw = body.parentId;
    const parentId = raw === null || raw === "" ? null : Number(raw);
    if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
      return Response.json({ error: "Pick the circle this one is a subcircle of." }, { status: 400 });
    }
    const family = await getCircleFamily(circle.id);
    const current = family.parent?.id ?? null;
    if (parentId !== current) {
      const moved = await setCircleParent({ circleId: circle.id, parentId, actorId: user.id });
      if (!moved.ok) return Response.json({ error: moved.error }, { status: 400 });
    }
  }

  // Created date: admins only (for circles that existed before this site went live).
  if (body.createdOn !== undefined && isAdmin) {
    const raw = String(body.createdOn ?? "").trim();
    if (raw && raw !== circle.created_on) {
      const d = new Date(`${raw}T12:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) {
        return Response.json({ error: "Pick a valid Created date." }, { status: 400 });
      }
      if (raw > new Date().toISOString().slice(0, 10)) {
        return Response.json({ error: "The Created date can't be in the future." }, { status: 400 });
      }
      await setCircleCreatedDate({ circleId: circle.id, circleName: result.name, date: raw, actorId: user.id });
    }
  }

  await logActivity({
    actorId: user.id,
    action: "circle.updated",
    subjectType: "circle",
    subjectId: String(circle.id),
    detail: `Updated circle details of “${result.name}”.`,
  });
  return Response.json({
    ok: true,
    slug: circle.slug,
    ...(missing.length ? { setupCompleted: false, missing } : {}),
  });
};
