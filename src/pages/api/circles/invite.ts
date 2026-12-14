import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import {
  getCircleBySlug,
  respondCircleInvitation,
  sendCircleInvitation,
  userIsCircleMember,
} from "../../../lib/db";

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
  const action = String(body.action ?? "send");

  if (action === "accept" || action === "decline") {
    const invitationId = Number(body.invitationId);
    if (!Number.isFinite(invitationId) || invitationId <= 0) {
      return Response.json({ error: "Missing invitation." }, { status: 400 });
    }
    const result = await respondCircleInvitation({
      invitationId,
      userId: user.id,
      decision: action === "accept" ? "accepted" : "declined",
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ ok: true, circleSlug: result.circleSlug });
  }

  const slug = String(body.slug ?? "").trim();
  const invitedUserId = Number(body.userId);
  const message = String(body.message ?? "");

  if (!slug) return Response.json({ error: "Missing circle." }, { status: 400 });
  if (!Number.isFinite(invitedUserId) || invitedUserId <= 0) {
    return Response.json({ error: "Select a steward to invite." }, { status: 400 });
  }

  const circle = await getCircleBySlug(slug, user.id);
  if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });

  const isMember = await userIsCircleMember(circle.id, user.id);
  if (!isMember && !hasRole(user, "admin")) {
    return Response.json({ error: "Only circle members, leads, or admins can send invitations." }, { status: 403 });
  }

  const result = await sendCircleInvitation({
    circleId: circle.id,
    invitedUserId,
    invitedBy: user.id,
    message,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ ok: true });
};
