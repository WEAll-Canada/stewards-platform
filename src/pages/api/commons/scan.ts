import type { APIRoute } from "astro";
import { CORE_RESOURCES, scanMeetingNotes } from "../../../lib/commons";
import {
  addCommonsResource,
  commonsSuggestionExists,
  ensureCoreResources,
  getCoreResource,
} from "../../../lib/db";
import { circleAccess, notFound, readJson, signedInUser } from "../../../lib/commons-access";

/**
 * Read this circle's Meeting Notes and add suggestions to Pending Approval:
 * updates to built-in resources, and proposed new resources.
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const circleId = Number(body.circleId);
  if (!Number.isInteger(circleId) || circleId <= 0) return notFound();
  const access = await circleAccess(user, circleId);
  if (!access.canView) return notFound();

  await ensureCoreResources(circleId);
  const notes = await getCoreResource(circleId, "meeting_notes");
  const suggestions = scanMeetingNotes(notes?.body ?? "");

  const targets = new Map<string, { id: number; title: string }>();
  for (const core of CORE_RESOURCES) {
    const row = await getCoreResource(circleId, core.key);
    if (row) targets.set(core.key, { id: row.id, title: row.title });
  }

  let added = 0;
  let skipped = 0;
  for (const s of suggestions) {
    const target = s.type === "update" ? targets.get(s.target) : undefined;
    if (s.type === "update" && !target) continue;
    const exists = await commonsSuggestionExists({
      circleId,
      updateOfId: target?.id ?? null,
      title: s.title,
      body: s.body,
    });
    if (exists) {
      skipped += 1;
      continue;
    }
    await addCommonsResource({
      circleId,
      title: s.type === "update" ? `Update: ${target!.title}` : s.title,
      kind: s.type === "new" && s.url ? "link" : "document",
      url: s.type === "new" ? s.url : "",
      summary: s.type === "update" ? "" : "Suggested from meeting notes.",
      body: s.body,
      tags: "",
      status: "pending",
      updateOfId: target?.id ?? null,
      source: "meeting_notes",
      createdBy: user.id,
    });
    added += 1;
  }

  return Response.json({ ok: true, found: suggestions.length, added, skipped });
};
