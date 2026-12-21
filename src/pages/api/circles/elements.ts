import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { isStandardUnitKey, optionalElement, orderedUnits } from "../../../lib/circle-elements";
import {
  addCircleElement,
  getCircleBySlug,
  listCircleElements,
  logActivity,
  removeCircleElement,
  saveCircleElement,
  saveCircleLayout,
} from "../../../lib/db";
import { RICH_TEXT_MAX, cleanRichText } from "../../../lib/rich-text";

// Optional circle elements (Roadmap Phase 4).
// order: save the order of the page's sections and which add-ons sit beside the one above (Q4.7).
// add / remove / save: the circle's named roles and site admins, no approval needed (Q4.6).
// Every change goes in the activity log. Standard elements (Aims, Domain…) can't be removed.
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
  const key = String(body.key ?? "").trim();

  const circle = slug ? await getCircleBySlug(slug, user.id) : null;
  if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });
  if (circle.membership !== "lead" && !hasRole(user, "admin")) {
    return Response.json(
      { error: "Only this circle’s named roles or an admin can change its elements." },
      { status: 403 },
    );
  }

  if (action === "order") {
    // Every section the circle has, in the new order, each listed once.
    const current = orderedUnits(await listCircleElements(circle.id));
    const allowed = new Map(current.map((u) => [u.key, u]));
    const raw = Array.isArray(body.order) ? body.order : [];
    const items = raw.map((item) => {
      const o = (item ?? {}) as Record<string, unknown>;
      return { key: String(o.key ?? ""), beside: Boolean(o.beside) };
    });
    const keys = new Set(items.map((i) => i.key));
    if (items.length !== allowed.size || keys.size !== items.length || ![...keys].every((k) => allowed.has(k))) {
      return Response.json({ error: "The page changed in the meantime. Please reload and try again." }, { status: 409 });
    }
    // Standard clusters always get their own row, and the first section can't sit beside anything.
    const cleaned = items.map((i, index) => ({
      key: i.key,
      beside: index > 0 && i.beside && !isStandardUnitKey(i.key),
    }));
    await saveCircleLayout(circle.id, cleaned, user.id);
    await logActivity({
      actorId: user.id,
      action: "circle.layout_updated",
      subjectType: "circle",
      subjectId: String(circle.id),
      detail: `Changed the order of sections on ${circle.name}’s page.`,
    });
    return Response.json({ ok: true });
  }

  const element = optionalElement(key);
  if (!element) {
    return Response.json(
      { error: "That element is standard on every circle and can’t be added or removed." },
      { status: 400 },
    );
  }

  const log = (verb: string, detail: string) =>
    logActivity({
      actorId: user.id,
      action: `circle.element_${verb}`,
      subjectType: "circle",
      subjectId: String(circle.id),
      detail,
    });

  if (action === "add") {
    await addCircleElement(circle.id, key, user.id);
    await log("added", `Added “${element.label}” to ${circle.name}.`);
    return Response.json({ ok: true });
  }

  if (action === "remove") {
    await removeCircleElement(circle.id, key);
    await log("removed", `Removed “${element.label}” from ${circle.name}.`);
    return Response.json({ ok: true });
  }

  if (action === "save") {
    if (element.kind === "soon") {
      return Response.json({ error: `${element.label} is coming soon; there’s nothing to fill in yet.` }, { status: 400 });
    }
    if (element.kind === "forum") {
      return Response.json({ error: "Forums are added in the Forum section of the circle page." }, { status: 400 });
    }
    if (element.kind === "welcome") {
      const text = String(body.text ?? "");
      if (text.length > 4000) return Response.json({ error: "That’s too long. Please shorten it." }, { status: 400 });
      await saveCircleElement({ circleId: circle.id, key, welcomeText: text, actorId: user.id });
    } else if (element.kind === "date") {
      const date = String(body.date ?? "").trim();
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return Response.json({ error: "Please pick a date." }, { status: 400 });
      }
      await saveCircleElement({ circleId: circle.id, key, valueDate: date || null, actorId: user.id });
    } else {
      const raw = String(body.html ?? "");
      if (raw.length > RICH_TEXT_MAX) return Response.json({ error: "That’s too long. Please shorten it." }, { status: 400 });
      await saveCircleElement({ circleId: circle.id, key, bodyHtml: cleanRichText(raw), actorId: user.id });
    }
    await log("updated", `Updated “${element.label}” in ${circle.name}.`);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
};
