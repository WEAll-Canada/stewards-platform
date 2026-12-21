import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import {
  TEXT_WIDGET_NAME_MAX,
  isTextWidgetKey,
  newTextWidgetKey,
  orderedWidgets,
  widgetDef,
} from "../../../lib/circle-elements";
import {
  addCircleElement,
  getCircleBySlug,
  listCircleElements,
  listRemovedCircleElementKeys,
  logActivity,
  removeCircleElement,
  saveCircleElement,
  saveCircleLayout,
} from "../../../lib/db";
import { RICH_TEXT_MAX, cleanRichText } from "../../../lib/rich-text";

// Circle page widgets (client revisions 2026-12-21; src/lib/circle-elements.ts).
// order: save the order of the widgets and which sit beside the one above.
// add: a widget type ("text" needs a name; a circle can have as many Text / Photo widgets as it
//   likes). Polls is "coming soon" and can't be added yet.
// remove / save: any widget on the page; save is for Text / Photo widgets (name and text).
// Who: members who hold a role in the circle, and site admins. Every change goes in the activity log.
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
      { error: "Only members who hold a role in this circle, or an admin, can change its widgets." },
      { status: 403 },
    );
  }

  const rows = await listCircleElements(circle.id);
  const current = orderedWidgets(rows, await listRemovedCircleElementKeys(circle.id));
  const onPage = new Map(current.map((u) => [u.key, u]));

  const log = (verb: string, detail: string) =>
    logActivity({
      actorId: user.id,
      action: verb === "layout" ? "circle.layout_updated" : `circle.element_${verb}`,
      subjectType: "circle",
      subjectId: String(circle.id),
      detail,
    });

  if (action === "order") {
    // Every widget the circle has, in the new order, each listed once.
    const raw = Array.isArray(body.order) ? body.order : [];
    const items = raw.map((item) => {
      const o = (item ?? {}) as Record<string, unknown>;
      return { key: String(o.key ?? ""), beside: Boolean(o.beside) };
    });
    const keys = new Set(items.map((i) => i.key));
    if (items.length !== onPage.size || keys.size !== items.length || ![...keys].every((k) => onPage.has(k))) {
      return Response.json({ error: "The page changed in the meantime. Please reload and try again." }, { status: 409 });
    }
    // The first widget can't sit beside anything.
    const cleaned = items.map((i, index) => ({ key: i.key, beside: index > 0 && i.beside }));
    await saveCircleLayout(circle.id, cleaned, user.id);
    await log("layout", `Changed the order of widgets on ${circle.name}’s page.`);
    return Response.json({ ok: true });
  }

  if (action === "add") {
    const def = widgetDef(key);
    if (!def) return Response.json({ error: "That isn’t a widget." }, { status: 400 });
    if (def.comingSoon) {
      return Response.json({ error: `${def.label} is coming soon and can’t be added yet.` }, { status: 400 });
    }
    if (def.type === "text") {
      const title = String(body.title ?? "").trim().replace(/\s+/g, " ");
      if (!title) return Response.json({ error: "Give the widget a name." }, { status: 400 });
      if (title.length > TEXT_WIDGET_NAME_MAX) {
        return Response.json({ error: `Keep the name under ${TEXT_WIDGET_NAME_MAX} characters.` }, { status: 400 });
      }
      const newKey = newTextWidgetKey();
      await addCircleElement(circle.id, newKey, user.id, title);
      await log("added", `Added the Text / Photo widget “${title}” to ${circle.name}.`);
      return Response.json({ ok: true, key: newKey });
    }
    if (onPage.has(def.type)) return Response.json({ error: `${def.label} is already on the page.` }, { status: 400 });
    await addCircleElement(circle.id, def.type, user.id);
    await log("added", `Added the ${def.label} widget to ${circle.name}.`);
    return Response.json({ ok: true, key: def.type });
  }

  const unit = onPage.get(key);
  if (!unit) return Response.json({ error: "That widget isn’t on this circle’s page." }, { status: 400 });

  if (action === "remove") {
    await removeCircleElement(circle.id, key);
    await log("removed", `Removed the widget “${unit.label}” from ${circle.name}.`);
    return Response.json({ ok: true });
  }

  if (action === "save") {
    if (!isTextWidgetKey(key)) {
      return Response.json({ error: "Only Text / Photo widgets have text to save." }, { status: 400 });
    }
    const title = String(body.title ?? unit.label).trim().replace(/\s+/g, " ");
    if (!title) return Response.json({ error: "Give the widget a name." }, { status: 400 });
    if (title.length > TEXT_WIDGET_NAME_MAX) {
      return Response.json({ error: `Keep the name under ${TEXT_WIDGET_NAME_MAX} characters.` }, { status: 400 });
    }
    const raw = String(body.html ?? "");
    if (raw.length > RICH_TEXT_MAX) return Response.json({ error: "That’s too long. Please shorten it." }, { status: 400 });
    await saveCircleElement({
      circleId: circle.id,
      key,
      bodyHtml: cleanRichText(raw),
      title,
      // Older Welcome statements and Review dates now live in the widget's text.
      welcomeText: key === "welcome" ? "" : undefined,
      valueDate: null,
      actorId: user.id,
    });
    await log("updated", `Updated the widget “${title}” in ${circle.name}.`);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
};
