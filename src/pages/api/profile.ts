import type { APIRoute } from "astro";
import { normalizeAvatarInput } from "../../lib/avatars";
import { currentUser, hasRole } from "../../lib/auth";
import {
  getProfileBundle,
  getSurveyLabels,
  listOrgAffiliations,
  logActivity,
  setOrgAffiliations,
  updateProfileBundle,
} from "../../lib/db";

// Plain-word names for the fields an admin can change, used in the Activity log.
const FIELD_LABELS: Record<string, string> = {
  display_name: "display name",
  bio: "short bio",
  partner_org: "organization",
  visibility: "visibility",
  allow_directory: "directory listing",
  allow_messages: "messages setting",
  email_updates: "email updates",
  profile_type: "profile type",
  contact_links: "contact",
  regions: "region",
  map_address: "address",
  sector: "sector",
  sector_other: "other sector",
  interests: "areas of interest",
  interest_other: "other area of interest",
  about: "about",
  avatar_url: "photo",
};
import { INTERESTS, SECTORS, normalizeRegion, withFallbackLabels } from "../../lib/survey";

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

  // Admins can edit someone else's profile (Admin → People → Edit profile). Each such edit is logged.
  let targetId = user.id;
  if (body.userId !== undefined && body.userId !== null && body.userId !== "") {
    const requested = Number(body.userId);
    if (!Number.isInteger(requested) || requested <= 0) {
      return Response.json({ error: "Missing person." }, { status: 400 });
    }
    if (requested !== user.id) {
      if (!hasRole(user, "admin")) {
        return Response.json({ error: "Only admins can edit someone else's profile." }, { status: 403 });
      }
      targetId = requested;
    }
  }
  const adminEdit = targetId !== user.id;
  const before = await getProfileBundle(targetId);
  if (adminEdit && !before) {
    return Response.json({ error: "That person doesn't have a profile yet." }, { status: 404 });
  }
  const orgsBefore = adminEdit ? await listOrgAffiliations(targetId) : [];

  const display_name = String(body.display_name ?? "").trim();
  const bio = String(body.bio ?? "").trim();
  const location = String(body.location ?? "").trim();
  const partner_org = String(body.partner_org ?? "").trim();
  const visibility = String(body.visibility ?? "stewards");
  const profile_type = String(body.profile_type ?? "steward");
  const contact_links = String(body.contact_links ?? "").trim();
  const regions = normalizeRegion(String(body.regions ?? ""));
  const map_address = String(body.map_address ?? "").trim();
  const sector = String(body.sector ?? "").trim();
  const sector_other = String(body.sector_other ?? "").trim();
  const interest_other = String(body.interest_other ?? "").trim();
  const about = String(body.about ?? "").trim();
  const interestsRaw = Array.isArray(body.interests) ? body.interests.map(String) : [];

  if (!display_name) return Response.json({ error: "Display name is required." }, { status: 400 });
  if (!["public", "stewards", "private"].includes(visibility)) {
    return Response.json({ error: "Invalid visibility." }, { status: 400 });
  }
  if (profile_type !== "steward" && profile_type !== "partner") {
    return Response.json({ error: "Please choose Steward or Partner." }, { status: 400 });
  }
  const sectorOptions = withFallbackLabels(await getSurveyLabels("sector"), SECTORS);
  const interestOptions = withFallbackLabels(await getSurveyLabels("interest"), INTERESTS);
  if (sector && !sectorOptions.includes(sector)) {
    return Response.json({ error: "Please choose a valid sector." }, { status: 400 });
  }

  let avatar_url = "";
  if (Object.prototype.hasOwnProperty.call(body, "avatar_url")) {
    const avatar = normalizeAvatarInput(String(body.avatar_url ?? ""));
    if (!avatar.ok) return Response.json({ error: avatar.error }, { status: 400 });
    avatar_url = avatar.value;
  } else {
    avatar_url = before?.avatar_url ?? "";
  }
  const interests = [...new Set(interestsRaw.filter((i) => interestOptions.includes(i)))].slice(0, 3);

  const next = {
    display_name: display_name.slice(0, 100),
    bio: bio.slice(0, 2000),
    location: location.slice(0, 120),
    partner_org: partner_org.slice(0, 120),
    visibility: visibility as "public" | "stewards" | "private",
    allow_directory: body.allow_directory ? 1 : 0,
    allow_messages: body.allow_messages ? 1 : 0,
    email_updates: body.email_updates ? 1 : 0,
    profile_type,
    contact_links: contact_links.slice(0, 4000),
    regions: regions.slice(0, 500),
    map_address: map_address.slice(0, 500),
    sector,
    sector_other: sector_other.slice(0, 200),
    interests: interests.join("|"),
    interest_other: interest_other.slice(0, 200),
    about: about.slice(0, 4000),
    avatar_url,
  };
  await updateProfileBundle(targetId, next);

  let orgsChanged = false;
  if (Array.isArray(body.org_affiliations)) {
    const affs = body.org_affiliations
      .filter((a): a is { organization_id?: unknown; relationship?: unknown } => Boolean(a && typeof a === "object"))
      .map((a) => ({
        organization_id: Number(a.organization_id),
        relationship: String(a.relationship ?? ""),
      }));
    await setOrgAffiliations(targetId, affs);
    if (adminEdit) {
      const key = (list: { organization_id: number; relationship: string }[]) =>
        list
          .map((a) => `${a.organization_id}:${(a.relationship ?? "").trim()}`)
          .sort()
          .join("|");
      orgsChanged = key(orgsBefore) !== key((await listOrgAffiliations(targetId)));
    }
  }

  if (adminEdit && before) {
    const changed = Object.keys(FIELD_LABELS).filter(
      (k) => String((before as unknown as Record<string, unknown>)[k] ?? "") !== String((next as Record<string, unknown>)[k] ?? ""),
    );
    const labels = changed.map((k) => FIELD_LABELS[k]);
    if (orgsChanged) labels.push("organizations");
    const name = next.display_name || before.display_name || `steward #${targetId}`;
    await logActivity({
      actorId: user.id,
      action: "profile.admin_edited",
      subjectType: "user",
      subjectId: String(targetId),
      detail: labels.length
        ? `Edited ${name}'s profile: ${labels.join(", ")}.`
        : `Saved ${name}'s profile with no changes.`,
    });
  }

  return Response.json({ ok: true });
};
