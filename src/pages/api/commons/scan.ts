import type { APIRoute } from "astro";
import { CORE_RESOURCES, insideFolder, scanMeetingNotes } from "../../../lib/commons";
import {
  addCommonsResource,
  circleMeetingNotesText,
  commonsSuggestionExists,
  ensureCoreResources,
  getCoreResource,
  listCommonsResources,
} from "../../../lib/db";
import { circleAccess, notFound, readJson, signedInUser } from "../../../lib/commons-access";

/**
 * Read this circle's meeting notes (every document in its Meeting Notes folder, at any depth, plus
 * the notes made from its meetings in Phase 7) and add suggestions to Pending Approval: updates to built-in resources, and proposed new ones.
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
  const folder = await getCoreResource(circleId, "meeting_notes");
  const rows = folder ? await listCommonsResources(circleId, user.id, false) : [];
  const inFolder = folder ? insideFolder(rows, folder.id) : new Set<number>();
  const notesText = [
    folder?.body ?? "",
    ...rows.filter((r) => r.status === "approved" && !r.is_folder && inFolder.has(r.id)).map((r) => r.body),
    ...(await circleMeetingNotesText(circleId)),
  ].join("\n");
  const suggestions = scanMeetingNotes(notesText);

  const targets = new Map<string, { id: number; title: string }>();
  for (const core of CORE_RESOURCES) {
    if (core.folder) continue;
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
