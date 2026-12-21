import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { NAMED_ROLES, isNamedRole, parseTermDate } from "../../../lib/circle-roles";
import {
  addCircleMemberDirect,
  assignCircleRole,
  getCircleBySlug,
  getUserNamedRoles,
  logActivity,
  removeCircleMember,
  removeCircleRole,
  setCircleCreatedDate,
  setCircleParent,
  setCircleStatus,
  setCircleRoleTerm,
} from "../../../lib/db";

// Manage a circle's members, named roles and parent circle.
// Members and roles: site admins and the circle's own named roles (Q2.3).
// Parent circle and active/dormant status from the admin Circles area: admins only (2.4, 2.6).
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
  const action = String(body.action ?? "");
  if (!slug) return Response.json({ error: "Missing circle." }, { status: 400 });

  const circle = await getCircleBySlug(slug, user.id);
  if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });

  const isAdmin = hasRole(user, "admin");
  const canManage = circle.membership === "lead" || isAdmin;
  if (!canManage) {
    return Response.json(
      { error: "Only the circle's Leader, Delegate, Facilitator, Secretary or an admin can do that." },
      { status: 403 },
    );
  }

  const fail = (error: string, status = 400) => Response.json({ error }, { status });

  if (action === "set_parent") {
    if (!isAdmin) return fail("Only admins can change a circle's parent.", 403);
    const raw = body.parentId;
    const parentId = raw === null || raw === "" || raw === undefined ? null : Number(raw);
    if (parentId !== null && !Number.isFinite(parentId)) return fail("Pick a parent circle.");
    const result = await setCircleParent({ circleId: circle.id, parentId, actorId: user.id });
    return result.ok ? Response.json({ ok: true }) : fail(result.error);
  }

  // "Created" date shown above Parent circle: admins only (for circles older than the site).
  if (action === "set_created") {
    if (!isAdmin) return fail("Only admins can change a circle's Created date.", 403);
    const raw = String(body.date ?? "").trim();
    let date: string | null = null;
    if (raw) {
      const d = new Date(`${raw}T12:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) {
        return fail("Pick a valid date.");
      }
      if (raw > new Date().toISOString().slice(0, 10)) return fail("The Created date can't be in the future.");
      if (raw < "1900-01-01") return fail("Pick a date after 1900.");
      date = raw;
    }
    await setCircleCreatedDate({ circleId: circle.id, circleName: circle.name, date, actorId: user.id });
    return Response.json({ ok: true, date });
  }

  if (action === "set_status") {
    if (!isAdmin) return fail("Only admins can change this here.", 403);
    const status = body.status;
    if (status !== "active" && status !== "dormant") return fail("Status must be active or dormant.");
    const result = await setCircleStatus({ circleId: circle.id, status, actorId: user.id });
    return result.ok ? Response.json({ ok: true }) : fail(result.error);
  }

  const targetUserId = Number(body.userId);
  if (!Number.isFinite(targetUserId) || targetUserId <= 0) return fail("Missing person.");

  if (action === "add") {
    const result = await addCircleMemberDirect(circle.id, targetUserId);
    if (!result.ok) return fail(result.error);
    await logActivity({
      actorId: user.id,
      action: "circle.member_added",
      subjectType: "circle",
      subjectId: String(circle.id),
      detail: `Added steward #${targetUserId} to ${circle.name}.`,
    });
    if (isNamedRole(body.role)) {
      const term = parseTermDate(body.termEndsOn);
      if (term === undefined) return fail("Term end date isn't a valid date.");
      const assigned = await assignCircleRole({
        circleId: circle.id,
        userId: targetUserId,
        role: body.role,
        termEndsOn: term,
        actorId: user.id,
      });
      if (!assigned.ok) return fail(`Added to the circle, but: ${assigned.error}`);
    }
    return Response.json({ ok: true });
  }

  if (action === "remove") {
    const result = await removeCircleMember(circle.id, targetUserId, { id: user.id, isAdmin });
    return result.ok ? Response.json({ ok: true }) : fail(result.error);
  }

  // Older "make lead / make member" request: lead = first free named role; member = no named roles.
  if (action === "set_role") {
    if (body.role === "lead") {
      const current = await getUserNamedRoles(circle.id, targetUserId);
      if (current.length > 0) return Response.json({ ok: true });
      for (const role of NAMED_ROLES) {
        const result = await assignCircleRole({ circleId: circle.id, userId: targetUserId, role, termEndsOn: null, actorId: user.id });
        if (result.ok) return Response.json({ ok: true });
        if (result.error.startsWith("Add that person")) return fail(result.error);
      }
      return fail("Every named role in this circle is already taken.");
    }
    if (body.role === "member") {
      for (const role of await getUserNamedRoles(circle.id, targetUserId)) {
        const result = await removeCircleRole({ circleId: circle.id, userId: targetUserId, role, actorId: user.id, actorIsAdmin: isAdmin });
        if (!result.ok) return fail(result.error);
      }
      return Response.json({ ok: true });
    }
    return fail("Role must be member or lead.");
  }

  if (action === "assign_role" || action === "remove_role" || action === "set_term") {
    if (!isNamedRole(body.role)) return fail("Pick a role: Leader, Delegate, Facilitator or Secretary.");
    const role = body.role;

    if (action === "remove_role") {
      const result = await removeCircleRole({
        circleId: circle.id,
        userId: targetUserId,
        role,
        actorId: user.id,
        actorIsAdmin: isAdmin,
      });
      return result.ok ? Response.json({ ok: true }) : fail(result.error);
    }

    const term = parseTermDate(body.termEndsOn);
    if (term === undefined) return fail("Term end date isn't a valid date.");
    const result =
      action === "assign_role"
        ? await assignCircleRole({ circleId: circle.id, userId: targetUserId, role, termEndsOn: term, actorId: user.id })
        : await setCircleRoleTerm({ circleId: circle.id, userId: targetUserId, role, termEndsOn: term, actorId: user.id });
    return result.ok ? Response.json({ ok: true }) : fail(result.error);
  }

  return fail("Unknown action.");
};
