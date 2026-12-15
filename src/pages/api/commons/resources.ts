import type { APIRoute } from "astro";
import { MAX_UPLOAD_BYTES, cleanFileName, formatBytes, isHttpUrl, parseTags, uploadTypeFor } from "../../../lib/commons";
import {
  addCommonsFile,
  addCommonsResource,
  deleteCommonsResource,
  getCommonsResource,
  updateCommonsResource,
} from "../../../lib/db";
import { circleAccess, forbidden, notFound, readJson, signedInUser } from "../../../lib/commons-access";

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/**
 * Add a resource: written here (document), uploaded from a computer (file, sent as
 * multipart form data), or a link to a document elsewhere.
 * Leads/admins publish directly; members' resources wait for approval.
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

  const kind = body.kind === "link" ? "link" : body.kind === "file" ? "file" : "document";
  const title = str(body.title, 200);
  const url = str(body.url, 500);
  const summary = str(body.summary, 500);
  let text = str(body.body, 20000);
  const tags = parseTags(String(body.tags ?? "")).join("|");

  if (!title) return Response.json({ error: "Give the resource a title." }, { status: 400 });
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
        { error: "That kind of file can't be uploaded. Use PDF, Word, Excel, PowerPoint, OpenDocument, text, CSV or an image." },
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
    body: text,
    tags,
    status,
    createdBy: user.id,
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

/** Edit a resource. Built-in resources: any circle member edits the text, only leads/admins rename. */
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

  await updateCommonsResource(row.id, {
    title,
    url,
    summary: str(body.summary ?? row.summary, 500),
    body: row.file_name ? row.body : str(body.body ?? row.body, 20000),
    tags: parseTags(String(body.tags ?? row.tags)).join("|"),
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

  await deleteCommonsResource(row.id);
  return Response.json({ ok: true });
};
