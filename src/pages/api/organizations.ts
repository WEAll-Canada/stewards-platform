import type { APIRoute } from "astro";
import { normalizeAvatarInput } from "../../lib/avatars";
import { currentUser } from "../../lib/auth";
import { createNetworkOrganization, listNetworkOrganizations } from "../../lib/db";
import { checkSubmission } from "../../lib/protect";

export const GET: APIRoute = async () => {
  const organizations = await listNetworkOrganizations();
  return Response.json({ organizations });
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const user = await currentUser(request);
  // Signed-in members can add orgs without Turnstile; public join flow still uses it.
  if (!(user && user.status === "active")) {
    const check = await checkSubmission(clientAddress, body.turnstileToken);
    if (!check.ok) return Response.json({ error: check.error }, { status: check.status });
  }

  const name = String(body.name ?? "").trim();
  const website = String(body.website ?? "").trim();
  const description = String(body.description ?? "").trim();
  const avatar = normalizeAvatarInput(String(body.avatar_url ?? ""));
  if (!avatar.ok) return Response.json({ error: avatar.error }, { status: 400 });

  if (!name) {
    return Response.json({ error: "Organization name is required." }, { status: 400 });
  }
  if (name.length > 200 || website.length > 500 || description.length > 2000) {
    return Response.json({ error: "One of the fields is too long." }, { status: 400 });
  }

  const excludeFromDirectory =
    body.exclude_from_directory === true ||
    body.exclude_from_directory === 1 ||
    body.exclude_from_directory === "1" ||
    body.exclude_from_directory === "on";

  const organization = await createNetworkOrganization({
    name,
    website,
    description,
    avatar_url: avatar.value,
    exclude_from_directory: excludeFromDirectory,
  });
  return Response.json({ ok: true, organization }, { status: 201 });
};
