import type { APIRoute } from "astro";
import { resourceType } from "../../../lib/commons";
import { listPublicCommonsResources } from "../../../lib/db";

/**
 * Public resources as JSON (Q6.3): the hook for the separate public website to list them later.
 * Only items marked Public and approved; no sign-in needed.
 */
export const GET: APIRoute = async ({ url }) => {
  const rows = await listPublicCommonsResources();
  const origin = url.origin;
  const items = rows.map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary,
    type: resourceType(r).label,
    circle: r.circle_name,
    tags: r.tags ? r.tags.split("|") : [],
    url: `${origin}/commons/${r.id}`,
    link: r.kind === "link" ? r.url : null,
    file: r.file_name ? `${origin}/api/commons/file/${r.id}` : null,
    updatedAt: r.updated_at,
  }));
  return Response.json(
    { items },
    { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
  );
};
