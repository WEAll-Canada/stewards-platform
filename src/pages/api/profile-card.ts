import type { APIRoute } from "astro";
import { currentUser } from "../../lib/auth";
import { listNamedRolesForUser, listProfileCards } from "../../lib/db";
import { profilePopupData, rolesAcrossCircles } from "../../lib/profile-popup";

// Roadmap 9.4: what the profile pop-up shows for one steward (GET ?id=N), for names shown with
// data-profile-id anywhere on the site. Signed-in stewards only; private profiles show only name
// and photo (listProfileCards), and never an email address.
export const GET: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Steward not found." }, { status: 404 });
  const card = (await listProfileCards([id])).get(id);
  if (!card) return Response.json({ error: "Steward not found." }, { status: 404 });
  const role = rolesAcrossCircles(await listNamedRolesForUser(id));
  return Response.json(profilePopupData(card, role, user.id), {
    headers: { "Cache-Control": "private, max-age=60" },
  });
};
