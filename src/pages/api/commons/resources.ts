import type { APIRoute } from "astro";
import {
  MAX_UPLOAD_BYTES,
  cleanFileName,
  formatBytes,
  isHttpUrl,
  parseTags,
  parseVisibility,
  uploadTypeFor,
} from "../../../lib/commons";
import {
  addCommonsFile,
  addCommonsResource,
  countCommonsChildren,
  deleteCommonsResource,
  getCommonsResource,
  listCommonsResources,
  updateCommonsResource,
} from "../../../lib/db";
import type { CommonsResourceRow } from "../../../lib/db";
import { canSeeResource, circleAccess, forbidden, notFound, readJson, signedInUser } from "../../../lib/commons-access";
import type { CommonsAccess } from "../../../lib/commons-access";

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
// Folders can sit inside folders (Q6.1); this only guards against runaway depth.
const MAX_DEPTH = 12;

/**
 * Check a folder chosen to hold an item: it must be a folder in the same circle that this person
 * can see. Returns the folder id, null for the top level, or an error response.
 */
async function parentFolder(
  raw: unknown,
  circleId: number,
  access: CommonsAccess,
): Promise<number | null | Response> {
  const id = Number(raw);
  if (!raw || !Number.isInteger(id) || id <= 0) return null;
  const folder = await getCommonsResource(id);
  if (!folder || folder.circle_id !== circleId || !folder.is_folder || !canSeeResource(folder, access)) {
    return Response.json({ error: "That folder isn't available. Reload the page and try again." }, { status: 400 });
  }
  return folder.id;
}

/** Ids of a folder and everything inside it, at any depth (to stop a folder moving into itself). */
function folderAndInside(rows: CommonsResourceRow[], folderId: number): Set<number> {
  const out = new Set([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rows) {
      if (r.parent_id && out.has(r.parent_id) && !out.has(r.id)) {
        out.add(r.id);
        grew = true;
      }
    }
  }
  return out;
}

function depthOf(rows: CommonsResourceRow[], folderId: number | null): number {
  const byId = new Map(rows.map((r) => [r.id, r]));
  let depth = 0;
  let cur = folderId ? byId.get(folderId) : undefined;
  while (cur && depth <= MAX_DEPTH) {
    depth += 1;
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return depth;
}

/**
 * Add a resource: written here (document), uploaded from a computer (file, sent as
 * multipart form data), a link to a document elsewhere, or a folder (kind "folder").
 * Named roles/admins publish directly; members' items (folders too, Q6.2) wait for approval.
 * Optional: parentId (the folder it goes in) and visibility (circle, stewards or public).
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;

  let body: Record<string, unknown>;
  let file: File | null = null;
  if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return Response.json({ error: "The upload didn't come through. Try again." }, { status: 400 });
    }
    body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    const upload = form.get("file");
    file = upload instanceof File && upload.size > 0 ? upload : null;
  } else {
    const json = await readJson(request);
    if (json instanceof Response) return json;
    body = json;
  }

  const circleId = Number(body.circleId);
  if (!Number.isInteger(circleId) || circleId <= 0) return notFound();
  const access = await circleAccess(user, circleId);
  if (!access.canView) return notFound();

  const kind =
    body.kind === "link" ? "link" : body.kind === "file" ? "file" : body.kind === "folder" ? "folder" : "document";
  const title = str(body.title, 200);
  const url = str(body.url, 500);
  const summary = str(body.summary, 500);
  let text = str(body.body, 20000);
  const tags = parseTags(String(body.tags ?? "")).join("|");

  if (!title) {
    return Response.json({ error: kind === "folder" ? "Give the folder a name." : "Give the resource a title." }, { status: 400 });
  }
  const parentId = await parentFolder(body.parentId, circleId, access);
  if (parentId instanceof Response) return parentId;
  if (kind === "folder" && parentId) {
    const rows = await listCommonsResources(circleId, user.id, true);
    if (depthOf(rows, parentId) >= MAX_DEPTH) {
      return Response.json({ error: "Folders can't go any deeper here." }, { status: 400 });
    }
  }
  if (kind === "link" && !isHttpUrl(url)) {
    return Response.json({ error: "Add a link that starts with https://" }, { status: 400 });
  }
  if (kind === "document" && !text && !summary) {
    return Response.json({ error: "Write something in the document first." }, { status: 400 });
  }

  let fileBytes: Uint8Array | null = null;
  let fileType: ReturnType<typeof uploadTypeFor> = null;
  if (kind === "file") {
    if (!file) return Response.json({ error: "Choose a file to upload." }, { status: 400 });
    fileType = uploadTypeFor(file.name);
    if (!fileType) {
      return Response.json(
        { error: "Programs, scripts and web pages can't be uploaded, because opening them could run code. Any document, image, audio or video file is fine." },
        { status: 400 },
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return Response.json(
        { error: `That file is ${formatBytes(file.size)}. Files can be up to ${formatBytes(MAX_UPLOAD_BYTES)} — for bigger ones, link to a copy elsewhere.` },
        { status: 400 },
      );
    }
    fileBytes = new Uint8Array(await file.arrayBuffer());
    // Text files: keep their words so search can find them.
    if (fileType.text && !text) text = new TextDecoder().decode(fileBytes.subarray(0, 60000)).slice(0, 20000);
  }

  const status = access.canReview ? "approved" : "pending";
  const id = await addCommonsResource({
    circleId,
    title,
    kind: kind === "link" ? "link" : "document",
    url: kind === "link" ? url : "",
    summary,
    body: kind === "folder" ? "" : text,
    tags,
    status,
    createdBy: user.id,
    parentId,
    isFolder: kind === "folder",
    visibility: parseVisibility(body.visibility),
  });
  if (fileBytes && file && fileType) {
    await addCommonsFile({
      resourceId: id,
      fileName: cleanFileName(file.name),
      contentType: fileType.type,
      bytes: fileBytes,
    });
  }
  return Response.json({ ok: true, id, status });
};

/**
 * Edit a resource. Built-in resources: any circle member edits the text; only named roles/admins
 * rename them or change who can see them, and they always stay at the top level.
 * Optional: parentId (move to another folder, or the top level) and visibility.
 */
export const PATCH: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const row = await getCommonsResource(Number(body.id));
  if (!row) return notFound();
  const access = await circleAccess(user, row.circle_id);
  if (!access.canView) return notFound();

  const isCore = !!row.core_key;
  const isOwner = row.created_by === user.id;
  if (!isCore && !isOwner && !access.canReview) return forbidden("Only the person who added this, or a circle lead, can edit it.");

  let title = str(body.title, 200) || row.title;
  if (isCore && !access.canReview) title = row.title;
  const url = row.kind === "link" ? str(body.url ?? row.url, 500) : "";
  if (row.kind === "link" && !isHttpUrl(url)) {
    return Response.json({ error: "Add a link that starts with https://" }, { status: 400 });
  }

  let parentId = row.parent_id;
  if (!isCore && "parentId" in body) {
    const chosen = await parentFolder(body.parentId, row.circle_id, access);
    if (chosen instanceof Response) return chosen;
    if (chosen && row.is_folder) {
      const rows = await listCommonsResources(row.circle_id, user.id, true);
      if (folderAndInside(rows, row.id).has(chosen)) {
        return Response.json({ error: "A folder can't go inside itself." }, { status: 400 });
      }
      if (depthOf(rows, chosen) >= MAX_DEPTH) {
        return Response.json({ error: "Folders can't go any deeper here." }, { status: 400 });
      }
    }
    parentId = chosen;
  }
  const visibility =
    "visibility" in body && (!isCore || access.canReview) ? parseVisibility(body.visibility) : row.visibility;

  await updateCommonsResource(row.id, {
    title,
    url,
    summary: str(body.summary ?? row.summary, 500),
    body: row.file_name || row.is_folder ? row.body : str(body.body ?? row.body, 20000),
    tags: parseTags(String(body.tags ?? row.tags)).join("|"),
    parentId,
    visibility,
  });
  return Response.json({ ok: true });
};

/** Delete a resource (never a built-in one). */
export const DELETE: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const row = await getCommonsResource(Number(body.id));
  if (!row) return notFound();
  const access = await circleAccess(user, row.circle_id);
  if (!access.canView) return notFound();
  if (row.core_key) return forbidden("Built-in resources can be renamed, but not deleted.");
  if (row.created_by !== user.id && !access.canReview) return forbidden();
  if (row.is_folder && (await countCommonsChildren(row.id)) > 0) {
    return Response.json({ error: "This folder isn't empty. Move or delete what's inside it first." }, { status: 409 });
  }

  await deleteCommonsResource(row.id);
  return Response.json({ ok: true });
};
