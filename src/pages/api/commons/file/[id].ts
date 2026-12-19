import type { APIRoute } from "astro";
import { canSeeResource, circleAccess, notFound, signedInUser } from "../../../../lib/commons-access";
import { uploadTypeFor } from "../../../../lib/commons";
import { getCommonsFile, getCommonsResource } from "../../../../lib/db";

/**
 * Download an uploaded Commons file. Circle members and admins can open the circle's files;
 * any steward can open files shared with all stewards; anyone can open Public ones (Q6.3).
 * PDFs, plain text, common images, audio and video open in the browser; everything else
 * downloads. Files are sandboxed so an uploaded file can't run code on this site.
 */
export const GET: APIRoute = async ({ request, params, url }) => {
  const row = await getCommonsResource(Number(params.id));
  const isPublic = !!row && row.visibility === "public" && row.status === "approved";
  if (!isPublic) {
    const user = await signedInUser(request);
    if (user instanceof Response) return user;
    if (!row || !row.file_name) return notFound();
    if (!canSeeResource(row, await circleAccess(user, row.circle_id))) return notFound();
  }
  if (!row || !row.file_name) return notFound();

  const file = await getCommonsFile(row.id);
  if (!file) return notFound();

  const type = uploadTypeFor(file.fileName);
  const inline = !!type?.inline && url.searchParams.get("download") !== "1";
  const headers = new Headers({
    "Content-Type": type?.type ?? "application/octet-stream",
    "Content-Length": String(file.bytes.length),
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.fileName.replace(/"/g, "")}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": isPublic ? "public, max-age=300" : "private, no-cache",
  });
  // PDFs need the browser's own viewer; everything else is fully sandboxed.
  if (!file.fileName.toLowerCase().endsWith(".pdf")) {
    headers.set("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  }
  return new Response(file.bytes, { headers });
};
