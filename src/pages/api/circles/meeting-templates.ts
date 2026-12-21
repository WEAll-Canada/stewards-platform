import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import {
  createCustomMeetingTemplate,
  getCircleBySlug,
  logActivity,
  removeCustomMeetingTemplate,
  saveStandardMeetingTemplate,
  updateCustomMeetingTemplate,
} from "../../../lib/db";
import { MEETING_TYPE_LABELS, isMeetingType, plainTextToTemplateHtml, standardTemplate } from "../../../lib/meeting-notes";
import { RICH_TEXT_MAX, cleanRichText, richTextIsEmpty } from "../../../lib/rich-text";

// Meeting notes templates (Roadmap 4.4; decisions Q4.8–Q4.10). The circle's named roles and site
// admins can change them; every change goes in the activity log.
// - save: a standard type (kind internal/external/loose) or a custom template (id). Saving a
//   standard type empty, or unchanged from the standard text, goes back to the standard text.
// - create: a custom template with its own name.
// - remove: a custom template (the three standard ones stay).
// `text` (plain text, from the Commons meeting notes page) can be sent instead of `html`.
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
  const slug = String(body.slug ?? "").trim();
  const circle = slug ? await getCircleBySlug(slug, user.id) : null;
  if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });
  if (circle.membership !== "lead" && !hasRole(user, "admin")) {
    return Response.json(
      { error: "Only this circle’s named roles or an admin can change its meeting notes templates." },
      { status: 403 },
    );
  }

  const raw = body.text !== undefined ? plainTextToTemplateHtml(String(body.text)) : String(body.html ?? "");
  if (raw.length > RICH_TEXT_MAX) return Response.json({ error: "That’s too long. Please shorten it." }, { status: 400 });
  const cleaned = cleanRichText(raw);
  const empty = richTextIsEmpty(cleaned);
  const log = (verb: string, detail: string) =>
    logActivity({
      actorId: user.id,
      action: `circle.meeting_template_${verb}`,
      subjectType: "circle",
      subjectId: String(circle.id),
      detail,
    });

  if (action === "save") {
    const kind = String(body.kind ?? "");
    if (isMeetingType(kind)) {
      const html = empty || cleaned === cleanRichText(standardTemplate(kind)) ? "" : cleaned;
      await saveStandardMeetingTemplate({ circleId: circle.id, kind, html, actorId: user.id });
      await log(
        "updated",
        html
          ? `Updated the ${MEETING_TYPE_LABELS[kind]} template of ${circle.name}.`
          : `${circle.name}’s ${MEETING_TYPE_LABELS[kind]} template went back to the standard one.`,
      );
      return Response.json({ ok: true, usesStandard: !html });
    }
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Missing template." }, { status: 400 });
    if (empty) return Response.json({ error: "Please write something in the template." }, { status: 400 });
    const result = await updateCustomMeetingTemplate({
      id,
      circleId: circle.id,
      name: String(body.name ?? ""),
      html: cleaned,
      actorId: user.id,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    await log("updated", `Updated the “${result.name}” meeting notes template of ${circle.name}.`);
    return Response.json({ ok: true });
  }

  if (action === "create") {
    if (empty) return Response.json({ error: "Please write something in the template." }, { status: 400 });
    const result = await createCustomMeetingTemplate({
      circleId: circle.id,
      name: String(body.name ?? ""),
      html: cleaned,
      actorId: user.id,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    await log("added", `Added the “${String(body.name ?? "").trim()}” meeting notes template to ${circle.name}.`);
    return Response.json({ ok: true, id: result.id });
  }

  if (action === "remove") {
    const name = await removeCustomMeetingTemplate(Number(body.id), circle.id);
    if (!name) return Response.json({ error: "That template no longer exists, or it’s a standard one." }, { status: 400 });
    await log("removed", `Removed the “${name}” meeting notes template from ${circle.name}.`);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
};
