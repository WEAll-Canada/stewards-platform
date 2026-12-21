import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import {
  aimsDomainVersionCircle,
  canApproveAimsDomain,
  proposeAimsDomain,
  reviewAimsDomain,
  userIsCircleMember,
} from "../../../lib/db";
import { RICH_TEXT_MAX, cleanRichText, richTextIsEmpty } from "../../../lib/rich-text";

// Purpose/Aim & Domain (Roadmap 3.4).
// - propose: any circle member or admin. Goes live straight away if they could approve it (Q3.6).
// - approve / decline: admins, or named roles of the parent circle (Central Circle for top-level
//   circles; Central Circle's own named roles for Central Circle) (Q3.1, Q3.2).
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
  const action = String(body.action ?? "");
  const viewer = { id: user.id, isAdmin: hasRole(user, "admin") };

  if (action === "propose") {
    const circleId = Number(body.circleId);
    if (!Number.isInteger(circleId) || circleId <= 0) {
      return Response.json({ error: "Missing circle." }, { status: 400 });
    }
    const member = await userIsCircleMember(circleId, user.id);
    if (!member && !viewer.isAdmin) {
      return Response.json({ error: "Only members of this circle can change its Purpose/Aim & Domain." }, { status: 403 });
    }
    const rawAims = String(body.aims ?? "");
    const rawDomain = String(body.domain ?? "");
    if (rawAims.length > RICH_TEXT_MAX || rawDomain.length > RICH_TEXT_MAX) {
      return Response.json({ error: "That’s too long. Please shorten it." }, { status: 400 });
    }
    const aimsHtml = cleanRichText(rawAims);
    const domainHtml = cleanRichText(rawDomain);
    if (richTextIsEmpty(aimsHtml) || richTextIsEmpty(domainHtml)) {
      return Response.json({ error: "Please fill in both Purpose/Aim and Domain." }, { status: 400 });
    }
    const result = await proposeAimsDomain({ circleId, aimsHtml, domainHtml, actor: viewer });
    return Response.json({ ok: true, ...result });
  }

  if (action === "approve" || action === "decline") {
    const versionId = Number(body.versionId);
    if (!Number.isInteger(versionId) || versionId <= 0) {
      return Response.json({ error: "Missing proposed change." }, { status: 400 });
    }
    const circleId = await aimsDomainVersionCircle(versionId);
    if (!circleId) return Response.json({ error: "That proposed change no longer exists." }, { status: 404 });
    if (!(await canApproveAimsDomain(circleId, viewer))) {
      return Response.json(
        { error: "Only the parent circle’s named roles or an admin can approve this." },
        { status: 403 },
      );
    }
    const result = await reviewAimsDomain({
      versionId,
      decision: action === "approve" ? "approved" : "declined",
      note: String(body.note ?? "").trim(),
      actorId: user.id,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: 409 });
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
};
