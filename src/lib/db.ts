// The only place SQL queries live. Pages and API routes call these functions.
import { env } from "cloudflare:workers";
import { CORE_RESOURCES } from "./commons";
import { DAY_MS, NEW_MEMBER_DAYS, groupNewMembers } from "./new-members";
import type { TemplateRow } from "./meeting-notes";
import {
  MEETING_TYPE_LABELS,
  buildMeetingNotesHtml,
  circleTemplates,
  fillAgendaSection,
  notesVisibilityFor,
  standardTemplate,
  type MeetingType,
  type NotesVisibility,
} from "./meeting-notes";
import { eventSubLabel, formatEventWhen } from "./events";
import {
  fakeUtcMsToInstant,
  formatWhenInZone,
  safeTimeZone,
  utcToZonedWallTime,
  wallToFakeUtcMs,
} from "./timezones";
import { agendaHref, sortByPriority } from "./agenda";
import { ALLIANCE_SECTION_TITLE, STARTER_THREADS } from "./forums";
import { cleanRichText, richTextToPlain } from "./rich-text";
import { defaultDashboardLayout, normalizeDashboardLayout, sameLayout, type PanelSetting } from "./dashboard-panels";
import {
  CENTRAL_CIRCLE_SLUG,
  NAMED_ROLE_LABELS,
  NAMED_ROLES,
  type NamedRole,
  roleAllowsSeveral,
  sortRoles,
  todayIso,
} from "./circle-roles";
import {
  CIRCLE_COLOR_TOKENS,
  type CircleColorToken,
  getCircleColor,
} from "./circle-colors";

export interface Message {
  id: number;
  name: string;
  body: string;
  created_at: string;
}

export interface StewardUser {
  id: number;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  status: "applicant" | "active" | "disabled";
  created_at: string;
  display_name: string;
  roles: string[];
}

export interface ApplicationRow {
  id: number;
  user_id: number;
  why: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  email: string;
  display_name: string;
  profile_type: string;
  contact_links: string;
  regions: string;
  map_address: string;
  sector: string;
  sector_other: string;
  interests: string;
  interest_other: string;
  about: string;
  charter_agreed: number;
  source: "apply" | "activate";
}

export async function listMessages(limit = 50): Promise<Message[]> {
  const { results } = await env.DB.prepare(
    "SELECT id, name, body, created_at FROM messages ORDER BY created_at DESC, id DESC LIMIT ?",
  )
    .bind(limit)
    .all<Message>();
  return results;
}

export async function addMessage(name: string, body: string): Promise<Message> {
  const message = await env.DB.prepare(
    "INSERT INTO messages (name, body) VALUES (?, ?) RETURNING id, name, body, created_at",
  )
    .bind(name, body)
    .first<Message>();
  if (!message) throw new Error("Insert returned no row");
  return message;
}

async function rolesForUser(userId: number): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT r.name FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ?`,
  )
    .bind(userId)
    .all<{ name: string }>();
  return results.map((r) => r.name);
}

async function hydrateUser(row: {
  id: number;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  status: StewardUser["status"];
  created_at: string;
  display_name?: string | null;
}): Promise<StewardUser> {
  return {
    id: row.id,
    email: row.email,
    password_hash: row.password_hash,
    google_sub: row.google_sub,
    status: row.status,
    created_at: row.created_at,
    display_name: row.display_name ?? "",
    roles: await rolesForUser(row.id),
  };
}

export async function findUserByEmail(email: string): Promise<StewardUser | null> {
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.password_hash, u.google_sub, u.status, u.created_at, p.display_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE lower(u.email) = lower(?)`,
  )
    .bind(email.trim())
    .first<{
      id: number;
      email: string;
      password_hash: string | null;
      google_sub: string | null;
      status: StewardUser["status"];
      created_at: string;
      display_name: string | null;
    }>();
  if (!row) return null;
  return hydrateUser(row);
}

export async function getUserById(id: number): Promise<StewardUser | null> {
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.password_hash, u.google_sub, u.status, u.created_at, p.display_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id = ?`,
  )
    .bind(id)
    .first<{
      id: number;
      email: string;
      password_hash: string | null;
      google_sub: string | null;
      status: StewardUser["status"];
      created_at: string;
      display_name: string | null;
    }>();
  if (!row) return null;
  return hydrateUser(row);
}

export async function findUserByGoogleSub(googleSub: string): Promise<StewardUser | null> {
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.password_hash, u.google_sub, u.status, u.created_at, p.display_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.google_sub = ?`,
  )
    .bind(googleSub)
    .first<{
      id: number;
      email: string;
      password_hash: string | null;
      google_sub: string | null;
      status: StewardUser["status"];
      created_at: string;
      display_name: string | null;
    }>();
  if (!row) return null;
  return hydrateUser(row);
}

export async function linkGoogleSub(userId: number, googleSub: string): Promise<void> {
  await env.DB.prepare(`UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL`)
    .bind(googleSub, userId)
    .run();
}

export async function createApplicant(input: {
  email: string;
  passwordHash: string;
  displayName: string;
  why: string;
  profile_type: "steward" | "partner";
  contact_links: string;
  regions: string;
  map_address: string;
  sector: string;
  sector_other: string;
  interests: string;
  interest_other: string;
  about: string;
  charter_agreed: boolean;
  source?: "apply" | "activate";
}): Promise<{ userId: number; applicationId: number }> {
  const source = input.source ?? "apply";
  const user = await env.DB.prepare(
    `INSERT INTO users (email, password_hash, status)
     VALUES (?, ?, 'applicant')
     RETURNING id`,
  )
    .bind(input.email.trim().toLowerCase(), input.passwordHash)
    .first<{ id: number }>();
  if (!user) throw new Error("Could not create user");

  await env.DB.prepare(
    `INSERT INTO profiles (
       user_id, display_name, profile_type, contact_links, regions, map_address,
       sector, sector_other, interests, interest_other, about, bio
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      user.id,
      input.displayName.trim(),
      input.profile_type,
      input.contact_links,
      input.regions,
      input.map_address,
      input.sector,
      input.sector_other,
      input.interests,
      input.interest_other,
      input.about,
      input.about,
    )
    .run();

  await env.DB.prepare(`INSERT INTO preferences (user_id) VALUES (?)`).bind(user.id).run();

  const application = await env.DB.prepare(
    `INSERT INTO applications (
       user_id, why, status, profile_type, contact_links, regions, map_address,
       sector, sector_other, interests, interest_other, about, charter_agreed, source
     ) VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  )
    .bind(
      user.id,
      input.why.trim() || input.about.trim(),
      input.profile_type,
      input.contact_links,
      input.regions,
      input.map_address,
      input.sector,
      input.sector_other,
      input.interests,
      input.interest_other,
      input.about,
      input.charter_agreed ? 1 : 0,
      source,
    )
    .first<{ id: number }>();
  if (!application) throw new Error("Could not create application");

  return { userId: user.id, applicationId: application.id };
}

/** Claim a pre-imported steward (active, no password yet) by setting their password. */
export async function claimImportedSteward(input: {
  email: string;
  passwordHash: string;
  displayName: string;
}): Promise<
  | { ok: true; userId: number }
  | { ok: false; reason: "not_found" | "disabled" | "already_set" }
> {
  const existing = await findUserByEmail(input.email);
  if (!existing) return { ok: false, reason: "not_found" };
  if (existing.status === "disabled") return { ok: false, reason: "disabled" };
  if (existing.password_hash) return { ok: false, reason: "already_set" };

  await env.DB.prepare(`UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?`)
    .bind(input.passwordHash, existing.id)
    .run();

  await env.DB.prepare(
    `INSERT OR IGNORE INTO user_roles (user_id, role_id)
     SELECT ?, id FROM roles WHERE name = 'steward'`,
  )
    .bind(existing.id)
    .run();

  const name = input.displayName.trim();
  if (name) {
    await env.DB.prepare(
      `UPDATE profiles
       SET display_name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE user_id = ? AND trim(display_name) = ''`,
    )
      .bind(name.slice(0, 100), existing.id)
      .run();
  }

  return { ok: true, userId: existing.id };
}

export async function createActivationToken(userId: number, expiresAt: string): Promise<string> {
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  await env.DB.prepare(
    `INSERT INTO activation_tokens (token, user_id, expires_at) VALUES (?, ?, ?)`,
  )
    .bind(token, userId, expiresAt)
    .run();
  return token;
}

export async function getValidActivationToken(token: string): Promise<{
  token: string;
  userId: number;
  email: string;
  displayName: string;
} | null> {
  const clean = token.trim();
  if (!clean) return null;
  const row = await env.DB.prepare(
    `SELECT t.token, t.user_id, u.email, COALESCE(p.display_name, '') AS display_name
     FROM activation_tokens t
     JOIN users u ON u.id = t.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE t.token = ?
       AND t.used_at IS NULL
       AND u.status != 'disabled'
       AND t.expires_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
  )
    .bind(clean)
    .first<{ token: string; user_id: number; email: string; display_name: string }>();
  if (!row) return null;
  return {
    token: row.token,
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
  };
}

export async function consumeActivationToken(token: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE activation_tokens
     SET used_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     WHERE token = ? AND used_at IS NULL`,
  )
    .bind(token)
    .run();
}

export async function listPendingApplications(): Promise<ApplicationRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.user_id, a.why, a.status, a.created_at, u.email, p.display_name,
            a.profile_type, a.contact_links, a.regions, a.map_address, a.sector, a.sector_other,
            a.interests, a.interest_other, a.about, a.charter_agreed, a.source
     FROM applications a
     JOIN users u ON u.id = a.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE a.status = 'pending'
     ORDER BY CASE a.source WHEN 'activate' THEN 0 ELSE 1 END, a.created_at ASC, a.id ASC`,
  ).all<ApplicationRow>();
  return results;
}

export async function reviewApplication(
  applicationId: number,
  decision: "approved" | "rejected",
  reviewerId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const app = await env.DB.prepare(
    `SELECT id, user_id, status FROM applications WHERE id = ?`,
  )
    .bind(applicationId)
    .first<{ id: number; user_id: number; status: string }>();
  if (!app) return { ok: false, error: "Application not found." };
  if (app.status !== "pending") return { ok: false, error: "That application was already reviewed." };

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `UPDATE applications
     SET status = ?, reviewed_by = ?, reviewed_at = ?
     WHERE id = ?`,
  )
    .bind(decision, reviewerId, now, applicationId)
    .run();

  if (decision === "approved") {
    await env.DB.prepare(`UPDATE users SET status = 'active' WHERE id = ?`).bind(app.user_id).run();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO user_roles (user_id, role_id)
       SELECT ?, id FROM roles WHERE name = 'steward'`,
    )
      .bind(app.user_id)
      .run();
  } else {
    await env.DB.prepare(`UPDATE users SET status = 'disabled' WHERE id = ?`).bind(app.user_id).run();
  }

  await logActivity({
    actorId: reviewerId,
    action: decision === "approved" ? "application.approved" : "application.rejected",
    subjectType: "application",
    subjectId: String(applicationId),
    detail: `Application #${applicationId} ${decision}.`,
  });

  return { ok: true };
}

export const ADMIN_ROLE_NAMES = ["steward", "circle_lead", "admin"] as const;
export type AdminRoleName = (typeof ADMIN_ROLE_NAMES)[number];

export interface AdminPersonRow {
  id: number;
  email: string;
  status: StewardUser["status"];
  created_at: string;
  display_name: string;
  partner_org: string;
  profile_type: string;
  sector: string;
  avatar_url: string;
  roles: string[];
}

export async function listAdminPeople(filters: {
  q?: string;
  status?: "all" | StewardUser["status"];
} = {}): Promise<AdminPersonRow[]> {
  const q = (filters.q ?? "").trim().toLowerCase();
  const status = filters.status && filters.status !== "all" ? filters.status : null;
  const clauses: string[] = [];
  const binds: (string | number)[] = [];

  if (status) {
    clauses.push("u.status = ?");
    binds.push(status);
  }
  if (q) {
    clauses.push(
      `(lower(u.email) LIKE ? OR lower(COALESCE(p.display_name, '')) LIKE ? OR lower(COALESCE(p.partner_org, '')) LIKE ?)`,
    );
    const like = `%${q}%`;
    binds.push(like, like, like);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.status, u.created_at,
            COALESCE(p.display_name, '') AS display_name,
            COALESCE(p.partner_org, '') AS partner_org,
            COALESCE(p.profile_type, 'steward') AS profile_type,
            COALESCE(p.sector, '') AS sector,
            COALESCE(p.avatar_url, '') AS avatar_url
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     ${where}
     ORDER BY lower(COALESCE(NULLIF(p.display_name, ''), u.email)) COLLATE NOCASE, u.id`,
  )
    .bind(...binds)
    .all<{
      id: number;
      email: string;
      status: StewardUser["status"];
      created_at: string;
      display_name: string;
      partner_org: string;
      profile_type: string;
      sector: string;
      avatar_url: string;
    }>();

  const people: AdminPersonRow[] = [];
  for (const row of results) {
    people.push({
      ...row,
      roles: await rolesForUser(row.id),
    });
  }
  return people;
}

/** Named circle roles per person, for the People page: "Leader of Policy", etc. */
export async function listNamedRolesByUser(): Promise<Map<number, { circle_name: string; role: NamedRole }[]>> {
  const { results } = await env.DB.prepare(
    `SELECT ra.user_id, ra.role, c.name AS circle_name
     FROM circle_role_assignments ra JOIN circles c ON c.id = ra.circle_id
     ORDER BY c.name COLLATE NOCASE`,
  ).all<{ user_id: number; role: NamedRole; circle_name: string }>();
  const map = new Map<number, { circle_name: string; role: NamedRole }[]>();
  for (const r of results) {
    const list = map.get(r.user_id) ?? [];
    list.push({ circle_name: r.circle_name, role: r.role });
    map.set(r.user_id, list);
  }
  return map;
}

/** One person's named circle roles, for their profile pop-up anywhere on the site (Roadmap 9.4). */
export async function listNamedRolesForUser(userId: number): Promise<{ circle_name: string; role: NamedRole }[]> {
  const { results } = await env.DB.prepare(
    `SELECT ra.role, c.name AS circle_name
     FROM circle_role_assignments ra JOIN circles c ON c.id = ra.circle_id
     WHERE ra.user_id = ?
     ORDER BY c.name COLLATE NOCASE`,
  )
    .bind(userId)
    .all<{ role: NamedRole; circle_name: string }>();
  return results;
}

/** A steward's stored photo value and name (active stewards only), for /api/avatar/<id> (Roadmap 9.4). */
export async function getStewardAvatar(userId: number): Promise<{ avatar_url: string; display_name: string } | null> {
  return env.DB.prepare(
    `SELECT COALESCE(p.avatar_url, '') AS avatar_url, COALESCE(NULLIF(p.display_name, ''), 'Steward') AS display_name
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id = ? AND u.status = 'active'`,
  )
    .bind(userId)
    .first<{ avatar_url: string; display_name: string }>();
}

export async function updateAdminPerson(
  userId: number,
  input: {
    status?: StewardUser["status"];
    roles?: string[];
    /** Turn only the Admin role on or off, keeping any older site roles as they are (Roadmap 2.7). */
    isAdmin?: boolean;
    profile_type?: "steward" | "partner";
  },
  actorId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const target = await getUserById(userId);
  if (!target) return { ok: false, error: "Person not found." };

  if (input.status) {
    if (!["applicant", "active", "disabled"].includes(input.status)) {
      return { ok: false, error: "Invalid status." };
    }
    if (userId === actorId && input.status !== "active") {
      return { ok: false, error: "You can’t disable your own account." };
    }
    await env.DB.prepare(`UPDATE users SET status = ? WHERE id = ?`).bind(input.status, userId).run();
  }

  if (input.profile_type) {
    if (input.profile_type !== "steward" && input.profile_type !== "partner") {
      return { ok: false, error: "Invalid profile type." };
    }
    await env.DB.prepare(
      `UPDATE profiles
       SET profile_type = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE user_id = ?`,
    )
      .bind(input.profile_type, userId)
      .run();
  }

  if (input.roles) {
    const wanted = [...new Set(input.roles.filter((r): r is AdminRoleName =>
      (ADMIN_ROLE_NAMES as readonly string[]).includes(r),
    ))];
    if (userId === actorId && !wanted.includes("admin")) {
      return { ok: false, error: "You can’t remove your own admin role." };
    }
    await env.DB.prepare(`DELETE FROM user_roles WHERE user_id = ?`).bind(userId).run();
    for (const name of wanted) {
      await env.DB.prepare(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT ?, id FROM roles WHERE name = ?`,
      )
        .bind(userId, name)
        .run();
    }
  }

  if (input.isAdmin !== undefined) {
    if (userId === actorId && !input.isAdmin) {
      return { ok: false, error: "You can’t remove your own admin role." };
    }
    await env.DB.prepare(
      input.isAdmin
        ? `INSERT OR IGNORE INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'admin'`
        : `DELETE FROM user_roles WHERE user_id = ? AND role_id = (SELECT id FROM roles WHERE name = 'admin')`,
    )
      .bind(userId)
      .run();
  }

  await logActivity({
    actorId,
    action: "person.updated",
    subjectType: "user",
    subjectId: String(userId),
    detail: `Updated ${target.display_name || target.email}${input.status ? ` · status ${input.status}` : ""}${input.roles ? ` · roles ${input.roles.join(", ")}` : ""}${input.isAdmin === undefined ? "" : input.isAdmin ? " · made admin" : " · admin removed"}.`,
  });

  return { ok: true };
}

export async function createSession(id: string, userId: number, expiresAt: string): Promise<void> {
  await env.DB.prepare(`INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)`).bind(id, userId, expiresAt).run();
  try {
    // Counts sign-ins for the Getting started checklist (it hides itself after 4).
    await env.DB.prepare(`UPDATE users SET login_count = login_count + 1 WHERE id = ?`).bind(userId).run();
  } catch {
    // Signing in must never fail because of the counter.
  }
}

export async function deleteSession(id: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(id).run();
}

export async function getSessionUser(sessionId: string): Promise<StewardUser | null> {
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.password_hash, u.google_sub, u.status, u.created_at, p.display_name, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE s.id = ?`,
  )
    .bind(sessionId)
    .first<{
      id: number;
      email: string;
      password_hash: string | null;
      google_sub: string | null;
      status: StewardUser["status"];
      created_at: string;
      display_name: string | null;
      expires_at: string;
    }>();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await deleteSession(sessionId);
    return null;
  }
  return hydrateUser(row);
}

export type DirectorySteward = {
  id: number;
  display_name: string;
  bio: string;
  location: string;
  partner_org: string;
  regions: string;
  sector: string;
  interests: string;
  avatar_url: string;
};

export type DirectoryFilters = {
  q?: string;
  region?: string;
  sector?: string;
  interest?: string;
  /** name (A–Z, default), newest (joined most recently), region. "Shared interests" is sorted on the page. */
  sort?: "name" | "newest" | "region";
};

const DIRECTORY_ORDER: Record<string, string> = {
  name: "p.display_name COLLATE NOCASE ASC, u.id ASC",
  newest: "u.created_at DESC, u.id DESC",
  region: "CASE WHEN COALESCE(p.regions, '') = '' THEN 1 ELSE 0 END, p.regions COLLATE NOCASE ASC, p.display_name COLLATE NOCASE ASC",
};

export async function listDirectoryStewards(filters: DirectoryFilters = {}): Promise<DirectorySteward[]> {
  const clauses = [
    "u.status = 'active'",
    "pref.allow_directory = 1",
    "p.visibility != 'private'",
  ];
  const binds: (string | number)[] = [];

  const q = filters.q?.trim();
  if (q) {
    clauses.push(
      `(p.display_name LIKE ? OR p.bio LIKE ? OR p.partner_org LIKE ? OR p.location LIKE ? OR p.regions LIKE ?)`,
    );
    const like = `%${q}%`;
    binds.push(like, like, like, like, like);
  }
  const region = filters.region?.trim();
  if (region) {
    clauses.push(`p.regions LIKE ?`);
    binds.push(`%${region}%`);
  }
  const sector = filters.sector?.trim();
  if (sector) {
    clauses.push(`p.sector = ?`);
    binds.push(sector);
  }
  const interest = filters.interest?.trim();
  if (interest) {
    clauses.push(`('|' || p.interests || '|') LIKE ?`);
    binds.push(`%|${interest}|%`);
  }

  const stmt = env.DB.prepare(
    `SELECT u.id, p.display_name, p.bio, p.location, p.partner_org, p.regions, p.sector, p.interests, p.avatar_url
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id
     WHERE ${clauses.join(" AND ")}
     ORDER BY ${DIRECTORY_ORDER[filters.sort ?? "name"] ?? DIRECTORY_ORDER.name}`,
  );
  const { results } = binds.length ? await stmt.bind(...binds).all<DirectorySteward>() : await stmt.all<DirectorySteward>();
  return results;
}

export type MatchCandidateRow = {
  id: number;
  display_name: string;
  bio: string;
  location: string;
  partner_org: string;
  regions: string;
  sector: string;
  interests: string;
  interest_other: string;
  about: string;
  avatar_url: string;
};

/** Directory-visible stewards with fields needed for interest matching. */
export async function listMatchCandidates(): Promise<MatchCandidateRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, p.display_name, p.bio, p.location, p.partner_org, p.regions, p.sector,
            p.interests, p.interest_other, p.about, p.avatar_url
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id
     WHERE u.status = 'active' AND pref.allow_directory = 1 AND p.visibility != 'private'
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  ).all<MatchCandidateRow>();
  return results;
}

export type NetworkNode = {
  id: number;
  display_name: string;
  interests: string;
  avatar_url: string;
  regions: string;
  sector: string;
  profile_type: string;
  created_at: string;
  updated_at: string;
};

export type NetworkEdge = {
  source: number;
  target: number;
  strength: number;
  reason: string;
  updated_at: string;
};

export type NetworkHistoryEntry = {
  source: number;
  target: number;
  strength: number;
  reason: string;
  date: string;
};

/** Nodes = directory-visible stewards; edges = connections between those nodes. */
export async function getNetworkGraph(): Promise<{
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  history: NetworkHistoryEntry[];
}> {
  const { results: nodes } = await env.DB.prepare(
    `SELECT u.id, p.display_name, p.interests, p.avatar_url, p.regions, p.sector,
            COALESCE(NULLIF(p.profile_type, ''), 'steward') AS profile_type,
            u.created_at, p.updated_at
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id
     WHERE u.status = 'active' AND pref.allow_directory = 1 AND p.visibility != 'private'
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  ).all<NetworkNode>();

  const idSet = new Set(nodes.map((n) => n.id));
  const { results: rawEdges } = await env.DB.prepare(
    `SELECT from_user_id, to_user_id, strength, reason, updated_at
     FROM connections
     ORDER BY strength DESC, updated_at DESC`,
  ).all<{ from_user_id: number; to_user_id: number; strength: number; reason: string; updated_at: string }>();

  const edgeMap = new Map<string, NetworkEdge>();
  for (const e of rawEdges) {
    if (!idSet.has(e.from_user_id) || !idSet.has(e.to_user_id)) continue;
    const a = Math.min(e.from_user_id, e.to_user_id);
    const b = Math.max(e.from_user_id, e.to_user_id);
    const key = `${a}:${b}`;
    const existing = edgeMap.get(key);
    if (!existing || e.strength > existing.strength) {
      edgeMap.set(key, {
        source: a,
        target: b,
        strength: e.strength,
        reason: e.reason || "",
        updated_at: e.updated_at || "",
      });
    }
  }

  const { results: rawAffs } = await env.DB.prepare(
    `SELECT user_id, organization_id, relationship, created_at FROM org_affiliations`,
  ).all<{ user_id: number; organization_id: number; relationship: string; created_at: string }>();

  for (const aff of rawAffs) {
    if (!idSet.has(aff.user_id) || !idSet.has(aff.organization_id)) continue;
    const a = Math.min(aff.user_id, aff.organization_id);
    const b = Math.max(aff.user_id, aff.organization_id);
    const key = `${a}:${b}`;
    if (!edgeMap.has(key)) {
      edgeMap.set(key, {
        source: a,
        target: b,
        strength: 2,
        reason: aff.relationship || "Organization affiliation",
        updated_at: aff.created_at || "",
      });
    }
  }

  const history: NetworkHistoryEntry[] = [];
  try {
    const { results: rawHistory } = await env.DB.prepare(
      `SELECT from_user_id, to_user_id, strength, reason, recorded_at
       FROM connection_history
       ORDER BY recorded_at ASC, id ASC`,
    ).all<{ from_user_id: number; to_user_id: number; strength: number; reason: string; recorded_at: string }>();
    for (const h of rawHistory) {
      if (!idSet.has(h.from_user_id) || !idSet.has(h.to_user_id)) continue;
      const a = Math.min(h.from_user_id, h.to_user_id);
      const b = Math.max(h.from_user_id, h.to_user_id);
      history.push({
        source: a,
        target: b,
        strength: h.strength,
        reason: h.reason || "",
        date: (h.recorded_at || "").slice(0, 10),
      });
    }
  } catch {
    /* connection_history may not exist before migration */
  }

  return { nodes, edges: [...edgeMap.values()], history };
}

export async function listDirectoryFilterOptions(): Promise<{
  regions: string[];
  sectors: string[];
  interests: string[];
}> {
  const { results } = await env.DB.prepare(
    `SELECT p.regions, p.sector, p.interests
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id
     WHERE u.status = 'active' AND pref.allow_directory = 1 AND p.visibility != 'private'`,
  ).all<{ regions: string; sector: string; interests: string }>();

  const regions = new Set<string>();
  const sectors = new Set<string>();
  const interests = new Set<string>();
  for (const row of results) {
    if (row.regions?.trim()) regions.add(row.regions.trim());
    if (row.sector?.trim()) sectors.add(row.sector.trim());
    for (const part of (row.interests || "").split("|")) {
      if (part.trim()) interests.add(part.trim());
    }
  }
  return {
    regions: [...regions].sort((a, b) => a.localeCompare(b)),
    sectors: [...sectors].sort((a, b) => a.localeCompare(b)),
    interests: [...interests].sort((a, b) => a.localeCompare(b)),
  };
}

export interface ProfileBundle {
  display_name: string;
  bio: string;
  location: string;
  partner_org: string;
  visibility: "public" | "stewards" | "private";
  allow_directory: number;
  allow_messages: number;
  email_updates: number;
  profile_type: string;
  contact_links: string;
  regions: string;
  map_address: string;
  sector: string;
  sector_other: string;
  interests: string;
  interest_other: string;
  about: string;
  avatar_url: string;
}

export async function getProfileBundle(userId: number): Promise<ProfileBundle | null> {
  return env.DB.prepare(
    `SELECT p.display_name, p.bio, p.location, p.partner_org, p.visibility, p.avatar_url,
            p.profile_type, p.contact_links, p.regions, p.map_address, p.sector, p.sector_other,
            p.interests, p.interest_other, p.about,
            pref.allow_directory, pref.allow_messages, pref.email_updates
     FROM profiles p
     JOIN preferences pref ON pref.user_id = p.user_id
     WHERE p.user_id = ?`,
  )
    .bind(userId)
    .first<ProfileBundle>();
}

export async function updateProfileBundle(userId: number, input: ProfileBundle): Promise<void> {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `UPDATE profiles
     SET display_name = ?, bio = ?, location = ?, partner_org = ?, visibility = ?,
         profile_type = ?, contact_links = ?, regions = ?, map_address = ?,
         sector = ?, sector_other = ?, interests = ?, interest_other = ?, about = ?,
         avatar_url = ?, updated_at = ?
     WHERE user_id = ?`,
  )
    .bind(
      input.display_name,
      input.bio,
      input.location,
      input.partner_org,
      input.visibility,
      input.profile_type,
      input.contact_links,
      input.regions,
      input.map_address,
      input.sector,
      input.sector_other,
      input.interests,
      input.interest_other,
      input.about,
      input.avatar_url,
      now,
      userId,
    )
    .run();
  await env.DB.prepare(
    `UPDATE preferences
     SET allow_directory = ?, allow_messages = ?, email_updates = ?, updated_at = ?
     WHERE user_id = ?`,
  )
    .bind(input.allow_directory, input.allow_messages, input.email_updates, now, userId)
    .run();
}

export interface CircleRow {
  id: number;
  slug: string;
  name: string;
  color_token: string;
  status: "active" | "dormant";
  description: string;
  welcome_note: string;
  resources_blurb: string;
  how_to_join: string;
  setup_completed: number;
  enabled_modules: string;
  member_count: number;
  membership: string | null;
  pending_request: number;
  parent_circle_id: number | null;
  /** "Created" date shown on the circle page (YYYY-MM-DD): an admin's date, else when it was added here. */
  created_on: string;
  /** True when an admin set the Created date by hand. */
  created_set_by_admin: number;
  /** "About this circle" rich text (migration 0056). */
  about_html: string;
  /** 1 = "Approved by this circle" ticked. */
  about_approved_circle: number;
  /** 1 = "Approved by parent circle" ticked. */
  about_approved_parent: number;
}

/**
 * Member count for a circle. Central Circle also counts every active Leader and Delegate
 * of other circles (computed on read, so it never drifts; Roadmap 2.5).
 */
const CIRCLE_MEMBER_COUNT_SQL = `((SELECT COUNT(*) FROM circle_members cm2 WHERE cm2.circle_id = c.id) +
     CASE WHEN c.slug = '${CENTRAL_CIRCLE_SLUG}' THEN (
       SELECT COUNT(DISTINCT ra.user_id) FROM circle_role_assignments ra
       JOIN users ru ON ru.id = ra.user_id
       WHERE ra.role IN ('leader', 'delegate') AND ra.circle_id <> c.id AND ru.status = 'active'
         AND ra.user_id NOT IN (SELECT cm3.user_id FROM circle_members cm3 WHERE cm3.circle_id = c.id)
     ) ELSE 0 END)`;

/**
 * The viewer's membership ('lead' | 'member' | NULL). Needs `cm` joined for the viewer and
 * one extra bind of the viewer's id. Leaders and Delegates elsewhere are members of Central Circle.
 */
const CIRCLE_MEMBERSHIP_SQL = `COALESCE(cm.role, CASE WHEN c.slug = '${CENTRAL_CIRCLE_SLUG}' AND EXISTS (
       SELECT 1 FROM circle_role_assignments ra
       WHERE ra.user_id = ? AND ra.role IN ('leader', 'delegate') AND ra.circle_id <> c.id
     ) THEN 'member' END)`;

export const CIRCLE_MODULES = ["members", "events", "resources", "decisions"] as const;
export type CircleModule = (typeof CIRCLE_MODULES)[number];

export { CIRCLE_COLOR_TOKENS, type CircleColorToken };

export async function listUsedCircleColorTokens(excludeCircleId?: number): Promise<string[]> {
  const query = excludeCircleId !== undefined
    ? env.DB.prepare(`SELECT color_token FROM circles WHERE id != ?`).bind(excludeCircleId)
    : env.DB.prepare(`SELECT color_token FROM circles`);
  const { results } = await query.all<{ color_token: string }>();
  return results.map((r) => r.color_token);
}

/**
 * The next upcoming event for each circle that's open to non-members
 * (visible to all stewards or the public). One query; keyed by circle id.
 */
export async function listNextOpenEventByCircle(
  now = new Date().toISOString(),
): Promise<Map<number, { id: number; title: string; starts_at: string; ends_at: string | null }>> {
  const { results } = await env.DB.prepare(
    `SELECT id, title, starts_at, ends_at, circle_id
     FROM events
     WHERE circle_id IS NOT NULL
       AND visibility IN ('stewards', 'public')
       AND status = 'approved'
       AND paused_at IS NULL AND cancelled_at IS NULL
       AND starts_at >= ?
     ORDER BY starts_at ASC, id ASC`,
  )
    .bind(now.replace(/\.\d{3}Z$/, "Z"))
    .all<{ id: number; title: string; starts_at: string; ends_at: string | null; circle_id: number }>();
  const byCircle = new Map<number, { id: number; title: string; starts_at: string; ends_at: string | null }>();
  for (const e of results) {
    if (!byCircle.has(e.circle_id)) {
      byCircle.set(e.circle_id, { id: e.id, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at });
    }
  }
  return byCircle;
}

export async function listCirclesForUser(userId: number): Promise<CircleRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.color_token, c.status, c.description,
            COALESCE(c.welcome_note, '') AS welcome_note,
            COALESCE(c.resources_blurb, '') AS resources_blurb,
            COALESCE(c.how_to_join, '') AS how_to_join,
            COALESCE(c.setup_completed, 1) AS setup_completed,
            COALESCE(NULLIF(c.enabled_modules, ''), 'members|events|resources|decisions') AS enabled_modules,
            ${CIRCLE_MEMBER_COUNT_SQL} AS member_count,
            ${CIRCLE_MEMBERSHIP_SQL} AS membership,
            c.parent_circle_id,
            CASE WHEN jr.id IS NULL THEN 0 ELSE 1 END AS pending_request
     FROM circles c
     LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?
     LEFT JOIN circle_join_requests jr
       ON jr.circle_id = c.id AND jr.user_id = ? AND jr.status = 'pending'
     ORDER BY CASE c.status WHEN 'active' THEN 0 ELSE 1 END, c.name COLLATE NOCASE`,
  )
    .bind(userId, userId, userId)
    .all<CircleRow>();
  return results;
}

export async function requestCircleJoin(
  circleId: number,
  userId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const circle = await env.DB.prepare(`SELECT id, status FROM circles WHERE id = ?`)
    .bind(circleId)
    .first<{ id: number; status: string }>();
  if (!circle) return { ok: false, error: "Circle not found." };
  if (circle.status !== "active") return { ok: false, error: "That circle is inactive." };

  const existing = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_members WHERE circle_id = ? AND user_id = ?`,
  )
    .bind(circleId, userId)
    .first();
  if (existing) return { ok: false, error: "You are already a member." };

  const pending = await env.DB.prepare(
    `SELECT id FROM circle_join_requests WHERE circle_id = ? AND user_id = ? AND status = 'pending'`,
  )
    .bind(circleId, userId)
    .first();
  if (pending) return { ok: false, error: "You already requested to join." };

  await env.DB.prepare(
    `INSERT INTO circle_join_requests (circle_id, user_id, status) VALUES (?, ?, 'pending')`,
  )
    .bind(circleId, userId)
    .run();
  return { ok: true };
}

export type NetworkOrganization = {
  id: number;
  name: string;
  website: string;
  description: string;
};

/** Organization profiles already on the network (profile_type = partner). */
export async function listNetworkOrganizations(): Promise<NetworkOrganization[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id,
            p.display_name AS name,
            COALESCE(NULLIF(p.contact_links, ''), '') AS website,
            COALESCE(NULLIF(p.about, ''), NULLIF(p.bio, ''), '') AS description
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND p.profile_type = 'partner'
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  ).all<NetworkOrganization>();
  return results;
}

/** Add an organization as a partner-type profile (no login password). */
export async function createNetworkOrganization(input: {
  name: string;
  website: string;
  description: string;
  avatar_url?: string;
  exclude_from_directory?: boolean;
}): Promise<NetworkOrganization> {
  const name = input.name.trim().slice(0, 200);
  const website = input.website.trim().slice(0, 500);
  const description = input.description.trim().slice(0, 2000);
  const avatar_url = (input.avatar_url ?? "").trim();
  const excludeDir = input.exclude_from_directory ? 1 : 0;
  const allowDirectory = input.exclude_from_directory ? 0 : 1;
  if (!name) throw new Error("Organization name is required");

  const existing = await env.DB.prepare(
    `SELECT u.id, p.display_name AS name,
            COALESCE(NULLIF(p.contact_links, ''), '') AS website,
            COALESCE(NULLIF(p.about, ''), NULLIF(p.bio, ''), '') AS description
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND p.profile_type = 'partner'
       AND lower(p.display_name) = lower(?)
     LIMIT 1`,
  )
    .bind(name)
    .first<NetworkOrganization>();
  if (existing) return existing;

  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "org";
  const email = `org.${slug}.${Date.now()}@weall-org.local`;

  const user = await env.DB.prepare(
    `INSERT INTO users (email, password_hash, status)
     VALUES (?, NULL, 'active')
     RETURNING id`,
  )
    .bind(email)
    .first<{ id: number }>();
  if (!user) throw new Error("Could not create organization");

  await env.DB.prepare(
    `INSERT INTO profiles (
       user_id, display_name, bio, about, contact_links, avatar_url,
       partner_org, profile_type, visibility, exclude_from_directory
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'partner', 'stewards', ?)`,
  )
    .bind(user.id, name, description, description, website, avatar_url, name, excludeDir)
    .run();

  await env.DB.prepare(
    `INSERT INTO preferences (user_id, allow_directory, allow_messages, email_updates)
     VALUES (?, ?, 0, 0)`,
  )
    .bind(user.id, allowDirectory)
    .run();

  await env.DB.prepare(
    `INSERT OR IGNORE INTO user_roles (user_id, role_id)
     SELECT ?, id FROM roles WHERE name = 'steward'`,
  )
    .bind(user.id)
    .run();

  return { id: user.id, name, website, description };
}

export type OrgAffiliation = {
  organization_id: number;
  name: string;
  relationship: string;
};

export async function listOrgAffiliations(userId: number): Promise<OrgAffiliation[]> {
  const { results } = await env.DB.prepare(
    `SELECT a.organization_id, p.display_name AS name, a.relationship
     FROM org_affiliations a
     JOIN profiles p ON p.user_id = a.organization_id
     WHERE a.user_id = ?
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  )
    .bind(userId)
    .all<OrgAffiliation>();
  return results;
}

export async function listDirectoryAffiliations(): Promise<{
  byUser: Record<number, OrgAffiliation[]>;
  byOrg: Record<number, { user_id: number; name: string; relationship: string }[]>;
}> {
  const { results } = await env.DB.prepare(
    `SELECT a.user_id, a.organization_id,
            COALESCE(po.display_name, '') AS org_name,
            COALESCE(pu.display_name, '') AS user_name,
            a.relationship
     FROM org_affiliations a
     JOIN users u ON u.id = a.user_id
     JOIN users o ON o.id = a.organization_id
     JOIN profiles pu ON pu.user_id = a.user_id
     JOIN profiles po ON po.user_id = a.organization_id
     WHERE u.status = 'active' AND o.status = 'active'
     ORDER BY po.display_name COLLATE NOCASE ASC, pu.display_name COLLATE NOCASE ASC`,
  ).all<{
    user_id: number;
    organization_id: number;
    org_name: string;
    user_name: string;
    relationship: string;
  }>();

  const byUser: Record<number, OrgAffiliation[]> = {};
  const byOrg: Record<number, { user_id: number; name: string; relationship: string }[]> = {};
  for (const row of results) {
    (byUser[row.user_id] ??= []).push({
      organization_id: row.organization_id,
      name: row.org_name,
      relationship: row.relationship,
    });
    (byOrg[row.organization_id] ??= []).push({
      user_id: row.user_id,
      name: row.user_name,
      relationship: row.relationship,
    });
  }
  return { byUser, byOrg };
}

/** Replace all org affiliations for a member and sync partner_org. */
export async function setOrgAffiliations(
  userId: number,
  affiliations: { organization_id: number; relationship: string }[],
): Promise<void> {
  await env.DB.prepare(`DELETE FROM org_affiliations WHERE user_id = ?`).bind(userId).run();
  const seen = new Set<number>();
  for (const row of affiliations) {
    const organization_id = Number(row.organization_id);
    if (!Number.isFinite(organization_id) || organization_id <= 0 || seen.has(organization_id)) continue;
    if (organization_id === userId) continue;
    seen.add(organization_id);
    const relationship = String(row.relationship ?? "").trim().slice(0, 200);
    await env.DB.prepare(
      `INSERT INTO org_affiliations (user_id, organization_id, relationship)
       VALUES (?, ?, ?)`,
    )
      .bind(userId, organization_id, relationship)
      .run();
  }

  const first = await env.DB.prepare(
    `SELECT p.display_name AS name
     FROM org_affiliations a
     JOIN profiles p ON p.user_id = a.organization_id
     WHERE a.user_id = ?
     ORDER BY a.id ASC
     LIMIT 1`,
  )
    .bind(userId)
    .first<{ name: string }>();
  const partner_org = first?.name?.slice(0, 200) ?? "";
  await env.DB.prepare(
    `UPDATE profiles
     SET partner_org = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     WHERE user_id = ?`,
  )
    .bind(partner_org, userId)
    .run();
}

export async function listPendingCircleJoins(): Promise<
  { id: number; circle_name: string; display_name: string; email: string; created_at: string }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT jr.id, c.name AS circle_name, p.display_name, u.email, jr.created_at
     FROM circle_join_requests jr
     JOIN circles c ON c.id = jr.circle_id
     JOIN users u ON u.id = jr.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE jr.status = 'pending'
     ORDER BY jr.created_at ASC`,
  ).all<{ id: number; circle_name: string; display_name: string; email: string; created_at: string }>();
  return results;
}

export async function reviewCircleJoin(
  requestId: number,
  decision: "approved" | "rejected",
  reviewerId?: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await env.DB.prepare(
    `SELECT id, circle_id, user_id, status FROM circle_join_requests WHERE id = ?`,
  )
    .bind(requestId)
    .first<{ id: number; circle_id: number; user_id: number; status: string }>();
  if (!row) return { ok: false, error: "Request not found." };
  if (row.status !== "pending") return { ok: false, error: "Already reviewed." };

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `UPDATE circle_join_requests SET status = ?, reviewed_at = ? WHERE id = ?`,
  )
    .bind(decision, now, requestId)
    .run();

  if (decision === "approved") {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO circle_members (circle_id, user_id, role) VALUES (?, ?, 'member')`,
    )
      .bind(row.circle_id, row.user_id)
      .run();
  }
  await logActivity({
    actorId: reviewerId ?? null,
    action: decision === "approved" ? "circle_join.approved" : "circle_join.rejected",
    subjectType: "circle_join",
    subjectId: String(requestId),
    detail: `Circle join #${requestId} ${decision}.`,
  });
  return { ok: true };
}

export async function upsertConnection(input: {
  fromUserId: number;
  toUserId: number;
  strength: number;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (input.fromUserId === input.toUserId) return { ok: false, error: "You cannot connect to yourself." };
  if (input.strength < 1 || input.strength > 4) return { ok: false, error: "Strength must be 1–4." };
  const target = await getUserById(input.toUserId);
  if (!target || target.status !== "active") return { ok: false, error: "Steward not found." };

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `INSERT INTO connections (from_user_id, to_user_id, strength, reason, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(from_user_id, to_user_id) DO UPDATE SET
       strength = excluded.strength,
       reason = excluded.reason,
       updated_at = excluded.updated_at`,
  )
    .bind(input.fromUserId, input.toUserId, input.strength, input.reason.trim(), now)
    .run();
  await env.DB.prepare(
    `INSERT INTO connection_history (from_user_id, to_user_id, strength, reason, recorded_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(input.fromUserId, input.toUserId, input.strength, input.reason.trim(), now)
    .run();
  return { ok: true };
}

export async function listConnectionsFor(userId: number): Promise<
  {
    id: number;
    other_id: number;
    display_name: string;
    avatar_url: string;
    strength: number;
    reason: string;
    direction: string;
  }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.strength, c.reason,
            CASE WHEN c.from_user_id = ? THEN c.to_user_id ELSE c.from_user_id END AS other_id,
            p.display_name,
            p.avatar_url,
            CASE WHEN c.from_user_id = ? THEN 'out' ELSE 'in' END AS direction
     FROM connections c
     JOIN profiles p ON p.user_id = CASE WHEN c.from_user_id = ? THEN c.to_user_id ELSE c.from_user_id END
     WHERE c.from_user_id = ? OR c.to_user_id = ?
     ORDER BY c.updated_at DESC`,
  )
    .bind(userId, userId, userId, userId, userId)
    .all<{
      id: number;
      other_id: number;
      display_name: string;
      avatar_url: string;
      strength: number;
      reason: string;
      direction: string;
    }>();
  return results;
}

export async function getOrCreateDmThread(userA: number, userB: number): Promise<number> {
  const existing = await env.DB.prepare(
    `SELECT t.id
     FROM steward_threads t
     JOIN steward_thread_participants a ON a.thread_id = t.id AND a.user_id = ?
     JOIN steward_thread_participants b ON b.thread_id = t.id AND b.user_id = ?
     WHERE t.is_group = 0 AND (
       SELECT COUNT(*) FROM steward_thread_participants p WHERE p.thread_id = t.id
     ) = 2`,
  )
    .bind(userA, userB)
    .first<{ id: number }>();
  if (existing) return existing.id;

  const thread = await env.DB.prepare(`INSERT INTO steward_threads DEFAULT VALUES RETURNING id`).first<{
    id: number;
  }>();
  if (!thread) throw new Error("Could not create thread");
  await env.DB.prepare(`INSERT INTO steward_thread_participants (thread_id, user_id) VALUES (?, ?)`)
    .bind(thread.id, userA)
    .run();
  await env.DB.prepare(`INSERT INTO steward_thread_participants (thread_id, user_id) VALUES (?, ?)`)
    .bind(thread.id, userB)
    .run();
  return thread.id;
}

export async function isThreadParticipant(threadId: number, userId: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM steward_thread_participants WHERE thread_id = ? AND user_id = ?`,
  )
    .bind(threadId, userId)
    .first();
  return Boolean(row);
}

/**
 * Add a message. The sender's copy counts as read; everyone else in the conversation gets one bell
 * notice (Roadmap 9.5), unless they already have an unread one for this conversation.
 * Returns the ids of the other people in the conversation (for optional emails).
 */
export async function addStewardMessage(
  threadId: number,
  fromUserId: number,
  body: string,
  fromName = "A steward",
): Promise<number[]> {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const href = `/stewards/messages?thread=${threadId}`;
  // Group messages: the bell says which group ("New message from Ana in Book club.").
  const info = await getStewardThreadInfo(threadId);
  const notice = info?.is_group
    ? `New message from ${fromName} in ${info.label}.`
    : `New message from ${fromName}.`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO steward_messages (thread_id, from_user_id, body, created_at) VALUES (?, ?, ?, ?)`,
    ).bind(threadId, fromUserId, body, now),
    env.DB.prepare(`UPDATE steward_threads SET last_message_at = ? WHERE id = ?`).bind(now, threadId),
    env.DB.prepare(
      `UPDATE steward_thread_participants SET last_read_at = ? WHERE thread_id = ? AND user_id = ?`,
    ).bind(now, threadId, fromUserId),
    env.DB.prepare(
      `INSERT INTO notifications (user_id, kind, event_id, message, href)
       SELECT tp.user_id, 'message', NULL, ?1, ?2
       FROM steward_thread_participants tp
       JOIN users u ON u.id = tp.user_id AND u.status = 'active'
       WHERE tp.thread_id = ?3 AND tp.user_id <> ?4
         AND NOT EXISTS (SELECT 1 FROM notifications n
                         WHERE n.user_id = tp.user_id AND n.read_at IS NULL AND n.kind = 'message' AND n.href = ?2)`,
    ).bind(notice.slice(0, 300), href, threadId, fromUserId),
  ]);
  const { results } = await env.DB.prepare(
    `SELECT user_id FROM steward_thread_participants WHERE thread_id = ? AND user_id <> ?`,
  )
    .bind(threadId, fromUserId)
    .all<{ user_id: number }>();
  return results.map((r) => r.user_id);
}

/** Opening a conversation marks it read, and clears its bell notices. */
export async function markStewardThreadRead(threadId: number, userId: number): Promise<void> {
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE steward_thread_participants SET last_read_at = ? WHERE thread_id = ? AND user_id = ?`,
    ).bind(now, threadId, userId),
    env.DB.prepare(
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND kind = 'message' AND href = ? AND read_at IS NULL`,
    ).bind(now, userId, `/stewards/messages?thread=${threadId}`),
  ]);
}

/** How many conversations have messages from others the person hasn't opened yet (badges, 9.5). */
export async function countUnreadMessageThreads(userId: number): Promise<number> {
  try {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM steward_thread_participants me
       WHERE me.user_id = ?1 AND EXISTS (
         SELECT 1 FROM steward_messages m
         WHERE m.thread_id = me.thread_id AND m.from_user_id <> ?1
           AND (me.last_read_at IS NULL OR m.created_at > me.last_read_at))`,
    )
      .bind(userId)
      .first<{ n: number }>();
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

export type MessageableSteward = { id: number; name: string; avatar_url: string };

/** Active stewards who accept messages, for the "New message" picker (Roadmap 9.3). No emails. */
export async function listMessageableStewards(exceptUserId: number): Promise<MessageableSteward[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, p.display_name AS name, COALESCE(p.avatar_url, '') AS avatar_url
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id AND pref.allow_messages = 1
     WHERE u.status = 'active' AND u.id <> ? AND TRIM(COALESCE(p.display_name, '')) <> ''
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  )
    .bind(exceptUserId)
    .all<MessageableSteward>();
  return results;
}

// Roadmap 9.5: optional email notifications (Q9.3: off unless the person turns them on).
export type NotificationSettings = { email_messages: boolean; email_forum_replies: boolean; email_mentions: boolean };
export type EmailNotifyKind = "messages" | "forum_replies" | "mentions";

export async function getNotificationSettings(userId: number): Promise<NotificationSettings> {
  const row = await env.DB.prepare(
    `SELECT email_messages, email_forum_replies, email_mentions FROM notification_settings WHERE user_id = ?`,
  )
    .bind(userId)
    .first<{ email_messages: number; email_forum_replies: number; email_mentions: number }>();
  return {
    email_messages: !!row?.email_messages,
    email_forum_replies: !!row?.email_forum_replies,
    email_mentions: !!row?.email_mentions,
  };
}

export async function saveNotificationSettings(userId: number, s: NotificationSettings): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO notification_settings (user_id, email_messages, email_forum_replies, email_mentions, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (user_id) DO UPDATE SET email_messages = ?2, email_forum_replies = ?3, email_mentions = ?4, updated_at = ?5`,
  )
    .bind(userId, s.email_messages ? 1 : 0, s.email_forum_replies ? 1 : 0, s.email_mentions ? 1 : 0, nowIso())
    .run();
}

/** Of the given people, the active ones who asked for this kind of email. */
export async function listEmailNotifyRecipients(
  kind: EmailNotifyKind,
  userIds: number[],
): Promise<{ id: number; email: string }[]> {
  const ids = [...new Set(userIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return [];
  const column = { messages: "email_messages", forum_replies: "email_forum_replies", mentions: "email_mentions" }[kind];
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email FROM users u
     JOIN notification_settings ns ON ns.user_id = u.id AND ns.${column} = 1
     WHERE u.status = 'active' AND TRIM(COALESCE(u.email, '')) <> '' AND u.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(ids))
    .all<{ id: number; email: string }>();
  return results;
}

export async function listStewardThreads(userId: number): Promise<
  {
    id: number;
    last_message_at: string;
    other_id: number | null;
    other_name: string;
    other_avatar: string;
    preview: string;
    /** Messages from others since the person last opened this conversation. */
    unread: number;
    /** Group messages: 1 = a group. For groups, other_name is the group's name (or its members' names). */
    is_group: number;
    group_name: string;
    member_count: number;
  }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.last_message_at, t.is_group, t.name AS group_name,
            (SELECT COUNT(*) FROM steward_thread_participants c WHERE c.thread_id = t.id) AS member_count,
            (SELECT group_concat(COALESCE(NULLIF(p.display_name, ''), 'Steward'), '|')
             FROM steward_thread_participants op LEFT JOIN profiles p ON p.user_id = op.user_id
             WHERE op.thread_id = t.id AND op.user_id != ?1) AS member_names,
            (SELECT op.user_id FROM steward_thread_participants op
             WHERE op.thread_id = t.id AND op.user_id != ?1 ORDER BY op.user_id ASC LIMIT 1) AS other_id,
            (SELECT COUNT(*) FROM steward_messages um
             WHERE um.thread_id = t.id AND um.from_user_id != ?1
               AND (me.last_read_at IS NULL OR um.created_at > me.last_read_at)) AS unread,
            COALESCE((
              SELECT COALESCE(p.display_name, u.email)
              FROM steward_thread_participants op
              JOIN users u ON u.id = op.user_id
              LEFT JOIN profiles p ON p.user_id = op.user_id
              WHERE op.thread_id = t.id AND op.user_id != ?1
              ORDER BY op.user_id ASC
              LIMIT 1
            ), 'Steward') AS other_name,
            COALESCE((
              SELECT COALESCE(p.avatar_url, '')
              FROM steward_thread_participants op
              LEFT JOIN profiles p ON p.user_id = op.user_id
              WHERE op.thread_id = t.id AND op.user_id != ?1
              ORDER BY op.user_id ASC
              LIMIT 1
            ), '') AS other_avatar,
            COALESCE((
              SELECT m.body FROM steward_messages m
              WHERE m.thread_id = t.id
              ORDER BY m.created_at DESC, m.id DESC LIMIT 1
            ), '') AS preview
     FROM steward_threads t
     JOIN steward_thread_participants me ON me.thread_id = t.id AND me.user_id = ?1
     ORDER BY t.last_message_at DESC`,
  )
    .bind(userId)
    .all<{
      id: number;
      last_message_at: string;
      other_id: number | null;
      other_name: string;
      other_avatar: string;
      preview: string;
      unread: number;
      is_group: number;
      group_name: string;
      member_count: number;
      member_names: string | null;
    }>();
  return results.map(({ member_names, ...t }) =>
    t.is_group
      ? { ...t, other_name: groupThreadLabel(t.group_name, (member_names ?? "").split("|").filter(Boolean)), other_avatar: "" }
      : t,
  );
}

// ---- Group messages (up to 20 people, optional name; any member can rename, add, remove or leave) ----

export const GROUP_MESSAGE_MAX_MEMBERS = 20;

/** A group's name, or its members' names when it has none ("Ana, Ben and 3 others"). */
export function groupThreadLabel(name: string, memberNames: string[]): string {
  const clean = (name ?? "").trim();
  if (clean) return clean;
  const names = memberNames.filter(Boolean);
  if (names.length === 0) return "Just you";
  if (names.length === 1) return names[0];
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} others`;
}

export type StewardThreadInfo = {
  id: number;
  is_group: boolean;
  name: string;
  /** Name, or every member's name when there is none (the same for everyone; used in notices and emails). */
  label: string;
  member_ids: number[];
};

export async function getStewardThreadInfo(threadId: number): Promise<StewardThreadInfo | null> {
  const thread = await env.DB.prepare(`SELECT id, is_group, name FROM steward_threads WHERE id = ?`)
    .bind(threadId)
    .first<{ id: number; is_group: number; name: string }>();
  if (!thread) return null;
  const { results } = await env.DB.prepare(
    `SELECT tp.user_id, COALESCE(NULLIF(p.display_name, ''), 'Steward') AS name
     FROM steward_thread_participants tp LEFT JOIN profiles p ON p.user_id = tp.user_id
     WHERE tp.thread_id = ? ORDER BY name COLLATE NOCASE`,
  )
    .bind(threadId)
    .all<{ user_id: number; name: string }>();
  return {
    id: thread.id,
    is_group: !!thread.is_group,
    name: thread.name ?? "",
    label: groupThreadLabel(thread.name ?? "", results.map((r) => r.name)),
    member_ids: results.map((r) => r.user_id),
  };
}

export type GroupMember = { id: number; name: string; avatar_url: string; accepts_messages: boolean };

/** Current members of a conversation, by name. */
export async function listStewardThreadMembers(threadId: number): Promise<GroupMember[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, COALESCE(NULLIF(p.display_name, ''), 'Steward') AS name, COALESCE(p.avatar_url, '') AS avatar_url,
            COALESCE(pref.allow_messages, 0) AS accepts
     FROM steward_thread_participants tp
     JOIN users u ON u.id = tp.user_id
     LEFT JOIN profiles p ON p.user_id = tp.user_id
     LEFT JOIN preferences pref ON pref.user_id = tp.user_id
     WHERE tp.thread_id = ?
     ORDER BY name COLLATE NOCASE`,
  )
    .bind(threadId)
    .all<{ id: number; name: string; avatar_url: string; accepts: number }>();
  return results.map((r) => ({ id: r.id, name: r.name, avatar_url: r.avatar_url, accepts_messages: !!r.accepts }));
}

/**
 * Of the given people, which can be put in a group: active stewards who accept messages.
 * Returns { ok: ids that can, refused: names of those who have turned messages off }.
 */
export async function checkGroupInvitees(
  userIds: number[],
): Promise<{ ok: number[]; refused: string[]; missing: number[] }> {
  const ids = [...new Set(userIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return { ok: [], refused: [], missing: [] };
  const { results } = await env.DB.prepare(
    `SELECT u.id, COALESCE(NULLIF(p.display_name, ''), 'Steward') AS name, COALESCE(pref.allow_messages, 0) AS accepts
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN preferences pref ON pref.user_id = u.id
     WHERE u.status = 'active' AND u.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(ids))
    .all<{ id: number; name: string; accepts: number }>();
  const found = new Set(results.map((r) => r.id));
  return {
    ok: results.filter((r) => r.accepts).map((r) => r.id),
    refused: results.filter((r) => !r.accepts).map((r) => r.name),
    missing: ids.filter((id) => !found.has(id)),
  };
}

/** Active directory-listed stewards who turned messages off (shown greyed out in the group picker). */
export async function listStewardsNotAcceptingMessages(exceptUserId: number): Promise<{ id: number; name: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, p.display_name AS name
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id AND pref.allow_messages = 0 AND pref.allow_directory = 1
     WHERE u.status = 'active' AND u.id <> ? AND TRIM(COALESCE(p.display_name, '')) <> ''
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  )
    .bind(exceptUserId)
    .all<{ id: number; name: string }>();
  return results;
}

function systemLine(threadId: number, actorId: number, body: string, now: string) {
  return [
    env.DB.prepare(
      `INSERT INTO steward_messages (thread_id, from_user_id, body, created_at, kind) VALUES (?, ?, ?, ?, 'system')`,
    ).bind(threadId, actorId, body.slice(0, 4000), now),
    env.DB.prepare(`UPDATE steward_threads SET last_message_at = ? WHERE id = ?`).bind(now, threadId),
    env.DB.prepare(
      `UPDATE steward_thread_participants SET last_read_at = ? WHERE thread_id = ? AND user_id = ?`,
    ).bind(now, threadId, actorId),
  ];
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

async function namesOf(userIds: number[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const { results } = await env.DB.prepare(
    `SELECT u.id, COALESCE(NULLIF(p.display_name, ''), 'Steward') AS name
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(userIds))
    .all<{ id: number; name: string }>();
  const byId = new Map(results.map((r) => [r.id, r.name]));
  return userIds.map((id) => byId.get(id) ?? "Steward");
}

/** Start a group. memberIds are the other people (already checked); the creator is always in it. */
export async function createGroupThread(
  creatorId: number,
  creatorName: string,
  memberIds: number[],
  name: string,
): Promise<number> {
  const now = nowIso();
  const thread = await env.DB.prepare(
    `INSERT INTO steward_threads (is_group, name, created_by, created_at, last_message_at) VALUES (1, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(name.trim().slice(0, 80), creatorId, now, now)
    .first<{ id: number }>();
  if (!thread) throw new Error("Could not create group");
  const ids = [creatorId, ...memberIds.filter((id) => id !== creatorId)];
  const clean = name.trim().slice(0, 80);
  await env.DB.batch([
    ...ids.map((id) =>
      env.DB.prepare(`INSERT OR IGNORE INTO steward_thread_participants (thread_id, user_id, last_read_at) VALUES (?, ?, ?)`)
        .bind(thread.id, id, id === creatorId ? now : null),
    ),
    ...systemLine(thread.id, creatorId, clean ? `${creatorName} started the group “${clean}”` : `${creatorName} started the group`, now),
    env.DB.prepare(
      `INSERT INTO notifications (user_id, kind, event_id, message, href)
       SELECT value, 'message', NULL, ?, ? FROM json_each(?)`,
    ).bind(
      `${creatorName} added you to ${clean ? `the group “${clean}”` : "a group conversation"}.`.slice(0, 300),
      `/stewards/messages?thread=${thread.id}`,
      JSON.stringify(ids.filter((id) => id !== creatorId)),
    ),
  ]);
  return thread.id;
}

export async function renameGroupThread(threadId: number, actorId: number, actorName: string, name: string): Promise<void> {
  const clean = name.trim().slice(0, 80);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(`UPDATE steward_threads SET name = ? WHERE id = ? AND is_group = 1`).bind(clean, threadId),
    ...systemLine(threadId, actorId, clean ? `${actorName} renamed the group “${clean}”` : `${actorName} removed the group name`, now),
  ]);
}

/** Add people (already checked, and within the 20-person cap). Returns the names added. */
export async function addGroupMembers(
  threadId: number,
  actorId: number,
  actorName: string,
  userIds: number[],
): Promise<string[]> {
  if (userIds.length === 0) return [];
  const now = nowIso();
  const names = await namesOf(userIds);
  const info = await getStewardThreadInfo(threadId);
  const groupName = info?.name ? `the group “${info.name}”` : "a group conversation";
  await env.DB.batch([
    ...userIds.flatMap((id) => [
      env.DB.prepare(`INSERT OR IGNORE INTO steward_thread_participants (thread_id, user_id, last_read_at) VALUES (?, ?, NULL)`)
        .bind(threadId, id),
      env.DB.prepare(`DELETE FROM steward_thread_former_members WHERE thread_id = ? AND user_id = ?`).bind(threadId, id),
    ]),
    ...systemLine(threadId, actorId, `${actorName} added ${joinNames(names)}`, now),
    env.DB.prepare(
      `INSERT INTO notifications (user_id, kind, event_id, message, href)
       SELECT value, 'message', NULL, ?, ? FROM json_each(?)`,
    ).bind(`${actorName} added you to ${groupName}.`.slice(0, 300), `/stewards/messages?thread=${threadId}`, JSON.stringify(userIds)),
  ]);
  return names;
}

/**
 * Take someone out of a group (actorId === userId means they left). They keep a read-only copy up to now
 * and stop seeing anything new. Their unread notices for the group are cleared.
 */
export async function removeGroupMember(threadId: number, actorId: number, actorName: string, userId: number): Promise<void> {
  const now = nowIso();
  const [name] = await namesOf([userId]);
  const line = actorId === userId ? `${actorName} left the group` : `${actorName} removed ${name}`;
  await env.DB.batch([
    ...systemLine(threadId, actorId, line, now),
    env.DB.prepare(`DELETE FROM steward_thread_participants WHERE thread_id = ? AND user_id = ?`).bind(threadId, userId),
    env.DB.prepare(
      `INSERT INTO steward_thread_former_members (thread_id, user_id, left_at, last_message_id)
       VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(id), 0) FROM steward_messages WHERE thread_id = ?1))
       ON CONFLICT (thread_id, user_id) DO UPDATE SET left_at = excluded.left_at, last_message_id = excluded.last_message_id`,
    ).bind(threadId, userId, now),
    env.DB.prepare(
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND kind = 'message' AND href = ? AND read_at IS NULL`,
    ).bind(now, userId, `/stewards/messages?thread=${threadId}`),
  ]);
}

/** Groups the person left or was removed from (read-only, newest first). */
export async function listFormerGroupThreads(
  userId: number,
): Promise<{ id: number; label: string; left_at: string; preview: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.name, f.left_at,
            (SELECT group_concat(COALESCE(NULLIF(p.display_name, ''), 'Steward'), '|')
             FROM steward_thread_participants op LEFT JOIN profiles p ON p.user_id = op.user_id
             WHERE op.thread_id = t.id) AS member_names,
            COALESCE((SELECT m.body FROM steward_messages m
                      WHERE m.thread_id = t.id AND m.id <= f.last_message_id
                      ORDER BY m.created_at DESC, m.id DESC LIMIT 1), '') AS preview
     FROM steward_thread_former_members f
     JOIN steward_threads t ON t.id = f.thread_id
     WHERE f.user_id = ?
     ORDER BY f.left_at DESC`,
  )
    .bind(userId)
    .all<{ id: number; name: string; left_at: string; member_names: string | null; preview: string }>();
  return results.map((r) => ({
    id: r.id,
    label: groupThreadLabel(r.name, (r.member_names ?? "").split("|").filter(Boolean)),
    left_at: r.left_at,
    preview: r.preview,
  }));
}

export async function listStewardMessages(
  threadId: number,
  userId: number,
): Promise<
  {
    id: number;
    from_user_id: number;
    body: string;
    created_at: string;
    display_name: string;
    avatar_url: string;
    /** 'text' or 'system' (a small line such as "Ana added Ben"). */
    kind: string;
  }[]
> {
  const member = await env.DB.prepare(
    `SELECT 1 AS ok FROM steward_thread_participants WHERE thread_id = ? AND user_id = ?`,
  )
    .bind(threadId, userId)
    .first();
  // Group messages: someone who left or was removed sees the conversation only up to that moment.
  let until: number | null = null;
  if (!member) {
    const former = await env.DB.prepare(
      `SELECT last_message_id FROM steward_thread_former_members WHERE thread_id = ? AND user_id = ?`,
    )
      .bind(threadId, userId)
      .first<{ last_message_id: number }>();
    if (!former) return [];
    until = former.last_message_id;
  }

  const { results } = await env.DB.prepare(
    `SELECT m.id, m.from_user_id, m.body, m.created_at, m.kind,
            COALESCE(p.display_name, u.email) AS display_name,
            COALESCE(p.avatar_url, '') AS avatar_url
     FROM steward_messages m
     JOIN users u ON u.id = m.from_user_id
     LEFT JOIN profiles p ON p.user_id = m.from_user_id
     WHERE m.thread_id = ?1 AND (?2 IS NULL OR m.id <= ?2)
     ORDER BY m.created_at ASC, m.id ASC`,
  )
    .bind(threadId, until)
    .all<{
      id: number;
      from_user_id: number;
      body: string;
      created_at: string;
      display_name: string;
      avatar_url: string;
      kind: string;
    }>();
  return results;
}

export async function userCanMessage(userId: number): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT allow_messages FROM preferences WHERE user_id = ?`)
    .bind(userId)
    .first<{ allow_messages: number }>();
  return !!row?.allow_messages;
}

export type EmailThreadFilters = {
  q?: string;
  status?: string;
};

export type EmailThreadRow = {
  id: number;
  subject: string;
  status: string;
  last_message_at: string;
  preview: string;
  from_addr: string;
  last_admin_name: string;
};

/** Pulls the bare address out of "Name <a@b.c>" or "a@b.c", lower-cased. */
export function extractEmailAddress(raw: string): string {
  const match = /<([^>]+)>/.exec(raw ?? "");
  return (match ? match[1] : raw ?? "").trim().toLowerCase();
}

export type KnownSteward = { id: number; display_name: string; avatar_url: string };

/** Active stewards whose account email matches one of these addresses, keyed by address. */
export async function findStewardsByEmails(addresses: string[]): Promise<Map<string, KnownSteward>> {
  const emails = [...new Set(addresses.map(extractEmailAddress).filter(Boolean))].slice(0, 90);
  const out = new Map<string, KnownSteward>();
  if (emails.length === 0) return out;
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, COALESCE(p.display_name, u.email) AS display_name, COALESCE(p.avatar_url, '') AS avatar_url
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND u.email IN (${emails.map(() => "?").join(", ")})`,
  )
    .bind(...emails)
    .all<KnownSteward & { email: string }>();
  for (const r of results) {
    out.set(r.email.toLowerCase(), { id: r.id, display_name: r.display_name, avatar_url: r.avatar_url });
  }
  return out;
}

export async function listEmailThreads(filters: EmailThreadFilters = {}): Promise<EmailThreadRow[]> {
  const clauses: string[] = ["1=1"];
  const binds: string[] = [];
  const q = filters.q?.trim();
  if (q) {
    clauses.push(
      `(t.subject LIKE ? OR t.from_addr LIKE ? OR EXISTS (
         SELECT 1 FROM email_messages m
         WHERE m.thread_id = t.id
           AND (m.body_text LIKE ? OR m.from_addr LIKE ? OR m.to_addrs LIKE ?)
       ))`,
    );
    const like = `%${q}%`;
    binds.push(like, like, like, like, like);
  }
  const status = filters.status?.trim();
  if (status === "open" || status === "closed") {
    clauses.push(`t.status = ?`);
    binds.push(status);
  }

  const stmt = env.DB.prepare(
    `SELECT t.id, t.subject, t.status, t.last_message_at, t.from_addr, t.last_admin_name,
            COALESCE((
              SELECT m.body_text FROM email_messages m
              WHERE m.thread_id = t.id
              ORDER BY m.created_at DESC, m.id DESC LIMIT 1
            ), '') AS preview
     FROM email_threads t
     WHERE ${clauses.join(" AND ")}
     ORDER BY t.last_message_at DESC`,
  );
  const { results } = binds.length
    ? await stmt.bind(...binds).all<EmailThreadRow>()
    : await stmt.all<EmailThreadRow>();
  return results;
}

export async function getEmailThread(threadId: number): Promise<{
  thread: {
    id: number;
    subject: string;
    status: string;
    from_addr: string;
    last_admin_name: string;
  } | null;
  messages: {
    id: number;
    direction: string;
    from_addr: string;
    to_addrs: string;
    body_text: string;
    created_at: string;
    admin_name: string;
  }[];
}> {
  const thread = await env.DB.prepare(
    `SELECT id, subject, status, from_addr, last_admin_name FROM email_threads WHERE id = ?`,
  )
    .bind(threadId)
    .first<{
      id: number;
      subject: string;
      status: string;
      from_addr: string;
      last_admin_name: string;
    }>();
  if (!thread) return { thread: null, messages: [] };
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.direction, m.from_addr, m.to_addrs, m.body_text, m.created_at,
            COALESCE(p.display_name, u.email, '') AS admin_name
     FROM email_messages m
     LEFT JOIN users u ON u.id = m.admin_user_id
     LEFT JOIN profiles p ON p.user_id = m.admin_user_id
     WHERE m.thread_id = ?
     ORDER BY m.created_at ASC, m.id ASC`,
  )
    .bind(threadId)
    .all<{
      id: number;
      direction: string;
      from_addr: string;
      to_addrs: string;
      body_text: string;
      created_at: string;
      admin_name: string;
    }>();
  return { thread, messages: results };
}

export async function setEmailThreadStatus(
  threadId: number,
  status: "open" | "closed",
): Promise<boolean> {
  const result = await env.DB.prepare(`UPDATE email_threads SET status = ? WHERE id = ?`)
    .bind(status, threadId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function getEmailReplyTarget(
  threadId: number,
): Promise<{ to: string; subject: string } | null> {
  const thread = await env.DB.prepare(`SELECT subject FROM email_threads WHERE id = ?`)
    .bind(threadId)
    .first<{ subject: string }>();
  if (!thread) return null;
  const lastInbound = await env.DB.prepare(
    `SELECT from_addr FROM email_messages
     WHERE thread_id = ? AND direction = 'inbound'
     ORDER BY created_at DESC, id DESC LIMIT 1`,
  )
    .bind(threadId)
    .first<{ from_addr: string }>();
  if (!lastInbound) return null;
  return { to: lastInbound.from_addr, subject: thread.subject };
}

export async function saveOutboundEmail(input: {
  threadId: number;
  adminUserId: number;
  to: string;
  body: string;
  providerId?: string | null;
  adminName?: string;
}): Promise<void> {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `INSERT INTO email_messages (thread_id, direction, from_addr, to_addrs, body_text, admin_user_id, provider_id, created_at)
     VALUES (?, 'outbound', 'contact@weallcanada.org', ?, ?, ?, ?, ?)`,
  )
    .bind(
      input.threadId,
      input.to,
      input.body.trim(),
      input.adminUserId,
      input.providerId ?? null,
      now,
    )
    .run();
  await env.DB.prepare(
    `UPDATE email_threads
     SET last_message_at = ?, last_admin_name = COALESCE(?, last_admin_name)
     WHERE id = ?`,
  )
    .bind(now, input.adminName ?? "", input.threadId)
    .run();
}

export async function countActiveStewards(): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE status = 'active'`).first<{ n: number }>();
  return row?.n ?? 0;
}

export type CampaignRecipient = {
  id: number;
  email: string;
  display_name: string;
};

export async function listActiveStewardEmails(): Promise<CampaignRecipient[]> {
  return listSegmentRecipients({ filters: [] });
}

export async function listSegmentRecipients(segment: {
  filters: { kind: string; value: string }[];
}): Promise<CampaignRecipient[]> {
  // Everyone eligible for newsletters, narrowed by each filter (all must match).
  const clauses: string[] = [];
  const binds: (string | number)[] = [];
  for (const f of segment.filters ?? []) {
    if (!f.value) continue;
    if (f.kind === "circle") {
      clauses.push(`AND EXISTS (SELECT 1 FROM circle_members cm WHERE cm.user_id = u.id AND cm.circle_id = ?)`);
      binds.push(Number(f.value));
    } else if (f.kind === "role" && f.value === "circle_lead") {
      // "Circle leads" = anyone holding a named role (Leader, Delegate, Facilitator, Secretary).
      clauses.push(`AND EXISTS (SELECT 1 FROM circle_role_assignments ra WHERE ra.user_id = u.id)`);
    } else if (f.kind === "role") {
      clauses.push(
        `AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.name = ?)`,
      );
      binds.push(f.value);
    } else if (f.kind === "interest") {
      clauses.push(`AND ('|' || COALESCE(p.interests, '') || '|') LIKE ?`);
      binds.push(`%|${f.value}|%`);
    }
  }
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, COALESCE(p.display_name, u.email) AS display_name
     FROM users u
     JOIN preferences pref ON pref.user_id = u.id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND pref.email_updates = 1
     ${clauses.join("\n     ")}
     ORDER BY display_name COLLATE NOCASE`,
  )
    .bind(...binds)
    .all<CampaignRecipient>();
  return results;
}

export async function listEmailTemplates(): Promise<
  { id: number; name: string; subject: string; body_html: string; header_variant: string }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, subject, body_html, header_variant FROM email_templates ORDER BY name COLLATE NOCASE`,
  ).all<{ id: number; name: string; subject: string; body_html: string; header_variant: string }>();
  return results;
}

export async function getEmailTemplate(id: number) {
  return env.DB.prepare(
    `SELECT id, name, subject, body_html, header_variant FROM email_templates WHERE id = ?`,
  )
    .bind(id)
    .first<{ id: number; name: string; subject: string; body_html: string; header_variant: string }>();
}

export async function listCircles(): Promise<{ id: number; name: string; slug: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, slug FROM circles WHERE status = 'active' ORDER BY name COLLATE NOCASE`,
  ).all<{ id: number; name: string; slug: string }>();
  return results;
}

export type CampaignRow = {
  id: number;
  name: string;
  subject: string;
  body_text: string;
  body_html: string;
  segment: string;
  status: string;
  campaign_type: string;
  header_variant: string;
  stats_json: string;
  recipient_count: number;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export async function createCampaign(input: {
  name: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  segment?: string;
  campaignType?: string;
  headerVariant?: string;
  createdBy: number;
  recipients: CampaignRecipient[];
  status: "draft" | "sent" | "simulated";
  stats?: Record<string, number>;
}): Promise<number> {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const sentAt = input.status === "draft" ? null : now;
  const stats = JSON.stringify(
    input.stats ?? {
      sent: input.status === "draft" ? 0 : input.recipients.length,
      delivered: 0,
      opened: 0,
      clicked: 0,
      bounced: 0,
    },
  );
  const campaign = await env.DB.prepare(
    `INSERT INTO email_campaigns
      (name, subject, body_text, body_html, segment, status, campaign_type, header_variant, stats_json,
       created_by, recipient_count, sent_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  )
    .bind(
      input.name,
      input.subject,
      input.body,
      input.bodyHtml ?? "",
      input.segment ?? "all_opted_in",
      input.status,
      input.campaignType ?? "marketing",
      input.headerVariant ?? "weall_banner",
      stats,
      input.createdBy,
      input.recipients.length,
      sentAt,
      now,
      now,
    )
    .first<{ id: number }>();
  if (!campaign) throw new Error("Could not create campaign");

  if (input.status !== "draft") {
    for (const r of input.recipients) {
      await env.DB.prepare(
        `INSERT INTO email_campaign_recipients (campaign_id, user_id, email, status)
         VALUES (?, ?, ?, ?)`,
      )
        .bind(campaign.id, r.id, r.email, input.status === "sent" ? "sent" : "simulated")
        .run();
    }
  }
  return campaign.id;
}

export async function updateCampaignDraft(
  id: number,
  input: {
    name: string;
    subject: string;
    body: string;
    bodyHtml: string;
    segment: string;
    campaignType: string;
    headerVariant: string;
  },
): Promise<boolean> {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const result = await env.DB.prepare(
    `UPDATE email_campaigns
     SET name = ?, subject = ?, body_text = ?, body_html = ?, segment = ?,
         campaign_type = ?, header_variant = ?, updated_at = ?
     WHERE id = ? AND status = 'draft'`,
  )
    .bind(
      input.name,
      input.subject,
      input.body,
      input.bodyHtml,
      input.segment,
      input.campaignType,
      input.headerVariant,
      now,
      id,
    )
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function getCampaign(id: number): Promise<CampaignRow | null> {
  return env.DB.prepare(
    `SELECT id, name, subject, body_text, body_html, segment, status, campaign_type, header_variant,
            stats_json, recipient_count, sent_at, created_at, updated_at
     FROM email_campaigns WHERE id = ?`,
  )
    .bind(id)
    .first<CampaignRow>();
}

export async function listCampaigns(): Promise<CampaignRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, subject, body_text, body_html, segment, status, campaign_type, header_variant,
            stats_json, recipient_count, sent_at, created_at, updated_at
     FROM email_campaigns
     ORDER BY updated_at DESC, created_at DESC`,
  ).all<CampaignRow>();
  return results;
}

export async function listCampaignRecipients(
  campaignId: number,
): Promise<{ email: string; status: string; display_name: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT r.email, r.status, COALESCE(p.display_name, r.email) AS display_name
     FROM email_campaign_recipients r
     LEFT JOIN profiles p ON p.user_id = r.user_id
     WHERE r.campaign_id = ?
     ORDER BY display_name COLLATE NOCASE`,
  )
    .bind(campaignId)
    .all<{ email: string; status: string; display_name: string }>();
  return results;
}

export async function listUserCircles(
  userId: number,
): Promise<{ id: number; slug: string; name: string; color_token: string; role: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.color_token, cm.role
     FROM circle_members cm
     JOIN circles c ON c.id = cm.circle_id
     WHERE cm.user_id = ?
     ORDER BY c.name COLLATE NOCASE`,
  )
    .bind(userId)
    .all<{ id: number; slug: string; name: string; color_token: string; role: string }>();
  return results;
}

export type CircleMapCircle = {
  id: number;
  slug: string;
  name: string;
  color_token: string;
  status: "active" | "dormant";
  member_count: number;
};

export type CircleMapPerson = {
  user_id: number;
  circle_id: number;
  display_name: string;
  bio: string;
  avatar_url: string;
  role: "lead" | "member" | null;
  pending: boolean;
};

export type CircleMapOfficialLink = {
  id: number;
  user_id: number;
  circle_a_id: number;
  circle_b_id: number;
  status: "pending" | "active" | "rejected";
  display_name: string;
};

/** People in circles (plus pending joins) and active official bridges for the circle map. */
export async function getCircleMapGraph(): Promise<{
  circles: CircleMapCircle[];
  people: CircleMapPerson[];
  officialLinks: CircleMapOfficialLink[];
}> {
  const { results: circles } = await env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.color_token, c.status,
            (SELECT COUNT(*) FROM circle_members cm WHERE cm.circle_id = c.id) AS member_count
     FROM circles c
     ORDER BY CASE c.slug WHEN 'central' THEN 0 ELSE 1 END, c.name COLLATE NOCASE`,
  ).all<CircleMapCircle>();

  const { results: members } = await env.DB.prepare(
    `SELECT cm.user_id, cm.circle_id,
            COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name,
            COALESCE(NULLIF(p.bio, ''), '') AS bio,
            COALESCE(p.avatar_url, '') AS avatar_url,
            cm.role AS role,
            0 AS pending
     FROM circle_members cm
     JOIN users u ON u.id = cm.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active'`,
  ).all<CircleMapPerson>();

  const { results: pending } = await env.DB.prepare(
    `SELECT jr.user_id, jr.circle_id,
            COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name,
            COALESCE(NULLIF(p.bio, ''), '') AS bio,
            COALESCE(p.avatar_url, '') AS avatar_url,
            NULL AS role,
            1 AS pending
     FROM circle_join_requests jr
     JOIN users u ON u.id = jr.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE jr.status = 'pending' AND u.status = 'active'
       AND NOT EXISTS (
         SELECT 1 FROM circle_members cm
         WHERE cm.circle_id = jr.circle_id AND cm.user_id = jr.user_id
       )`,
  ).all<CircleMapPerson>();

  const { results: officialLinks } = await env.DB.prepare(
    `SELECT cl.id, cl.user_id, cl.circle_a_id, cl.circle_b_id, cl.status,
            COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name
     FROM circle_links cl
     JOIN users u ON u.id = cl.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE cl.status = 'active'`,
  ).all<CircleMapOfficialLink>();

  return {
    circles,
    people: [...members, ...pending.map((p) => ({ ...p, pending: Boolean(p.pending) }))],
    officialLinks,
  };
}

function orderedCirclePair(a: number, b: number): [number, number] | null {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  return a < b ? [a, b] : [b, a];
}

async function isCircleLead(circleId: number, userId: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_members WHERE circle_id = ? AND user_id = ? AND role = 'lead'`,
  )
    .bind(circleId, userId)
    .first<{ ok: number }>();
  return Boolean(row);
}

async function isMemberOfBoth(userId: number, a: number, b: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM circle_members
     WHERE user_id = ? AND circle_id IN (?, ?)`,
  )
    .bind(userId, a, b)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= 2;
}

/** Self-nominate (pending) or lead/admin assign (active) a person as link between two circles. */
export async function nominateCircleLink(input: {
  actorId: number;
  actorIsAdmin: boolean;
  userId: number;
  circleAId: number;
  circleBId: number;
}): Promise<{ ok: true; status: "pending" | "active" } | { ok: false; error: string }> {
  const pair = orderedCirclePair(input.circleAId, input.circleBId);
  if (!pair) return { ok: false, error: "Pick two different circles." };
  const [circleAId, circleBId] = pair;

  if (!(await isMemberOfBoth(input.userId, circleAId, circleBId))) {
    return { ok: false, error: "That person needs to be in both circles first." };
  }

  const canAssign =
    input.actorIsAdmin ||
    (await isCircleLead(circleAId, input.actorId)) ||
    (await isCircleLead(circleBId, input.actorId));
  const isSelf = input.actorId === input.userId;

  if (!canAssign && !isSelf) {
    return { ok: false, error: "Only the person, a circle lead, or an admin can nominate a link." };
  }

  const status: "pending" | "active" = canAssign ? "active" : "pending";
  const reviewedAt = status === "active" ? new Date().toISOString() : null;
  const reviewedBy = status === "active" ? input.actorId : null;

  const existing = await env.DB.prepare(
    `SELECT id, status FROM circle_links
     WHERE user_id = ? AND circle_a_id = ? AND circle_b_id = ?`,
  )
    .bind(input.userId, circleAId, circleBId)
    .first<{ id: number; status: string }>();

  if (existing?.status === "active") {
    return { ok: false, error: "That official link is already in place." };
  }
  if (existing?.status === "pending" && status === "pending") {
    return { ok: false, error: "A nomination is already pending." };
  }

  if (existing) {
    await env.DB.prepare(
      `UPDATE circle_links
       SET status = ?, nominated_by = ?, created_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
           reviewed_at = ?, reviewed_by = ?
       WHERE id = ?`,
    )
      .bind(status, input.actorId, reviewedAt, reviewedBy, existing.id)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO circle_links
         (user_id, circle_a_id, circle_b_id, status, nominated_by, reviewed_at, reviewed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(input.userId, circleAId, circleBId, status, input.actorId, reviewedAt, reviewedBy)
      .run();
  }

  return { ok: true, status };
}

export async function reviewCircleLink(input: {
  linkId: number;
  actorId: number;
  actorIsAdmin: boolean;
  decision: "approved" | "rejected";
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await env.DB.prepare(
    `SELECT id, user_id, circle_a_id, circle_b_id, status FROM circle_links WHERE id = ?`,
  )
    .bind(input.linkId)
    .first<{
      id: number;
      user_id: number;
      circle_a_id: number;
      circle_b_id: number;
      status: string;
    }>();

  if (!row) return { ok: false, error: "Link not found." };
  if (row.status !== "pending") return { ok: false, error: "That nomination is no longer pending." };

  const canReview =
    input.actorIsAdmin ||
    (await isCircleLead(row.circle_a_id, input.actorId)) ||
    (await isCircleLead(row.circle_b_id, input.actorId));
  if (!canReview) {
    return { ok: false, error: "Only a circle lead or admin can review this link." };
  }

  if (input.decision === "approved" && !(await isMemberOfBoth(row.user_id, row.circle_a_id, row.circle_b_id))) {
    return { ok: false, error: "That person is no longer in both circles." };
  }

  await env.DB.prepare(
    `UPDATE circle_links
     SET status = ?, reviewed_at = ?, reviewed_by = ?
     WHERE id = ?`,
  )
    .bind(
      input.decision === "approved" ? "active" : "rejected",
      new Date().toISOString(),
      input.actorId,
      input.linkId,
    )
    .run();

  return { ok: true };
}

export async function listPendingCircleLinksForReview(
  actorId: number,
  actorIsAdmin: boolean,
): Promise<
  {
    id: number;
    user_id: number;
    display_name: string;
    circle_a_id: number;
    circle_a_name: string;
    circle_b_id: number;
    circle_b_name: string;
    created_at: string;
  }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT cl.id, cl.user_id, cl.circle_a_id, cl.circle_b_id, cl.created_at,
            COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name,
            ca.name AS circle_a_name, cb.name AS circle_b_name
     FROM circle_links cl
     JOIN users u ON u.id = cl.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     JOIN circles ca ON ca.id = cl.circle_a_id
     JOIN circles cb ON cb.id = cl.circle_b_id
     WHERE cl.status = 'pending'
     ORDER BY cl.created_at ASC`,
  ).all<{
    id: number;
    user_id: number;
    display_name: string;
    circle_a_id: number;
    circle_a_name: string;
    circle_b_id: number;
    circle_b_name: string;
    created_at: string;
  }>();

  if (actorIsAdmin) return results;

  const leadIds = new Set(
    (
      await env.DB.prepare(
        `SELECT circle_id FROM circle_members WHERE user_id = ? AND role = 'lead'`,
      )
        .bind(actorId)
        .all<{ circle_id: number }>()
    ).results.map((r) => r.circle_id),
  );

  return results.filter((r) => leadIds.has(r.circle_a_id) || leadIds.has(r.circle_b_id));
}

/** Circle pairs the viewer belongs to that are not yet an active official link. */
export async function listSelfLinkCandidates(userId: number): Promise<
  { circle_a_id: number; circle_a_name: string; circle_b_id: number; circle_b_name: string; pending: boolean }[]
> {
  const memberships = await listUserCircles(userId);
  if (memberships.length < 2) return [];

  const { results: links } = await env.DB.prepare(
    `SELECT circle_a_id, circle_b_id, status FROM circle_links WHERE user_id = ?`,
  )
    .bind(userId)
    .all<{ circle_a_id: number; circle_b_id: number; status: string }>();

  const byPair = new Map(links.map((l) => [`${l.circle_a_id}:${l.circle_b_id}`, l.status]));
  const out: {
    circle_a_id: number;
    circle_a_name: string;
    circle_b_id: number;
    circle_b_name: string;
    pending: boolean;
  }[] = [];

  for (let i = 0; i < memberships.length; i++) {
    for (let j = i + 1; j < memberships.length; j++) {
      const a = memberships[i];
      const b = memberships[j];
      const [idA, idB, nameA, nameB] =
        a.id < b.id ? [a.id, b.id, a.name, b.name] : [b.id, a.id, b.name, a.name];
      const status = byPair.get(`${idA}:${idB}`);
      if (status === "active") continue;
      out.push({
        circle_a_id: idA,
        circle_a_name: nameA,
        circle_b_id: idB,
        circle_b_name: nameB,
        pending: status === "pending",
      });
    }
  }
  return out;
}

export async function getCircleBySlug(slug: string, userId: number): Promise<CircleRow | null> {
  return (
    (await env.DB.prepare(
      `SELECT c.id, c.slug, c.name, c.color_token, c.status, c.description,
              COALESCE(c.welcome_note, '') AS welcome_note,
              COALESCE(c.resources_blurb, '') AS resources_blurb,
              COALESCE(c.how_to_join, '') AS how_to_join,
              COALESCE(c.setup_completed, 1) AS setup_completed,
              COALESCE(NULLIF(c.enabled_modules, ''), 'members|events|resources|decisions') AS enabled_modules,
              ${CIRCLE_MEMBER_COUNT_SQL} AS member_count,
              ${CIRCLE_MEMBERSHIP_SQL} AS membership,
              c.parent_circle_id,
              COALESCE(c.founded_on, substr(c.created_at, 1, 10)) AS created_on,
              CASE WHEN c.founded_on IS NULL THEN 0 ELSE 1 END AS created_set_by_admin,
              COALESCE(c.about_html, '') AS about_html,
              COALESCE(c.about_approved_circle, 0) AS about_approved_circle,
              COALESCE(c.about_approved_parent, 0) AS about_approved_parent,
              CASE WHEN jr.id IS NULL THEN 0 ELSE 1 END AS pending_request
       FROM circles c
       LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?
       LEFT JOIN circle_join_requests jr
         ON jr.circle_id = c.id AND jr.user_id = ? AND jr.status = 'pending'
       WHERE c.slug = ?`,
    )
      .bind(userId, userId, userId, slug)
      .first<CircleRow>()) ?? null
  );
}

/** Lower-case and collapse spaces so "Youth  Circle" and "youth circle" count as the same name. */
export function normalizeCircleName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** True if another circle already uses this name (ignoring case and extra spaces). */
export async function circleNameTaken(name: string, exceptCircleId?: number): Promise<boolean> {
  const wanted = normalizeCircleName(name);
  if (!wanted) return false;
  const { results } = await env.DB.prepare(`SELECT id, name FROM circles`).all<{ id: number; name: string }>();
  return results.some((c) => c.id !== exceptCircleId && normalizeCircleName(c.name) === wanted);
}

const DUPLICATE_CIRCLE_NAME = "A circle with that name already exists. Please choose a different name.";

export async function updateCircleDetails(
  circleId: number,
  input: {
    name: string;
    description: string;
    /** Leave out to keep the current welcome note (it's edited as an element on the Edit page). */
    welcomeNote?: string;
    resourcesBlurb: string;
    howToJoin?: string;
    enabledModules?: string[];
    setupCompleted?: boolean;
    status: "active" | "dormant";
    colorToken: string;
    /** About this circle (already cleaned). Leave out to keep it. */
    aboutHtml?: string;
    /** The two trust-based approval boxes. Leave out to keep them. */
    aboutApprovedCircle?: boolean;
    aboutApprovedParent?: boolean;
  },
): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Name is required." };
  if (await circleNameTaken(name, circleId)) return { ok: false, error: DUPLICATE_CIRCLE_NAME };
  if (!(CIRCLE_COLOR_TOKENS as readonly string[]).includes(input.colorToken)) {
    return { ok: false, error: "Invalid circle colour." };
  }
  const colorOwner = await env.DB.prepare(
    `SELECT id FROM circles WHERE color_token = ? AND id != ? LIMIT 1`,
  )
    .bind(input.colorToken, circleId)
    .first<{ id: number }>();
  if (colorOwner) {
    return { ok: false, error: "That colour is already used by another circle. Please choose a different colour." };
  }
  if (!["active", "dormant"].includes(input.status)) {
    return { ok: false, error: "Invalid status." };
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const modulesStr = input.enabledModules
    ? input.enabledModules
        .filter((m) => (CIRCLE_MODULES as readonly string[]).includes(m))
        .join("|") || "members"
    : null;

  const result = await env.DB.prepare(
    `UPDATE circles
     SET name = ?, description = ?, welcome_note = COALESCE(?, welcome_note), resources_blurb = ?,
         how_to_join = COALESCE(?, how_to_join),
         enabled_modules = COALESCE(?, enabled_modules),
         setup_completed = COALESCE(?, setup_completed),
         about_html = COALESCE(?, about_html),
         about_approved_circle = COALESCE(?, about_approved_circle),
         about_approved_parent = COALESCE(?, about_approved_parent),
         status = ?, color_token = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      name.slice(0, 120),
      input.description.trim().slice(0, 1000),
      input.welcomeNote !== undefined ? input.welcomeNote.trim().slice(0, 4000) : null,
      input.resourcesBlurb.trim().slice(0, 1000),
      input.howToJoin !== undefined ? input.howToJoin.trim().slice(0, 4000) : null,
      modulesStr,
      input.setupCompleted !== undefined ? (input.setupCompleted ? 1 : 0) : null,
      input.aboutHtml !== undefined ? input.aboutHtml : null,
      input.aboutApprovedCircle !== undefined ? (input.aboutApprovedCircle ? 1 : 0) : null,
      input.aboutApprovedParent !== undefined ? (input.aboutApprovedParent ? 1 : 0) : null,
      input.status,
      input.colorToken,
      now,
      circleId,
    )
    .run();

  if (!result.meta.changes) return { ok: false, error: "Circle not found." };
  return { ok: true, name };
}

export async function createCircleByAdmin(input: {
  name: string;
  description: string;
  colorToken: string;
  leadUserIds: number[];
  /** Parent circle (Roadmap 4.6). Leave out or null for Central Circle (the default, Q2.5). */
  parentId?: number | null;
  actorId?: number;
}): Promise<{ ok: true; id: number; slug: string; name: string } | { ok: false; error: string }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Circle name is required." };
  if (await circleNameTaken(name)) return { ok: false, error: DUPLICATE_CIRCLE_NAME };
  let parentId: number | null = null;
  if (input.parentId) {
    const parent = await env.DB.prepare(`SELECT id, slug FROM circles WHERE id = ?`)
      .bind(input.parentId)
      .first<{ id: number; slug: string }>();
    if (!parent) return { ok: false, error: "Parent circle not found." };
    // Central Circle is the default parent, stored as "no parent" (Q2.5).
    parentId = parent.slug === CENTRAL_CIRCLE_SLUG ? null : parent.id;
  }
  if (!(CIRCLE_COLOR_TOKENS as readonly string[]).includes(input.colorToken)) {
    return { ok: false, error: "Invalid circle colour." };
  }
  const colorOwner = await env.DB.prepare(
    `SELECT id FROM circles WHERE color_token = ? LIMIT 1`,
  )
    .bind(input.colorToken)
    .first<{ id: number }>();
  if (colorOwner) {
    return { ok: false, error: "That colour is already used by another circle. Please choose a different colour." };
  }
  const uniqueLeads = [...new Set(input.leadUserIds.filter((id) => Number.isFinite(id) && id > 0))];
  if (uniqueLeads.length === 0) {
    return { ok: false, error: "Assign at least one steward to set up and lead this circle." };
  }

  let baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (!baseSlug) baseSlug = "circle";
  let slug = baseSlug;
  let suffix = 2;
  while (await env.DB.prepare(`SELECT 1 FROM circles WHERE slug = ?`).bind(slug).first()) {
    slug = `${baseSlug}-${suffix++}`;
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const res = await env.DB.prepare(
    `INSERT INTO circles (slug, name, color_token, status, description, setup_completed, enabled_modules, parent_circle_id, updated_at)
     VALUES (?, ?, ?, 'active', ?, 0, 'members|events|resources|decisions', ?, ?)`,
  )
    .bind(slug, name.slice(0, 120), input.colorToken, input.description.trim().slice(0, 1000), parentId, now)
    .run();
  const circleId = Number(res.meta.last_row_id);

  // The first steward chosen becomes Leader (one Leader per circle, Q2.2); any others join as
  // Members and can be given roles from the circle's Edit page.
  let leaderAssigned = false;
  for (const uid of uniqueLeads) {
    const user = await getUserById(uid);
    if (!user || user.status !== "active") continue;
    await env.DB.prepare(
      `INSERT OR IGNORE INTO circle_members (circle_id, user_id, role) VALUES (?, ?, 'member')`,
    )
      .bind(circleId, uid)
      .run();
    if (!leaderAssigned) {
      await env.DB.prepare(
        `INSERT INTO circle_role_assignments (circle_id, user_id, role, assigned_by)
         VALUES (?, ?, 'leader', ?)`,
      )
        .bind(circleId, uid, input.actorId ?? null)
        .run();
      await syncCircleLeadFlag(circleId, uid);
      leaderAssigned = true;
    }
  }

  // Every new circle gets its forum section with the "General" and "Circle chat" threads.
  await ensureForumSection(circleId);

  return { ok: true, id: circleId, slug, name };
}

/**
 * What a circle still needs before its setup can be finished (Roadmap 4.5, Q4.2): a name, Aims,
 * Domain, a Leader and a parent circle. The name is always there and the parent defaults to
 * Central Circle, so in practice: Purpose/Aim & Domain written (approved or waiting, Q4.3) and a Leader.
 * Returns plain labels for what's missing; empty means ready.
 */
export async function circleSetupMissing(circleId: number): Promise<string[]> {
  const row = await env.DB.prepare(
    `SELECT TRIM(c.name) <> '' AS has_name,
            EXISTS (SELECT 1 FROM circle_aims_domain v
                    WHERE v.circle_id = c.id AND v.status IN ('approved', 'pending')) AS has_aims_domain,
            EXISTS (SELECT 1 FROM circle_role_assignments ra JOIN users u ON u.id = ra.user_id
                    WHERE ra.circle_id = c.id AND ra.role = 'leader' AND u.status = 'active') AS has_leader
     FROM circles c WHERE c.id = ?`,
  )
    .bind(circleId)
    .first<{ has_name: number; has_aims_domain: number; has_leader: number }>();
  if (!row) return ["the circle"];
  const missing: string[] = [];
  if (!row.has_name) missing.push("a name");
  // 2026-12-21: Purpose/Aim & Domain is retired from circle pages (About this circle replaced it),
  // so it's no longer needed to finish setup.
  if (!row.has_leader) missing.push("a Leader");
  return missing;
}

/** Mark a circle's setup finished, if nothing is missing. Permission is checked in the API route. */
export async function finishCircleSetup(
  circleId: number,
): Promise<{ ok: true } | { ok: false; missing: string[] }> {
  const missing = await circleSetupMissing(circleId);
  if (missing.length) return { ok: false, missing };
  await env.DB.prepare(`UPDATE circles SET setup_completed = 1, updated_at = ? WHERE id = ?`)
    .bind(nowIso(), circleId)
    .run();
  return { ok: true };
}

/**
 * Circles whose first Purpose/Aim & Domain are written but not approved yet (Q4.3): they show as
 * "Waiting for approval" until the parent circle (or an admin) approves.
 */
export async function listCirclesWaitingForApproval(): Promise<Set<number>> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT v.circle_id FROM circle_aims_domain v
       WHERE v.status = 'pending'
         AND NOT EXISTS (SELECT 1 FROM circle_aims_domain a WHERE a.circle_id = v.circle_id AND a.status = 'approved')`,
    ).all<{ circle_id: number }>();
    return new Set(results.map((r) => r.circle_id));
  } catch {
    return new Set();
  }
}

/** A circle's saved meeting notes templates (Roadmap 4.4, Q4.8–Q4.10), not removed. */
export async function listMeetingTemplates(circleId: number): Promise<TemplateRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT t.id, t.kind, t.name, t.body_html, t.updated_at,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS updated_by_name
       FROM meeting_notes_templates t
       LEFT JOIN users u ON u.id = t.updated_by
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE t.circle_id = ? AND t.removed_at IS NULL
       ORDER BY t.kind = 'custom', t.name COLLATE NOCASE, t.id`,
    )
      .bind(circleId)
      .all<TemplateRow>();
    return results;
  } catch {
    // Before migration 0032 runs.
    return [];
  }
}

/**
 * Save a circle's template for one meeting type (Internal, External, Loose). An empty html means
 * "use the standard text again". The html must already be cleaned (cleanRichText).
 */
export async function saveStandardMeetingTemplate(input: {
  circleId: number;
  kind: "internal" | "external" | "loose";
  html: string;
  actorId: number;
}): Promise<void> {
  const now = nowIso();
  const updated = await env.DB.prepare(
    `UPDATE meeting_notes_templates SET body_html = ?, updated_by = ?, updated_at = ?, removed_at = NULL
     WHERE circle_id = ? AND kind = ?`,
  )
    .bind(input.html, input.actorId, now, input.circleId, input.kind)
    .run();
  if (!updated.meta.changes) {
    await env.DB.prepare(
      `INSERT INTO meeting_notes_templates (circle_id, kind, body_html, created_by, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(input.circleId, input.kind, input.html, input.actorId, input.actorId, now)
      .run();
  }
}

/** True if the circle already has a template with this name (custom ones, and the three type names). */
async function meetingTemplateNameTaken(circleId: number, name: string, exceptId?: number): Promise<boolean> {
  const wanted = name.trim().replace(/\s+/g, " ").toLowerCase();
  if (["internal meeting", "external meeting", "loose meeting"].includes(wanted)) return true;
  const { results } = await env.DB.prepare(
    `SELECT id, name FROM meeting_notes_templates WHERE circle_id = ? AND kind = 'custom' AND removed_at IS NULL`,
  )
    .bind(circleId)
    .all<{ id: number; name: string }>();
  return results.some((r) => r.id !== exceptId && r.name.trim().replace(/\s+/g, " ").toLowerCase() === wanted);
}

/** Add a custom template with the circle's own name (Q4.10). The html must already be cleaned. */
export async function createCustomMeetingTemplate(input: {
  circleId: number;
  name: string;
  html: string;
  actorId: number;
}): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) return { ok: false, error: "Please give the template a name." };
  if (await meetingTemplateNameTaken(input.circleId, name)) {
    return { ok: false, error: "This circle already has a template with that name." };
  }
  const row = await env.DB.prepare(
    `INSERT INTO meeting_notes_templates (circle_id, kind, name, body_html, created_by, updated_by, updated_at)
     VALUES (?, 'custom', ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(input.circleId, name, input.html, input.actorId, input.actorId, nowIso())
    .first<{ id: number }>();
  return { ok: true, id: row!.id };
}

/** Change a custom template's name and text. It must belong to the circle. */
export async function updateCustomMeetingTemplate(input: {
  id: number;
  circleId: number;
  name: string;
  html: string;
  actorId: number;
}): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) return { ok: false, error: "Please give the template a name." };
  if (await meetingTemplateNameTaken(input.circleId, name, input.id)) {
    return { ok: false, error: "This circle already has a template with that name." };
  }
  const res = await env.DB.prepare(
    `UPDATE meeting_notes_templates SET name = ?, body_html = ?, updated_by = ?, updated_at = ?
     WHERE id = ? AND circle_id = ? AND kind = 'custom' AND removed_at IS NULL`,
  )
    .bind(name, input.html, input.actorId, nowIso(), input.id, input.circleId)
    .run();
  if (!res.meta.changes) return { ok: false, error: "That template no longer exists." };
  return { ok: true, name };
}

/** Remove a custom template (the three standard ones can't be removed). Returns its name. */
export async function removeCustomMeetingTemplate(id: number, circleId: number): Promise<string | null> {
  const row = await env.DB.prepare(
    `UPDATE meeting_notes_templates SET removed_at = ?
     WHERE id = ? AND circle_id = ? AND kind = 'custom' AND removed_at IS NULL RETURNING name`,
  )
    .bind(nowIso(), id, circleId)
    .first<{ name: string }>();
  return row?.name ?? null;
}

/** Add an active steward to a circle as a Member (keeps any roles they already hold there). */
export async function addCircleMemberDirect(
  circleId: number,
  targetUserId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getUserById(targetUserId);
  if (!user || user.status !== "active") {
    return { ok: false, error: "Active steward not found." };
  }
  await env.DB.prepare(
    `INSERT OR IGNORE INTO circle_members (circle_id, user_id, role) VALUES (?, ?, 'member')`,
  )
    .bind(circleId, targetUserId)
    .run();
  return { ok: true };
}

export async function listActiveStewardsSimple(): Promise<
  { id: number; display_name: string; email: string }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name, u.email
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND COALESCE(p.exclude_from_directory, 0) = 0
     ORDER BY display_name COLLATE NOCASE ASC`,
  ).all<{ id: number; display_name: string; email: string }>();
  return results;
}

export async function listPendingCircleSetupsForUser(userId: number): Promise<
  { id: number; slug: string; name: string; color_token: string }[]
> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT c.id, c.slug, c.name, c.color_token
       FROM circles c
       JOIN circle_members cm ON cm.circle_id = c.id
       WHERE cm.user_id = ? AND cm.role = 'lead' AND COALESCE(c.setup_completed, 1) = 0
       ORDER BY c.id DESC`,
    )
      .bind(userId)
      .all<{ id: number; slug: string; name: string; color_token: string }>();
    return results;
  } catch {
    return [];
  }
}

export async function sendCircleInvitation(input: {
  circleId: number;
  invitedUserId: number;
  invitedBy: number;
  message: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const circle = await env.DB.prepare(`SELECT id, status FROM circles WHERE id = ?`)
    .bind(input.circleId)
    .first<{ id: number; status: string }>();
  if (!circle) return { ok: false, error: "Circle not found." };
  if (circle.status !== "active") return { ok: false, error: "That circle is inactive." };

  const target = await getUserById(input.invitedUserId);
  if (!target || target.status !== "active") {
    return { ok: false, error: "Active steward not found." };
  }

  const alreadyMember = await env.DB.prepare(
    `SELECT 1 FROM circle_members WHERE circle_id = ? AND user_id = ?`,
  )
    .bind(input.circleId, input.invitedUserId)
    .first();
  if (alreadyMember) return { ok: false, error: "That steward is already in this circle." };

  const existingInvite = await env.DB.prepare(
    `SELECT id FROM circle_invitations WHERE circle_id = ? AND invited_user_id = ? AND status = 'pending'`,
  )
    .bind(input.circleId, input.invitedUserId)
    .first();
  if (existingInvite) return { ok: false, error: "An invitation is already pending for that steward." };

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `INSERT INTO circle_invitations (circle_id, invited_user_id, invited_by, role, message, status, created_at)
     VALUES (?, ?, ?, 'member', ?, 'pending', ?)`,
  )
    .bind(input.circleId, input.invitedUserId, input.invitedBy, input.message.trim().slice(0, 500), now)
    .run();
  return { ok: true };
}

export async function listPendingCircleInvitationsForUser(userId: number): Promise<
  {
    id: number;
    circle_id: number;
    circle_slug: string;
    circle_name: string;
    invited_by_name: string;
    message: string;
    created_at: string;
  }[]
> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT ci.id, ci.circle_id, c.slug AS circle_slug, c.name AS circle_name,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS invited_by_name,
              ci.message, ci.created_at
       FROM circle_invitations ci
       JOIN circles c ON c.id = ci.circle_id
       JOIN users u ON u.id = ci.invited_by
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ci.invited_user_id = ? AND ci.status = 'pending'
       ORDER BY ci.created_at DESC, ci.id DESC`,
    )
      .bind(userId)
      .all<{
        id: number;
        circle_id: number;
        circle_slug: string;
        circle_name: string;
        invited_by_name: string;
        message: string;
        created_at: string;
      }>();
    return results;
  } catch {
    return [];
  }
}

export async function respondCircleInvitation(input: {
  invitationId: number;
  userId: number;
  decision: "accepted" | "declined";
}): Promise<{ ok: true; circleSlug: string } | { ok: false; error: string }> {
  const invite = await env.DB.prepare(
    `SELECT ci.id, ci.circle_id, ci.invited_user_id, ci.role, ci.status, c.slug AS circle_slug
     FROM circle_invitations ci
     JOIN circles c ON c.id = ci.circle_id
     WHERE ci.id = ? AND ci.invited_user_id = ?`,
  )
    .bind(input.invitationId, input.userId)
    .first<{
      id: number;
      circle_id: number;
      invited_user_id: number;
      role: "member" | "lead";
      status: string;
      circle_slug: string;
    }>();
  if (!invite) return { ok: false, error: "Invitation not found." };
  if (invite.status !== "pending") return { ok: false, error: "Invitation already responded to." };

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  await env.DB.prepare(
    `UPDATE circle_invitations SET status = ?, responded_at = ? WHERE id = ?`,
  )
    .bind(input.decision, now, invite.id)
    .run();

  if (input.decision === "accepted") {
    await addCircleMemberDirect(invite.circle_id, input.userId);
  }
  return { ok: true, circleSlug: invite.circle_slug };
}

/** Keep the old circle_members.role flag in step: 'lead' while someone holds any named role there. */
async function syncCircleLeadFlag(circleId: number, userId: number): Promise<void> {
  await env.DB.prepare(
    `UPDATE circle_members
     SET role = CASE WHEN EXISTS (
       SELECT 1 FROM circle_role_assignments ra WHERE ra.circle_id = ? AND ra.user_id = ?
     ) THEN 'lead' ELSE 'member' END
     WHERE circle_id = ? AND user_id = ?`,
  )
    .bind(circleId, userId, circleId, userId)
    .run();
  const holdsAny = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_role_assignments WHERE user_id = ? LIMIT 1`,
  )
    .bind(userId)
    .first();
  if (holdsAny) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO user_roles (user_id, role_id)
       SELECT ?, id FROM roles WHERE name = 'circle_lead'`,
    )
      .bind(userId)
      .run();
  }
}

/** Named roles a person holds in one circle, in standard order. */
export async function getUserNamedRoles(circleId: number, userId: number): Promise<NamedRole[]> {
  const { results } = await env.DB.prepare(
    `SELECT role FROM circle_role_assignments WHERE circle_id = ? AND user_id = ?`,
  )
    .bind(circleId, userId)
    .all<{ role: NamedRole }>();
  return sortRoles(results).map((r) => r.role);
}

/** True if the person holds any named role in any circle (used for email access and similar). */
export async function userHoldsAnyNamedRole(userId: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_role_assignments WHERE user_id = ? LIMIT 1`,
  )
    .bind(userId)
    .first();
  return !!row;
}

async function circleNameById(circleId: number): Promise<string> {
  const row = await env.DB.prepare(`SELECT name FROM circles WHERE id = ?`)
    .bind(circleId)
    .first<{ name: string }>();
  return row?.name ?? "circle";
}

async function personName(userId: number): Promise<string> {
  const row = await env.DB.prepare(
    `SELECT COALESCE(NULLIF(p.display_name, ''), u.email) AS name
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`,
  )
    .bind(userId)
    .first<{ name: string }>();
  return row?.name ?? "Someone";
}

/**
 * Give a circle member a named role. A circle may have several Leaders; Delegate, Facilitator and
 * Secretary have one holder each (the database also refuses a second one, migrations 0027 and 0051).
 */
export async function assignCircleRole(input: {
  circleId: number;
  userId: number;
  role: NamedRole;
  termEndsOn: string | null;
  actorId: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const membership = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_members WHERE circle_id = ? AND user_id = ?`,
  )
    .bind(input.circleId, input.userId)
    .first();
  if (!membership) return { ok: false, error: "Add that person to the circle first." };

  const label = NAMED_ROLE_LABELS[input.role];
  const already = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_role_assignments WHERE circle_id = ? AND user_id = ? AND role = ?`,
  )
    .bind(input.circleId, input.userId, input.role)
    .first();
  if (already) {
    return { ok: false, error: `${await personName(input.userId)} is already ${label}.` };
  }

  if (!roleAllowsSeveral(input.role)) {
    const holder = await env.DB.prepare(
      `SELECT ra.user_id, COALESCE(NULLIF(p.display_name, ''), u.email) AS name
       FROM circle_role_assignments ra
       JOIN users u ON u.id = ra.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ra.circle_id = ? AND ra.role = ?
       LIMIT 1`,
    )
      .bind(input.circleId, input.role)
      .first<{ user_id: number; name: string }>();
    if (holder) {
      return {
        ok: false,
        error: `${holder.name} is already the ${label}. Take that role away from them first.`,
      };
    }
  }

  await env.DB.prepare(
    `INSERT INTO circle_role_assignments (circle_id, user_id, role, term_ends_on, assigned_by)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(input.circleId, input.userId, input.role, input.termEndsOn, input.actorId)
    .run();
  await syncCircleLeadFlag(input.circleId, input.userId);

  const [who, circleName] = await Promise.all([personName(input.userId), circleNameById(input.circleId)]);
  await logActivity({
    actorId: input.actorId,
    action: "circle.role_assigned",
    subjectType: "circle",
    subjectId: String(input.circleId),
    detail: `${who} is now ${label} of ${circleName}${input.termEndsOn ? ` (term ends ${input.termEndsOn})` : ""}.`,
  });
  return { ok: true };
}

/** Change (or clear) the term end date of a role someone holds. */
export async function setCircleRoleTerm(input: {
  circleId: number;
  userId: number;
  role: NamedRole;
  termEndsOn: string | null;
  actorId: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await env.DB.prepare(
    `UPDATE circle_role_assignments SET term_ends_on = ?
     WHERE circle_id = ? AND user_id = ? AND role = ?`,
  )
    .bind(input.termEndsOn, input.circleId, input.userId, input.role)
    .run();
  if (!res.meta.changes) return { ok: false, error: "That person doesn't hold that role." };

  const [who, circleName] = await Promise.all([personName(input.userId), circleNameById(input.circleId)]);
  await logActivity({
    actorId: input.actorId,
    action: "circle.role_term_changed",
    subjectType: "circle",
    subjectId: String(input.circleId),
    detail: `${who}'s term as ${NAMED_ROLE_LABELS[input.role]} of ${circleName} ${
      input.termEndsOn ? `now ends ${input.termEndsOn}` : "no longer has an end date"
    }.`,
  });
  return { ok: true };
}

/**
 * Take a named role away. A circle keeps at least one named role unless an admin does this
 * (so it's never left with nobody able to look after it).
 */
export async function removeCircleRole(input: {
  circleId: number;
  userId: number;
  role: NamedRole;
  actorId: number;
  actorIsAdmin: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const held = await env.DB.prepare(
    `SELECT id FROM circle_role_assignments WHERE circle_id = ? AND user_id = ? AND role = ?`,
  )
    .bind(input.circleId, input.userId, input.role)
    .first<{ id: number }>();
  if (!held) return { ok: false, error: "That person doesn't hold that role." };

  if (!input.actorIsAdmin) {
    const count = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM circle_role_assignments WHERE circle_id = ?`,
    )
      .bind(input.circleId)
      .first<{ n: number }>();
    if ((count?.n ?? 0) <= 1) {
      return { ok: false, error: "Give someone else a named role first, so the circle always has one." };
    }
  }

  await env.DB.prepare(`DELETE FROM circle_role_assignments WHERE id = ?`).bind(held.id).run();
  await syncCircleLeadFlag(input.circleId, input.userId);

  const [who, circleName] = await Promise.all([personName(input.userId), circleNameById(input.circleId)]);
  await logActivity({
    actorId: input.actorId,
    action: "circle.role_removed",
    subjectType: "circle",
    subjectId: String(input.circleId),
    detail: `${who} is no longer ${NAMED_ROLE_LABELS[input.role]} of ${circleName}.`,
  });
  return { ok: true };
}

export async function removeCircleMember(
  circleId: number,
  targetUserId: number,
  actor: { id: number; isAdmin: boolean },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const membership = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_members WHERE circle_id = ? AND user_id = ?`,
  )
    .bind(circleId, targetUserId)
    .first();
  if (!membership) return { ok: false, error: "That person is not in this circle." };

  if (!actor.isAdmin) {
    const others = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM circle_role_assignments WHERE circle_id = ? AND user_id <> ?`,
    )
      .bind(circleId, targetUserId)
      .first<{ n: number }>();
    const mine = await getUserNamedRoles(circleId, targetUserId);
    if (mine.length > 0 && (others?.n ?? 0) === 0) {
      return { ok: false, error: "Give someone else a named role before removing the last one." };
    }
  }

  const [who, circleName] = await Promise.all([personName(targetUserId), circleNameById(circleId)]);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM circle_role_assignments WHERE circle_id = ? AND user_id = ?`).bind(
      circleId,
      targetUserId,
    ),
    env.DB.prepare(`DELETE FROM circle_members WHERE circle_id = ? AND user_id = ?`).bind(circleId, targetUserId),
  ]);
  await logActivity({
    actorId: actor.id,
    action: "circle.member_removed",
    subjectType: "circle",
    subjectId: String(circleId),
    detail: `${who} was removed from ${circleName}.`,
  });
  return { ok: true };
}

export type CircleMemberWithRoles = {
  user_id: number;
  display_name: string;
  avatar_url: string;
  /** Kept for older pages: 'lead' if they hold any named role here. */
  role: "member" | "lead";
  roles: { role: NamedRole; term_ends_on: string | null }[];
  /** Central Circle only: the Leader/Delegate roles elsewhere that make them a member. */
  via: { circle_name: string; circle_slug: string; role: NamedRole }[];
  /** False for Central Circle members who are only there automatically (via another circle). */
  direct: boolean;
};

/**
 * Members of a circle with their named roles. For Central Circle this also includes every
 * active Leader and Delegate of other circles, marked "via <circle> · <role>" (Roadmap 2.5).
 */
export async function listCircleMembers(circleId: number): Promise<CircleMemberWithRoles[]> {
  const circle = await env.DB.prepare(`SELECT slug FROM circles WHERE id = ?`)
    .bind(circleId)
    .first<{ slug: string }>();
  const isCentral = circle?.slug === CENTRAL_CIRCLE_SLUG;

  const { results: direct } = await env.DB.prepare(
    `SELECT cm.user_id, COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name,
            COALESCE(p.avatar_url, '') AS avatar_url, cm.role
     FROM circle_members cm
     JOIN users u ON u.id = cm.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE cm.circle_id = ?`,
  )
    .bind(circleId)
    .all<{ user_id: number; display_name: string; avatar_url: string; role: "member" | "lead" }>();

  const { results: roleRows } = await env.DB.prepare(
    `SELECT user_id, role, term_ends_on FROM circle_role_assignments WHERE circle_id = ?`,
  )
    .bind(circleId)
    .all<{ user_id: number; role: NamedRole; term_ends_on: string | null }>();

  const byUser = new Map<number, CircleMemberWithRoles>();
  for (const m of direct) byUser.set(m.user_id, { ...m, roles: [], via: [], direct: true });
  for (const r of roleRows) {
    byUser.get(r.user_id)?.roles.push({ role: r.role, term_ends_on: r.term_ends_on });
  }

  if (isCentral) {
    const { results: viaRows } = await env.DB.prepare(
      `SELECT ra.user_id, ra.role, c.name AS circle_name, c.slug AS circle_slug,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name,
              COALESCE(p.avatar_url, '') AS avatar_url
       FROM circle_role_assignments ra
       JOIN circles c ON c.id = ra.circle_id
       JOIN users u ON u.id = ra.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ra.role IN ('leader', 'delegate') AND ra.circle_id <> ? AND u.status = 'active'
       ORDER BY c.name COLLATE NOCASE`,
    )
      .bind(circleId)
      .all<{
        user_id: number;
        role: NamedRole;
        circle_name: string;
        circle_slug: string;
        display_name: string;
        avatar_url: string;
      }>();
    for (const v of viaRows) {
      let m = byUser.get(v.user_id);
      if (!m) {
        m = {
          user_id: v.user_id,
          display_name: v.display_name,
          avatar_url: v.avatar_url,
          role: "member",
          roles: [],
          via: [],
          direct: false,
        };
        byUser.set(v.user_id, m);
      }
      m.via.push({ circle_name: v.circle_name, circle_slug: v.circle_slug, role: v.role });
    }
  }

  const members = [...byUser.values()];
  for (const m of members) m.roles = sortRoles(m.roles);
  const rank = (m: CircleMemberWithRoles) =>
    m.roles.length ? NAMED_ROLES.indexOf(m.roles[0].role) : NAMED_ROLES.length;
  members.sort(
    (a, b) => rank(a) - rank(b) || a.display_name.localeCompare(b.display_name, undefined, { sensitivity: "base" }),
  );
  return members;
}

/** What the profile pop-up shows about a steward (Roadmap 3.1). */
export type ProfileCard = {
  user_id: number;
  display_name: string;
  avatar_url: string;
  regions: string;
  interests: string;
  about: string;
  /** False when the steward turned off messages in their preferences. */
  can_message: boolean;
};

/**
 * Profile pop-up details for the given stewards (active only). Stewards whose profile is
 * set to private show only their name and photo.
 */
export async function listProfileCards(userIds: number[]): Promise<Map<number, ProfileCard>> {
  const ids = [...new Set(userIds.filter((id) => Number.isInteger(id) && id > 0))];
  const out = new Map<number, ProfileCard>();
  if (ids.length === 0) return out;
  const { results } = await env.DB.prepare(
    `SELECT u.id AS user_id,
            COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name,
            COALESCE(p.avatar_url, '') AS avatar_url,
            CASE WHEN COALESCE(p.visibility, 'stewards') = 'private' THEN '' ELSE COALESCE(p.regions, '') END AS regions,
            CASE WHEN COALESCE(p.visibility, 'stewards') = 'private' THEN '' ELSE COALESCE(p.interests, '') END AS interests,
            CASE WHEN COALESCE(p.visibility, 'stewards') = 'private' THEN ''
                 ELSE COALESCE(NULLIF(p.about, ''), p.bio, '') END AS about,
            COALESCE(pref.allow_messages, 0) AS can_message
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN preferences pref ON pref.user_id = u.id
     WHERE u.status = 'active' AND u.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(ids))
    .all<Omit<ProfileCard, "can_message"> & { can_message: number }>();
  for (const r of results) out.set(r.user_id, { ...r, can_message: !!r.can_message });
  return out;
}

export type CircleCardMember = {
  user_id: number;
  roles: NamedRole[];
  /** Central Circle only: "via <circle> · <role>" for automatic members. */
  via: { circle_name: string; role: NamedRole }[];
};

/**
 * Members of every circle for the Circles list cards (Roadmap 3.1), named roles first.
 * Central Circle also lists every Leader and Delegate of other circles (Roadmap 2.5).
 * Three queries in total, whatever the number of circles.
 */
export async function listCircleCardMembers(): Promise<Map<number, CircleCardMember[]>> {
  const [{ results: direct }, { results: roleRows }, central] = await Promise.all([
    env.DB.prepare(
      `SELECT cm.circle_id, cm.user_id,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name
       FROM circle_members cm
       JOIN users u ON u.id = cm.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.status = 'active'`,
    ).all<{ circle_id: number; user_id: number; display_name: string }>(),
    env.DB.prepare(
      `SELECT ra.circle_id, ra.user_id, ra.role, c.name AS circle_name,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name
       FROM circle_role_assignments ra
       JOIN circles c ON c.id = ra.circle_id
       JOIN users u ON u.id = ra.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.status = 'active'`,
    ).all<{ circle_id: number; user_id: number; role: NamedRole; circle_name: string; display_name: string }>(),
    env.DB.prepare(`SELECT id FROM circles WHERE slug = ?`).bind(CENTRAL_CIRCLE_SLUG).first<{ id: number }>(),
  ]);

  type Entry = CircleCardMember & { name: string };
  const byCircle = new Map<number, Map<number, Entry>>();
  const entry = (circleId: number, userId: number, name: string): Entry => {
    let members = byCircle.get(circleId);
    if (!members) byCircle.set(circleId, (members = new Map()));
    let e = members.get(userId);
    if (!e) members.set(userId, (e = { user_id: userId, roles: [], via: [], name }));
    return e;
  };
  for (const m of direct) entry(m.circle_id, m.user_id, m.display_name);
  for (const r of roleRows) {
    byCircle.get(r.circle_id)?.get(r.user_id)?.roles.push(r.role);
    if (central && r.circle_id !== central.id && (r.role === "leader" || r.role === "delegate")) {
      entry(central.id, r.user_id, r.display_name).via.push({ circle_name: r.circle_name, role: r.role });
    }
  }

  const out = new Map<number, CircleCardMember[]>();
  const rank = (e: Entry) => {
    const ranks = e.roles.map((r) => NAMED_ROLES.indexOf(r));
    return ranks.length ? Math.min(...ranks) : e.via.length ? NAMED_ROLES.length : NAMED_ROLES.length + 1;
  };
  for (const [circleId, members] of byCircle) {
    const list = [...members.values()];
    for (const e of list) e.roles = sortRoles(e.roles.map((role) => ({ role }))).map((r) => r.role);
    list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    out.set(circleId, list.map(({ name: _name, ...rest }) => rest));
  }
  return out;
}

export type EndedTermRow = {
  circle_id: number;
  circle_slug: string;
  circle_name: string;
  user_id: number;
  display_name: string;
  role: NamedRole;
  term_ends_on: string;
};

/**
 * Named roles whose term end date has passed (Q2.4: shown as a reminder; the role stays).
 * Admins see every circle; everyone else sees circles where they hold a named role.
 */
export async function listEndedRoleTerms(viewer: { id: number; isAdmin: boolean }): Promise<EndedTermRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT ra.circle_id, c.slug AS circle_slug, c.name AS circle_name, ra.user_id,
            COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name, ra.role, ra.term_ends_on
     FROM circle_role_assignments ra
     JOIN circles c ON c.id = ra.circle_id
     JOIN users u ON u.id = ra.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE ra.term_ends_on IS NOT NULL AND ra.term_ends_on < ?
       AND (? = 1 OR ra.circle_id IN (SELECT circle_id FROM circle_role_assignments WHERE user_id = ?))
     ORDER BY ra.term_ends_on ASC, c.name COLLATE NOCASE`,
  )
    .bind(todayIso(), viewer.isAdmin ? 1 : 0, viewer.id)
    .all<EndedTermRow>();
  return results;
}

export type CircleFamily = {
  parent: { id: number; slug: string; name: string } | null;
  /** True when no parent is set and the circle counts as under Central Circle by default. */
  parentIsDefault: boolean;
  children: { id: number; slug: string; name: string; color_token: string; status: string }[];
};

/** Parent and sub-circles. Circles without a parent count as under Central Circle (Q2.5). */
export async function getCircleFamily(circleId: number): Promise<CircleFamily> {
  const circle = await env.DB.prepare(`SELECT id, slug, parent_circle_id FROM circles WHERE id = ?`)
    .bind(circleId)
    .first<{ id: number; slug: string; parent_circle_id: number | null }>();
  if (!circle) return { parent: null, parentIsDefault: false, children: [] };
  const isCentral = circle.slug === CENTRAL_CIRCLE_SLUG;

  let parent: CircleFamily["parent"] = null;
  let parentIsDefault = false;
  if (circle.parent_circle_id) {
    parent =
      (await env.DB.prepare(`SELECT id, slug, name FROM circles WHERE id = ?`)
        .bind(circle.parent_circle_id)
        .first<{ id: number; slug: string; name: string }>()) ?? null;
  }
  if (!parent && !isCentral) {
    parent =
      (await env.DB.prepare(`SELECT id, slug, name FROM circles WHERE slug = ?`)
        .bind(CENTRAL_CIRCLE_SLUG)
        .first<{ id: number; slug: string; name: string }>()) ?? null;
    parentIsDefault = !!parent;
  }

  const { results: children } = await env.DB.prepare(
    `SELECT id, slug, name, color_token, status FROM circles
     WHERE id <> ? AND (parent_circle_id = ? OR (? = 1 AND parent_circle_id IS NULL))
     ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, name COLLATE NOCASE`,
  )
    .bind(circleId, circleId, isCentral ? 1 : 0)
    .all<CircleFamily["children"][number]>();
  return { parent, parentIsDefault, children };
}

// ---------------------------------------------------------------------------
// Purpose/Aim & Domain (Roadmap 3.4; decisions Q3.1, Q3.2, Q3.5, Q3.6, Q3.7)
// ---------------------------------------------------------------------------

export type AimsDomainVersion = {
  id: number;
  circle_id: number;
  aims_html: string;
  domain_html: string;
  status: "pending" | "approved" | "declined" | "superseded";
  proposed_by: number | null;
  proposed_by_name: string;
  proposed_at: string;
  reviewed_by: number | null;
  reviewed_by_name: string;
  reviewed_at: string | null;
  review_note: string;
};

export type AimsDomainState = {
  /** The version shown to everyone (newest approved), or null if none yet. */
  approved: AimsDomainVersion | null;
  /** A proposed change waiting for approval. */
  pending: AimsDomainVersion | null;
  /** The newest declined proposal, when it is newer than the approved version. */
  declined: AimsDomainVersion | null;
};

const AIMS_DOMAIN_SELECT = `
  SELECT v.id, v.circle_id, v.aims_html, v.domain_html, v.status, v.proposed_by,
         COALESCE(NULLIF(pp.display_name, ''), pu.email, '') AS proposed_by_name,
         v.proposed_at, v.reviewed_by,
         COALESCE(NULLIF(rp.display_name, ''), ru.email, '') AS reviewed_by_name,
         v.reviewed_at, v.review_note
  FROM circle_aims_domain v
  LEFT JOIN users pu ON pu.id = v.proposed_by
  LEFT JOIN profiles pp ON pp.user_id = v.proposed_by
  LEFT JOIN users ru ON ru.id = v.reviewed_by
  LEFT JOIN profiles rp ON rp.user_id = v.reviewed_by`;

export async function getAimsDomain(circleId: number): Promise<AimsDomainState> {
  try {
    const latest = async (status: string) =>
      (await env.DB.prepare(
        `${AIMS_DOMAIN_SELECT}
         WHERE v.circle_id = ? AND v.status = ?
         ORDER BY COALESCE(v.reviewed_at, v.proposed_at) DESC, v.id DESC LIMIT 1`,
      )
        .bind(circleId, status)
        .first<AimsDomainVersion>()) ?? null;
    const [approved, pending, declined] = await Promise.all([
      latest("approved"),
      latest("pending"),
      latest("declined"),
    ]);
    return {
      approved,
      pending,
      declined: declined && (!approved || declined.id > approved.id) && !pending ? declined : null,
    };
  } catch {
    // Before migration 0028 runs.
    return { approved: null, pending: null, declined: null };
  }
}

/**
 * The circle whose named roles approve this circle's Purpose/Aim & Domain (Q3.1, Q3.2):
 * its parent; Central Circle for circles without one; Central Circle itself for Central Circle.
 */
async function aimsDomainApproverCircleId(circleId: number): Promise<number | null> {
  const row = await env.DB.prepare(
    `SELECT c.slug, c.parent_circle_id, (SELECT id FROM circles WHERE slug = ?) AS central_id
     FROM circles c WHERE c.id = ?`,
  )
    .bind(CENTRAL_CIRCLE_SLUG, circleId)
    .first<{ slug: string; parent_circle_id: number | null; central_id: number | null }>();
  if (!row) return null;
  if (row.slug === CENTRAL_CIRCLE_SLUG) return circleId;
  return row.parent_circle_id ?? row.central_id;
}

/** True if this person may approve the circle's Purpose/Aim & Domain: an admin, or a named role of the approving circle. */
export async function canApproveAimsDomain(
  circleId: number,
  viewer: { id: number; isAdmin: boolean },
): Promise<boolean> {
  if (viewer.isAdmin) return true;
  const approverCircle = await aimsDomainApproverCircleId(circleId);
  if (!approverCircle) return false;
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_role_assignments WHERE circle_id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(approverCircle, viewer.id)
    .first();
  return !!row;
}

/** Name of the circle that approves, for the "waiting for … to approve" note. */
export async function aimsDomainApproverCircle(
  circleId: number,
): Promise<{ id: number; slug: string; name: string } | null> {
  const id = await aimsDomainApproverCircleId(circleId);
  if (!id) return null;
  return (
    (await env.DB.prepare(`SELECT id, slug, name FROM circles WHERE id = ?`)
      .bind(id)
      .first<{ id: number; slug: string; name: string }>()) ?? null
  );
}

/**
 * Save a proposed change. If the person could approve it themselves (Q3.6) it goes live straight
 * away; otherwise it waits, replacing any older waiting proposal. Permission to propose (circle
 * member or admin) is checked in the API route. Text must already be cleaned.
 */
export async function proposeAimsDomain(input: {
  circleId: number;
  aimsHtml: string;
  domainHtml: string;
  actor: { id: number; isAdmin: boolean };
}): Promise<{ id: number; status: "approved" | "pending" }> {
  const autoApprove = await canApproveAimsDomain(input.circleId, input.actor);
  const now = nowIso();
  const status = autoApprove ? "approved" : "pending";
  await env.DB.prepare(
    `UPDATE circle_aims_domain SET status = 'superseded' WHERE circle_id = ? AND status = 'pending'`,
  )
    .bind(input.circleId)
    .run();
  const row = await env.DB.prepare(
    `INSERT INTO circle_aims_domain
       (circle_id, aims_html, domain_html, status, proposed_by, proposed_at, reviewed_by, reviewed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(
      input.circleId,
      input.aimsHtml,
      input.domainHtml,
      status,
      input.actor.id,
      now,
      autoApprove ? input.actor.id : null,
      autoApprove ? now : null,
    )
    .first<{ id: number }>();
  const name = await circleNameById(input.circleId);
  await logActivity({
    actorId: input.actor.id,
    action: autoApprove ? "circle.aims_domain_updated" : "circle.aims_domain_proposed",
    subjectType: "circle",
    subjectId: String(input.circleId),
    detail: autoApprove
      ? `Updated the Purpose/Aim & Domain of ${name}.`
      : `Proposed a change to the Purpose/Aim & Domain of ${name} (waiting for approval).`,
  });
  return { id: row?.id ?? 0, status };
}

/** Approve or decline a waiting change. Permission is checked in the API route. */
export async function reviewAimsDomain(input: {
  versionId: number;
  decision: "approved" | "declined";
  note: string;
  actorId: number;
}): Promise<{ ok: true; circleId: number } | { ok: false; error: string }> {
  const version = await env.DB.prepare(
    `SELECT id, circle_id, status FROM circle_aims_domain WHERE id = ?`,
  )
    .bind(input.versionId)
    .first<{ id: number; circle_id: number; status: string }>();
  if (!version) return { ok: false, error: "That proposed change no longer exists." };
  if (version.status !== "pending") {
    return { ok: false, error: "That change has already been dealt with, or a newer one replaced it." };
  }
  await env.DB.prepare(
    `UPDATE circle_aims_domain SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?
     WHERE id = ? AND status = 'pending'`,
  )
    .bind(input.decision, input.actorId, nowIso(), input.note.slice(0, 1000), input.versionId)
    .run();
  const name = await circleNameById(version.circle_id);
  await logActivity({
    actorId: input.actorId,
    action: input.decision === "approved" ? "circle.aims_domain_approved" : "circle.aims_domain_declined",
    subjectType: "circle",
    subjectId: String(version.circle_id),
    detail:
      input.decision === "approved"
        ? `Approved the proposed Purpose/Aim & Domain of ${name}.`
        : `Declined the proposed Purpose/Aim & Domain of ${name}${input.note ? `: ${input.note}` : "."}`,
  });
  return { ok: true, circleId: version.circle_id };
}

/** The circle id a version belongs to (for permission checks). */
export async function aimsDomainVersionCircle(versionId: number): Promise<number | null> {
  const row = await env.DB.prepare(`SELECT circle_id FROM circle_aims_domain WHERE id = ?`)
    .bind(versionId)
    .first<{ circle_id: number }>();
  return row?.circle_id ?? null;
}

export type PendingAimsDomainRow = {
  id: number;
  circle_id: number;
  circle_slug: string;
  circle_name: string;
  proposed_by_name: string;
  proposed_at: string;
};

/**
 * Waiting Purpose/Aim & Domain changes this person can approve (Q3.7: Dashboard and Admin overview).
 * Admins see all of them.
 */
export async function listPendingAimsDomainFor(viewer: {
  id: number;
  isAdmin: boolean;
}): Promise<PendingAimsDomainRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT v.id, c.id AS circle_id, c.slug AS circle_slug, c.name AS circle_name,
              COALESCE(NULLIF(p.display_name, ''), u.email, '') AS proposed_by_name, v.proposed_at
       FROM circle_aims_domain v
       JOIN circles c ON c.id = v.circle_id
       LEFT JOIN users u ON u.id = v.proposed_by
       LEFT JOIN profiles p ON p.user_id = v.proposed_by
       WHERE v.status = 'pending'
         AND (? = 1 OR EXISTS (
           SELECT 1 FROM circle_role_assignments ra
           WHERE ra.user_id = ?
             AND ra.circle_id = CASE
               WHEN c.slug = ? THEN c.id
               ELSE COALESCE(c.parent_circle_id, (SELECT id FROM circles WHERE slug = ?))
             END
         ))
       ORDER BY v.proposed_at ASC`,
    )
      .bind(viewer.isAdmin ? 1 : 0, viewer.id, CENTRAL_CIRCLE_SLUG, CENTRAL_CIRCLE_SLUG)
      .all<PendingAimsDomainRow>();
    return results;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Optional circle elements (Roadmap Phase 4; Q4.1, Q4.5, Q4.6). The list of elements is in
// src/lib/circle-elements.ts; callers check the key and permissions (named roles or admins).

export type CircleElementRow = {
  element_key: string;
  body_html: string;
  value_date: string | null;
  updated_at: string;
  updated_by_name: string | null;
  position: number | null;
  beside_previous: number;
  /** Name of a Text / Photo widget (migration 0056). */
  title: string;
};

/**
 * The widgets a circle has added (not removed), plus saved positions of its default widgets,
 * keyed by element key (src/lib/circle-elements.ts).
 */
export async function listCircleElements(circleId: number): Promise<Map<string, CircleElementRow>> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT e.element_key, e.body_html, e.value_date, e.updated_at, e.position, e.beside_previous,
              COALESCE(e.title, '') AS title,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS updated_by_name
       FROM circle_elements e
       LEFT JOIN users u ON u.id = e.updated_by
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE e.circle_id = ? AND e.removed_at IS NULL`,
    )
      .bind(circleId)
      .all<CircleElementRow>();
    return new Map(results.map((r) => [r.element_key, r]));
  } catch {
    // Before migration 0029: no optional elements yet.
    return new Map();
  }
}

/** Keys of widgets the circle has removed (so default widgets stay hidden). */
export async function listRemovedCircleElementKeys(circleId: number): Promise<Set<string>> {
  const { results } = await env.DB.prepare(
    `SELECT element_key FROM circle_elements WHERE circle_id = ? AND removed_at IS NOT NULL`,
  )
    .bind(circleId)
    .all<{ element_key: string }>();
  return new Set(results.map((r) => r.element_key));
}

/**
 * Add an optional element (or bring back one that was removed, with its old text). If the circle
 * has chosen an order, it goes at the end of the page; it can then be moved.
 */
export async function addCircleElement(circleId: number, key: string, actorId: number, title = ""): Promise<void> {
  const now = nowIso();
  const last = await env.DB.prepare(
    `SELECT MAX(position) AS pos FROM circle_elements WHERE circle_id = ? AND removed_at IS NULL`,
  )
    .bind(circleId)
    .first<{ pos: number | null }>();
  const position = last?.pos != null ? last.pos + 1 : null;
  await env.DB.prepare(
    `INSERT INTO circle_elements (circle_id, element_key, added_at, updated_by, updated_at, position, title)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (circle_id, element_key) DO UPDATE SET
       removed_at = NULL, added_at = excluded.added_at, position = excluded.position, beside_previous = 0`,
  )
    .bind(circleId, key, now, actorId, now, position, title)
    .run();
}

/**
 * Save the order of a circle page's sections (Q4.7). `items` is every section in page order;
 * callers check the keys. Standard clusters get a row the first time.
 */
export async function saveCircleLayout(
  circleId: number,
  items: { key: string; beside: boolean }[],
  actorId: number,
): Promise<void> {
  const now = nowIso();
  await env.DB.batch(
    items.map((item, index) =>
      env.DB.prepare(
        `INSERT INTO circle_elements (circle_id, element_key, position, beside_previous, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (circle_id, element_key) DO UPDATE SET
           position = excluded.position, beside_previous = excluded.beside_previous`,
      ).bind(circleId, item.key, index + 1, item.beside ? 1 : 0, actorId, now),
    ),
  );
}

/**
 * Remove a widget from the circle page. Its text is kept in case it's added again. Default widgets
 * that never had a row get one marked removed, so they stay hidden.
 */
export async function removeCircleElement(circleId: number, key: string): Promise<boolean> {
  const now = nowIso();
  const res = await env.DB.prepare(
    `INSERT INTO circle_elements (circle_id, element_key, updated_at, removed_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (circle_id, element_key) DO UPDATE SET removed_at = excluded.removed_at
     WHERE circle_elements.removed_at IS NULL`,
  )
    .bind(circleId, key, now, now)
    .run();
  return !!res.meta.changes;
}

/**
 * Save an optional element's content (adds it if it wasn't added yet). `bodyHtml` must already be
 * cleaned. The Welcome statement's text is saved in circles.welcome_note.
 */
export async function saveCircleElement(input: {
  circleId: number;
  key: string;
  bodyHtml?: string;
  valueDate?: string | null;
  welcomeText?: string;
  /** Name of a Text / Photo widget. Leave out to keep it. */
  title?: string;
  actorId: number;
}): Promise<void> {
  const now = nowIso();
  const statements = [
    env.DB.prepare(
      `INSERT INTO circle_elements (circle_id, element_key, body_html, value_date, updated_by, updated_at, title)
       VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, ''))
       ON CONFLICT (circle_id, element_key) DO UPDATE SET
         body_html = excluded.body_html, value_date = excluded.value_date,
         title = COALESCE(?, circle_elements.title),
         updated_by = excluded.updated_by, updated_at = excluded.updated_at, removed_at = NULL`,
    ).bind(
      input.circleId,
      input.key,
      input.bodyHtml ?? "",
      input.valueDate ?? null,
      input.actorId,
      now,
      input.title ?? null,
      input.title ?? null,
    ),
  ];
  if (input.welcomeText !== undefined) {
    statements.push(
      env.DB.prepare(`UPDATE circles SET welcome_note = ?, updated_at = ? WHERE id = ?`).bind(
        input.welcomeText.trim().slice(0, 4000),
        now,
        input.circleId,
      ),
    );
  }
  await env.DB.batch(statements);
}

/** Set (or clear) a circle's parent. Admins only (checked in the API route). Refuses loops. */
/**
 * Set a circle's "Created" date by hand (admins only; checked in the API route), for circles that
 * existed before this site went live. null goes back to the date it was added to the site.
 */
export async function setCircleCreatedDate(input: {
  circleId: number;
  circleName: string;
  date: string | null;
  actorId: number;
}): Promise<void> {
  await env.DB.prepare(`UPDATE circles SET founded_on = ?, updated_at = ? WHERE id = ?`)
    .bind(input.date, nowIso(), input.circleId)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: "circle.created_date_set",
    subjectType: "circle",
    subjectId: String(input.circleId),
    detail: input.date
      ? `Set the Created date of ${input.circleName} to ${input.date}.`
      : `Reset the Created date of ${input.circleName} to when it was added to the site.`,
  });
}

export async function setCircleParent(input: {
  circleId: number;
  parentId: number | null;
  actorId: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const circle = await env.DB.prepare(`SELECT id, slug, name FROM circles WHERE id = ?`)
    .bind(input.circleId)
    .first<{ id: number; slug: string; name: string }>();
  if (!circle) return { ok: false, error: "Circle not found." };

  let parentName = "Central Circle (default)";
  if (input.parentId !== null) {
    if (circle.slug === CENTRAL_CIRCLE_SLUG) return { ok: false, error: "Central Circle has no parent." };
    if (input.parentId === circle.id) return { ok: false, error: "A circle can't be its own parent." };
    const parent = await env.DB.prepare(`SELECT id, name, parent_circle_id FROM circles WHERE id = ?`)
      .bind(input.parentId)
      .first<{ id: number; name: string; parent_circle_id: number | null }>();
    if (!parent) return { ok: false, error: "Parent circle not found." };
    // Walk up from the new parent; if we reach this circle, it would make a loop.
    let cursor: number | null = parent.parent_circle_id;
    for (let i = 0; cursor !== null && i < 50; i++) {
      if (cursor === circle.id) {
        return { ok: false, error: `${parent.name} is already inside ${circle.name}, so it can't be its parent.` };
      }
      const up: { parent_circle_id: number | null } | null = await env.DB.prepare(
        `SELECT parent_circle_id FROM circles WHERE id = ?`,
      )
        .bind(cursor)
        .first<{ parent_circle_id: number | null }>();
      cursor = up?.parent_circle_id ?? null;
    }
    parentName = parent.name;
  }

  await env.DB.prepare(`UPDATE circles SET parent_circle_id = ? WHERE id = ?`)
    .bind(input.parentId, circle.id)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: "circle.parent_changed",
    subjectType: "circle",
    subjectId: String(circle.id),
    detail: `${circle.name} is now part of ${parentName}.`,
  });
  return { ok: true };
}

/** Mark a circle active or dormant (admin Circles area). */
export async function setCircleStatus(input: {
  circleId: number;
  status: "active" | "dormant";
  actorId: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const circle = await env.DB.prepare(`SELECT id, name, status FROM circles WHERE id = ?`)
    .bind(input.circleId)
    .first<{ id: number; name: string; status: string }>();
  if (!circle) return { ok: false, error: "Circle not found." };
  if (circle.status === input.status) return { ok: true };
  await env.DB.prepare(`UPDATE circles SET status = ?, updated_at = ? WHERE id = ?`)
    .bind(input.status, new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), circle.id)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: "circle.status_changed",
    subjectType: "circle",
    subjectId: String(circle.id),
    detail: `${circle.name} is now ${input.status === "active" ? "active" : "inactive"}.`,
  });
  return { ok: true };
}

/** All circles, for parent pickers. */
export async function listAllCirclesSimple(): Promise<
  { id: number; slug: string; name: string; status: string; parent_circle_id: number | null }[]
> {
  const { results } = await env.DB.prepare(
    `SELECT id, slug, name, status, parent_circle_id FROM circles
     ORDER BY CASE slug WHEN 'central' THEN 0 ELSE 1 END, name COLLATE NOCASE`,
  ).all<{ id: number; slug: string; name: string; status: string; parent_circle_id: number | null }>();
  return results;
}

export type CircleDecisionRow = {
  id: number;
  title: string;
  detail: string;
  decided_at: string;
  /** Who logged it (Roadmap 9.4: photo + profile pop-up). */
  created_by: number | null;
  created_by_name: string;
  /** Phase 8a (8.2); null/defaults before migration 0042. */
  revisit: string;
  revisit_on: string | null;
  revisit_queued_at: string | null;
  meeting_note_id: number | null;
  meeting_note_title: string | null;
  meeting_note_date: string | null;
  agenda_item_id: number | null;
  /** The Agenda item made when the revisit date arrived (8.4), if any. */
  revisit_agenda_id: number | null;
};

const DECISION_SELECT = `
  SELECT cd.id, cd.title, cd.detail, cd.decided_at, cd.created_by,
         COALESCE(NULLIF(p.display_name, ''), u.email) AS created_by_name,
         cd.revisit, cd.revisit_on, cd.revisit_queued_at, cd.meeting_note_id,
         mn.title AS meeting_note_title, mn.meeting_date AS meeting_note_date, cd.agenda_item_id,
         (SELECT MAX(ai.id) FROM agenda_items ai WHERE ai.revisit_of_decision_id = cd.id) AS revisit_agenda_id
  FROM circle_decisions cd
  JOIN users u ON u.id = cd.created_by
  LEFT JOIN profiles p ON p.user_id = u.id
  LEFT JOIN meeting_notes mn ON mn.id = cd.meeting_note_id`;

export async function listCircleDecisions(circleId: number): Promise<CircleDecisionRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${DECISION_SELECT} WHERE cd.circle_id = ? ORDER BY cd.decided_at DESC, cd.id DESC`,
    )
      .bind(circleId)
      .all<CircleDecisionRow>();
    return results;
  } catch {
    // Before migration 0042: the plain log.
    const { results } = await env.DB.prepare(
      `SELECT cd.id, cd.title, cd.detail, cd.decided_at, cd.created_by,
              COALESCE(NULLIF(p.display_name, ''), u.email) AS created_by_name,
              'na' AS revisit, NULL AS revisit_on, NULL AS revisit_queued_at, NULL AS meeting_note_id,
              NULL AS meeting_note_title, NULL AS meeting_note_date, NULL AS agenda_item_id, NULL AS revisit_agenda_id
       FROM circle_decisions cd
       JOIN users u ON u.id = cd.created_by
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE cd.circle_id = ?
       ORDER BY cd.decided_at DESC, cd.id DESC`,
    )
      .bind(circleId)
      .all<CircleDecisionRow>();
    return results;
  }
}

/** Decisions made in one meeting (shown on its notes, 8.3). */
export async function listDecisionsForMeetingNote(noteId: number): Promise<CircleDecisionRow[]> {
  try {
    const { results } = await env.DB.prepare(`${DECISION_SELECT} WHERE cd.meeting_note_id = ? ORDER BY cd.id`)
      .bind(noteId)
      .all<CircleDecisionRow>();
    return results;
  } catch {
    return [];
  }
}

/**
 * Add a Decision log entry (8.2, 8.3). With agendaItemId, that Agenda item (which must be in the
 * same circle and still open or suggested) is marked decided and the two point to each other.
 * Permission is checked in the API route. revisitOn is worked out by the caller (lib/agenda.ts).
 */
export async function addCircleDecision(input: {
  circleId: number;
  title: string;
  detail: string;
  decidedAt: string;
  createdBy: number;
  revisit?: string;
  revisitOn?: string | null;
  meetingNoteId?: number | null;
  agendaItemId?: number | null;
}): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO circle_decisions
       (circle_id, title, detail, decided_at, created_by, revisit, revisit_on, meeting_note_id, agenda_item_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  )
    .bind(
      input.circleId,
      input.title,
      input.detail,
      input.decidedAt,
      input.createdBy,
      input.revisit ?? "na",
      input.revisitOn ?? null,
      input.meetingNoteId ?? null,
      input.agendaItemId ?? null,
    )
    .first<{ id: number }>();
  if (!row) throw new Error("Could not add decision");
  if (input.agendaItemId) {
    await env.DB.prepare(
      `UPDATE agenda_items SET status = 'decided', decision_id = ?1, updated_at = ?2,
              reviewed_by = COALESCE(reviewed_by, ?3), reviewed_at = COALESCE(reviewed_at, ?2)
       WHERE id = ?4 AND circle_id = ?5`,
    )
      .bind(row.id, nowIso(), input.createdBy, input.agendaItemId, input.circleId)
      .run();
  }
  await logActivity({
    actorId: input.createdBy,
    action: "decision.add",
    subjectType: "circle_decision",
    subjectId: String(row.id),
    detail: input.title,
  });
  return row.id;
}

export async function userIsCircleMember(circleId: number, userId: number): Promise<boolean> {
  return (await getCircleRole(circleId, userId)) !== null;
}

export type EventRow = {
  id: number;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string | null;
  /** The IANA zone the times were typed in (time zones, 2026-12-21); times are stored UTC. */
  time_zone?: string | null;
  location: string;
  visibility: string;
  event_type: string;
  sub_label: string;
  status: string;
  circle_id: number | null;
  created_by: number;
  series_id: number | null;
  repeat_rule: string;
  repeat_until: string | null;
  pod_id: number | null;
  pod_name: string | null;
  circle_name: string | null;
  circle_color_token: string | null;
  /** Paused (Q5.11): on hold; no RSVPs, reminders or calendar feed. */
  paused_at: string | null;
  /** Cancelled (Q5.11): shown as "Cancelled" for a week, then deleted. */
  cancelled_at: string | null;
  /** 1 if the viewer may edit, pause or cancel it (Q5.9). */
  can_manage: number;
  /** The meeting notes made from this event (Phase 7), if any. */
  notes_id: number | null;
  rsvp: string | null;
  going_count: number;
  interested_count: number;
  maybe_count: number;
  going_names: string[];
  /** Roadmap 9.4: the same people with ids, for photos beside their names. */
  going_people: { id: number; name: string }[];
};

export async function listEventsForUser(userId: number, isAdmin = false): Promise<EventRow[]> {
  await purgeCancelledEvents();
  // Meetings that just started get their notes now, so the list can link to them (Phase 7).
  await ensureDueMeetingNotes();
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.title, e.description, e.starts_at, e.ends_at, e.time_zone, e.location, e.visibility,
            e.event_type, e.sub_label, e.status, e.circle_id, e.created_by,
            e.series_id, e.repeat_rule, e.repeat_until, e.pod_id, pd.name AS pod_name,
            c.name AS circle_name, c.color_token AS circle_color_token, r.status AS rsvp,
            e.paused_at, e.cancelled_at,
            (SELECT mn.id FROM meeting_notes mn WHERE mn.event_id = e.id) AS notes_id,
            (?3 = 1 OR e.created_by = ?1
              OR e.circle_id IN (SELECT circle_id FROM circle_role_assignments WHERE user_id = ?1)
              OR e.pod_id IN (SELECT id FROM pods WHERE created_by = ?1)) AS can_manage,
            (SELECT COUNT(*) FROM event_rsvps g WHERE g.event_id = e.id AND g.status = 'going') AS going_count,
            (SELECT COUNT(*) FROM event_rsvps i WHERE i.event_id = e.id AND i.status = 'interested') AS interested_count,
            (SELECT COUNT(*) FROM event_rsvps m WHERE m.event_id = e.id AND m.status = 'maybe') AS maybe_count
     FROM events e
     LEFT JOIN circles c ON c.id = e.circle_id
     LEFT JOIN pods pd ON pd.id = e.pod_id
     LEFT JOIN event_rsvps r ON r.event_id = e.id AND r.user_id = ?1
     WHERE e.status = 'approved'
       AND (e.visibility IN ('public', 'stewards')
        OR (e.visibility = 'circle' AND e.circle_id IN (
              SELECT circle_id FROM circle_members WHERE user_id = ?2
            )))
     ORDER BY e.starts_at ASC`,
  )
    .bind(userId, userId, isAdmin ? 1 : 0)
    .all<Omit<EventRow, "going_names"> & { going_count: number; interested_count: number; maybe_count: number }>();

  const events: EventRow[] = [];
  for (const row of results) {
    const { results: names } = await env.DB.prepare(
      `SELECT u.id, COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name
       FROM event_rsvps r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE r.event_id = ? AND r.status = 'going'
       ORDER BY display_name COLLATE NOCASE
       LIMIT 12`,
    )
      .bind(row.id)
      .all<{ id: number; display_name: string }>();
    events.push({
      ...row,
      going_names: names.map((n) => n.display_name),
      going_people: names.map((n) => ({ id: n.id, name: n.display_name })),
    });
  }
  return events;
}

/**
 * Who may approve an event (Q5.2): site admins, or a named role (Leader, Delegate, Facilitator,
 * Secretary) of the event's circle. A pod meeting can also be approved by the pod's starter
 * (Q5.7). Events with neither are approved by admins only.
 */
export async function canApproveEvent(
  circleId: number | null,
  viewer: { id: number; isAdmin: boolean },
  podId: number | null = null,
): Promise<boolean> {
  if (viewer.isAdmin) return true;
  if (podId) {
    const pod = await env.DB.prepare(`SELECT 1 AS ok FROM pods WHERE id = ? AND created_by = ?`)
      .bind(podId, viewer.id)
      .first();
    if (pod) return true;
  }
  if (!circleId) return false;
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM circle_role_assignments WHERE circle_id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(circleId, viewer.id)
    .first();
  return !!row;
}

/**
 * Add an event (5.3). Anyone who could approve it themselves gets it approved straight away;
 * everyone else's waits for approval. Permission to attach a circle is checked in the API route.
 */
export async function createEvent(input: {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  /** The IANA zone the times were typed in (default UTC). */
  timeZone?: string;
  location: string;
  visibility: "public" | "stewards" | "circle";
  eventType: "internal" | "external" | "loose";
  subLabel: string;
  circleId: number | null;
  /** The pod this loose meeting belongs to (5.4). */
  podId?: number | null;
  actor: { id: number; isAdmin: boolean };
  /** Repeating events (5.5): later meetings of the series, after the first one. */
  repeat?: { rule: "weekly" | "biweekly" | "monthly"; until: string; later: { startsAt: string; endsAt: string | null }[] };
}): Promise<{ id: number; status: "approved" | "pending"; count: number }> {
  const podId = input.podId ?? null;
  const approved = await canApproveEvent(input.circleId, input.actor, podId);
  const status = approved ? "approved" : "pending";
  const timeZone = input.timeZone || "UTC";
  const row = await env.DB.prepare(
    `INSERT INTO events (title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                         event_type, sub_label, status, reviewed_by, reviewed_at, pod_id, time_zone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  )
    .bind(
      input.title,
      input.description,
      input.startsAt,
      input.endsAt,
      input.location,
      input.visibility,
      input.circleId,
      input.actor.id,
      input.eventType,
      input.subLabel,
      status,
      approved ? input.actor.id : null,
      approved ? nowIso() : null,
      podId,
      timeZone,
    )
    .first<{ id: number }>();
  if (!row) throw new Error("Could not create event");
  let count = 1;
  if (input.repeat) {
    const { rule, until, later } = input.repeat;
    const statements = [
      env.DB.prepare(`UPDATE events SET series_id = ?, repeat_rule = ?, repeat_until = ? WHERE id = ?`).bind(
        row.id,
        rule,
        until,
        row.id,
      ),
      ...later.map((o) =>
        env.DB.prepare(
          `INSERT INTO events (title, description, starts_at, ends_at, location, visibility, circle_id, created_by,
                               event_type, sub_label, status, reviewed_by, reviewed_at, series_id, repeat_rule, repeat_until, pod_id,
                               time_zone)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          input.title,
          input.description,
          o.startsAt,
          o.endsAt,
          input.location,
          input.visibility,
          input.circleId,
          input.actor.id,
          input.eventType,
          input.subLabel,
          status,
          approved ? input.actor.id : null,
          approved ? nowIso() : null,
          row.id,
          rule,
          until,
          podId,
          timeZone,
        ),
      ),
    ];
    await env.DB.batch(statements);
    count += later.length;
  }
  await logActivity({
    actorId: input.actor.id,
    action: approved ? "event_created" : "event_submitted",
    subjectType: "event",
    subjectId: String(row.id),
    detail: count > 1 ? `${input.title} (repeats, ${count} meetings)` : input.title,
  });
  return { id: row.id, status, count };
}

export type EventReviewRow = {
  id: number;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string | null;
  location: string;
  visibility: string;
  event_type: string;
  sub_label: string;
  status: string;
  circle_id: number | null;
  circle_name: string | null;
  created_by: number;
  created_by_name: string;
  created_at: string;
  /** The IANA zone the times were typed in (time zones, 2026-12-21). */
  time_zone?: string | null;
  series_id: number | null;
  repeat_rule: string;
  repeat_until: string | null;
  pod_id: number | null;
  pod_name: string | null;
  paused_at: string | null;
  cancelled_at: string | null;
  /** Meetings in this series that share this status (1 for a one-off event). */
  series_count: number;
};

const EVENT_REVIEW_SELECT = `
  SELECT e.id, e.title, e.description, e.starts_at, e.ends_at, e.time_zone, e.location, e.visibility,
         e.event_type, e.sub_label, e.status, e.circle_id, c.name AS circle_name,
         e.created_by, COALESCE(NULLIF(p.display_name, ''), u.email, '') AS created_by_name, e.created_at,
         e.series_id, e.repeat_rule, e.repeat_until, e.pod_id, pd.name AS pod_name,
         e.paused_at, e.cancelled_at,
         CASE WHEN e.series_id IS NULL THEN 1 ELSE
           (SELECT COUNT(*) FROM events s WHERE s.series_id = e.series_id AND s.status = e.status) END AS series_count
  FROM events e
  LEFT JOIN circles c ON c.id = e.circle_id
  LEFT JOIN pods pd ON pd.id = e.pod_id
  LEFT JOIN users u ON u.id = e.created_by
  LEFT JOIN profiles p ON p.user_id = e.created_by`;

export async function getEventById(id: number): Promise<EventReviewRow | null> {
  return (
    (await env.DB.prepare(`${EVENT_REVIEW_SELECT} WHERE e.id = ?`).bind(id).first<EventReviewRow>()) ?? null
  );
}

/** True if this person may see (and RSVP to) the event: approved and in their audience. */
export async function userCanSeeEvent(eventId: number, userId: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM events e
     WHERE e.id = ? AND e.status = 'approved' AND e.paused_at IS NULL AND e.cancelled_at IS NULL
       AND (e.visibility IN ('public', 'stewards')
         OR (e.visibility = 'circle' AND e.circle_id IN (
               SELECT circle_id FROM circle_members WHERE user_id = ?)))`,
  )
    .bind(eventId, userId)
    .first();
  return !!row;
}

/** Waiting events this person can approve (admins: all of them). */
export async function listEventApprovalQueue(viewer: {
  id: number;
  isAdmin: boolean;
}): Promise<EventReviewRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${EVENT_REVIEW_SELECT}
       WHERE e.status = 'pending'
         AND (?1 = 1 OR e.circle_id IN (
           SELECT circle_id FROM circle_role_assignments WHERE user_id = ?2)
           OR e.pod_id IN (SELECT id FROM pods WHERE created_by = ?2))
         AND (e.series_id IS NULL OR e.id = (
           SELECT MIN(s.id) FROM events s WHERE s.series_id = e.series_id AND s.status = e.status))
       ORDER BY e.starts_at ASC`,
    )
      .bind(viewer.isAdmin ? 1 : 0, viewer.id)
      .all<EventReviewRow>();
    return results;
  } catch {
    return [];
  }
}

/** This person's own events that are waiting or were declined (not yet past). */
export async function listMySubmittedEvents(userId: number): Promise<EventReviewRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${EVENT_REVIEW_SELECT}
       WHERE e.created_by = ? AND e.status IN ('pending', 'declined')
         AND COALESCE(e.ends_at, e.starts_at) >= ?
         AND (e.series_id IS NULL OR e.id = (
           SELECT MIN(s.id) FROM events s WHERE s.series_id = e.series_id AND s.status = e.status))
       ORDER BY e.starts_at ASC`,
    )
      .bind(userId, nowIso())
      .all<EventReviewRow>();
    return results;
  } catch {
    return [];
  }
}

/** Approve or decline a waiting event. Permission is checked in the API route. */
export async function reviewEvent(input: {
  eventId: number;
  decision: "approved" | "declined";
  reviewerId: number;
}): Promise<boolean> {
  // A repeating event is approved or declined as a whole series (all its waiting meetings).
  const res = await env.DB.prepare(
    `UPDATE events SET status = ?, reviewed_by = ?, reviewed_at = ?
     WHERE status = 'pending'
       AND (id = ?4 OR series_id = (SELECT series_id FROM events WHERE id = ?4 AND series_id IS NOT NULL))`,
  )
    .bind(input.decision, input.reviewerId, nowIso(), input.eventId)
    .run();
  const changed = (res.meta?.changes ?? 0) > 0;
  if (changed) {
    await logActivity({
      actorId: input.reviewerId,
      action: input.decision === "approved" ? "event_approved" : "event_declined",
      subjectType: "event",
      subjectId: String(input.eventId),
    });
  }
  return changed;
}

export async function upsertRsvp(
  eventId: number,
  userId: number,
  status: "going" | "interested" | "maybe" | "cancelled",
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO event_rsvps (event_id, user_id, status)
     VALUES (?, ?, ?)
     ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status`,
  )
    .bind(eventId, userId, status)
    .run();
}

// ---------------------------------------------------------------------------
// Roadmap Phase 5c: editing, pausing and cancelling events (5.5 "this one or all", Q5.9–Q5.11),
// on-site reminders and notices (5.10, Q5.6, Q5.12) and the private calendar feed (5.7).

/** Cancelled events stay on the list for this long, then are deleted (Q5.11). */
export const CANCELLED_KEEP_DAYS = 7;

/** Delete events cancelled more than a week ago (their RSVPs and notices go with them). */
export async function purgeCancelledEvents(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - CANCELLED_KEEP_DAYS * 86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
    await env.DB.prepare(`DELETE FROM events WHERE cancelled_at IS NOT NULL AND cancelled_at < ?`).bind(cutoff).run();
  } catch {
    // Before the 5c migration is applied there's nothing to purge.
  }
}

/** Who may edit, pause or cancel an event (Q5.9): its creator, or anyone who could approve it. */
export async function canManageEvent(
  event: Pick<EventReviewRow, "created_by" | "circle_id" | "pod_id">,
  viewer: { id: number; isAdmin: boolean },
): Promise<boolean> {
  if (event.created_by === viewer.id) return true;
  return canApproveEvent(event.circle_id, viewer, event.pod_id);
}

export type EventScope = "one" | "all";

/**
 * The meetings an action applies to: just this one, or ("all") this one plus every meeting of
 * its series that hasn't ended yet. Past meetings are never changed.
 */
async function eventTargets(event: Pick<EventReviewRow, "id" | "series_id">, scope: EventScope): Promise<EventReviewRow[]> {
  if (scope === "one" || !event.series_id) {
    const one = await getEventById(event.id);
    return one ? [one] : [];
  }
  const { results } = await env.DB.prepare(
    `${EVENT_REVIEW_SELECT}
     WHERE e.series_id = ?1 AND (e.id = ?2 OR COALESCE(e.ends_at, e.starts_at) >= ?3)
     ORDER BY e.starts_at ASC`,
  )
    .bind(event.series_id, event.id, nowIso())
    .all<EventReviewRow>();
  return results;
}

/** People who RSVP'd (going, interested or maybe) to any of these events, minus one person. */
async function eventAttendeeIds(eventIds: number[], exceptUserId: number): Promise<number[]> {
  if (eventIds.length === 0) return [];
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT user_id FROM event_rsvps
     WHERE event_id IN (SELECT value FROM json_each(?1)) AND status != 'cancelled' AND user_id != ?2`,
  )
    .bind(JSON.stringify(eventIds), exceptUserId)
    .all<{ user_id: number }>();
  return results.map((r) => r.user_id);
}

async function addNotifications(
  userIds: number[],
  n: { kind: string; eventId: number | null; message: string; href: string },
): Promise<void> {
  if (userIds.length === 0) return;
  await env.DB.batch(
    userIds.map((uid) =>
      env.DB.prepare(
        `INSERT INTO notifications (user_id, kind, event_id, message, href) VALUES (?, ?, ?, ?, ?)`,
      ).bind(uid, n.kind, n.eventId, n.message.slice(0, 300), n.href),
    ),
  );
}

function shortWhen(iso: string, timeZone?: string | null): string {
  // In the event's own zone, e.g. "2026-12-21 14:00 EST" (time zones, 2026-12-21).
  if (timeZone && timeZone !== "UTC") return formatWhenInZone(iso, null, timeZone);
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/**
 * Edit an event (Q5.9, Q5.10). "all" applies to this and every later meeting of its series:
 * text fields are copied, and the times move by the same amount as this meeting's did.
 * Permission is checked in the API route. If the circle changes to one the editor can't approve
 * for, the meetings go back to waiting for approval.
 */
export async function updateEvent(input: {
  event: EventReviewRow;
  scope: EventScope;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  /** The IANA zone the times were typed in; defaults to the event's saved zone. */
  timeZone?: string;
  location: string;
  visibility: "public" | "stewards" | "circle";
  eventType: "internal" | "external" | "loose";
  subLabel: string;
  circleId: number | null;
  actor: { id: number; isAdmin: boolean };
}): Promise<{ count: number; status: string }> {
  const { event } = input;
  const targets = await eventTargets(event, input.scope);
  const oldZone = safeTimeZone(event.time_zone);
  const newZone = safeTimeZone(input.timeZone ?? event.time_zone);
  const shift = Date.parse(input.startsAt) - Date.parse(event.starts_at);
  // Later meetings move by the same amount of wall-clock time in the event's zone, so a series
  // keeps its local time of day across daylight-saving changes (time zones, 2026-12-21).
  const wallShift =
    wallToFakeUtcMs(utcToZonedWallTime(input.startsAt, newZone)) -
    wallToFakeUtcMs(utcToZonedWallTime(event.starts_at, oldZone));
  const movedStart = (startsAt: string) =>
    fakeUtcMsToInstant(wallToFakeUtcMs(utcToZonedWallTime(startsAt, oldZone)) + wallShift, newZone);
  const length = input.endsAt ? Date.parse(input.endsAt) - Date.parse(input.startsAt) : null;
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const backToWaiting =
    input.circleId !== event.circle_id && !(await canApproveEvent(input.circleId, input.actor, event.pod_id));
  const statusOf = (t: EventReviewRow) => (backToWaiting && t.status === "approved" ? "pending" : t.status);
  const now = nowIso();
  await env.DB.batch(
    targets.map((t) => {
      const start = t.id === event.id ? Date.parse(input.startsAt) : movedStart(t.starts_at);
      return env.DB.prepare(
        `UPDATE events SET title = ?, description = ?, starts_at = ?, ends_at = ?, location = ?, visibility = ?,
                           event_type = ?, sub_label = ?, circle_id = ?, status = ?, updated_at = ?, time_zone = ?
         WHERE id = ?`,
      ).bind(
        input.title,
        input.description,
        iso(start),
        length === null ? null : iso(start + length),
        input.location,
        input.visibility,
        input.eventType,
        input.subLabel,
        input.circleId,
        statusOf(t),
        now,
        newZone,
        t.id,
      );
    }),
  );
  // Tell people who RSVP'd when the time or place changed (Q5.12).
  const moved = shift !== 0 || (input.endsAt ?? "") !== (event.ends_at ?? "") || input.location !== event.location;
  if (moved && event.status === "approved") {
    const who = await eventAttendeeIds(targets.map((t) => t.id), input.actor.id);
    const many = targets.length > 1 ? " (all upcoming meetings)" : "";
    await addNotifications(who, {
      kind: "event_changed",
      eventId: event.id,
      message: `${input.title}${many} changed: now ${shortWhen(input.startsAt, newZone)}${input.location ? ` · ${input.location}` : ""}.`,
      href: `/stewards/events#event-${event.id}`,
    });
  }
  await logActivity({
    actorId: input.actor.id,
    action: "event_edited",
    subjectType: "event",
    subjectId: String(event.id),
    detail: targets.length > 1 ? `${input.title} (${targets.length} meetings)` : input.title,
  });
  return { count: targets.length, status: backToWaiting && event.status === "approved" ? "pending" : event.status };
}

/**
 * Pause / resume or cancel / restore an event (Q5.11), this one or all upcoming in its series.
 * Permission is checked in the API route. People who RSVP'd get a notice when it's paused or cancelled.
 */
export async function setEventState(input: {
  event: EventReviewRow;
  scope: EventScope;
  action: "pause" | "resume" | "cancel" | "restore";
  actor: { id: number; isAdmin: boolean };
}): Promise<number> {
  const targets = await eventTargets(input.event, input.scope);
  const ids = targets.map((t) => t.id);
  if (ids.length === 0) return 0;
  const now = nowIso();
  const column = input.action === "pause" || input.action === "resume" ? "paused_at" : "cancelled_at";
  const value = input.action === "pause" || input.action === "cancel" ? now : null;
  await env.DB.prepare(
    `UPDATE events SET ${column} = ?1, updated_at = ?2 WHERE id IN (SELECT value FROM json_each(?3))`,
  )
    .bind(value, now, JSON.stringify(ids))
    .run();

  if ((input.action === "pause" || input.action === "cancel") && input.event.status === "approved") {
    const who = await eventAttendeeIds(ids, input.actor.id);
    const many = ids.length > 1 ? " (all upcoming meetings)" : "";
    const what = input.action === "pause" ? "is paused for now" : "was cancelled";
    await addNotifications(who, {
      kind: input.action === "pause" ? "event_paused" : "event_cancelled",
      eventId: input.event.id,
      message: `${input.event.title}${many} ${what} (was ${shortWhen(input.event.starts_at, input.event.time_zone)}).`,
      href: `/stewards/events#event-${input.event.id}`,
    });
  }
  await logActivity({
    actorId: input.actor.id,
    action: `event_${input.action === "pause" ? "paused" : input.action === "resume" ? "resumed" : input.action === "cancel" ? "cancelled" : "restored"}`,
    subjectType: "event",
    subjectId: String(input.event.id),
    detail: ids.length > 1 ? `${input.event.title} (${ids.length} meetings)` : input.event.title,
  });
  return ids.length;
}

export type NotificationRow = {
  id: number;
  kind: string;
  event_id: number | null;
  message: string;
  href: string;
  created_at: string;
  read_at: string | null;
};

/**
 * Add any reminders that are now due for this person (Q5.6): 1 day and 1 hour before events they
 * RSVP'd "going" to, and a follow-up in the 3 days after one ends. Each is added once (dedupe_key).
 */
export async function syncEventReminders(userId: number, now = new Date()): Promise<void> {
  const at = (ms: number) => new Date(now.getTime() + ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const nowS = at(0);
  const in1h = at(3600000);
  const in24h = at(86400000);
  const ago3d = at(-3 * 86400000);
  const going = `FROM event_rsvps r JOIN events e ON e.id = r.event_id
                 LEFT JOIN circles c ON c.id = e.circle_id
                 WHERE r.user_id = ?1 AND r.status = 'going' AND e.status = 'approved'
                   AND e.paused_at IS NULL AND e.cancelled_at IS NULL`;
  // Reminders show the time in the event's own zone, e.g. "2026-12-21 14:00 EST" (time zones,
  // 2026-12-21). SQL can't convert zones, so the texts for non-UTC events are made here and
  // passed in as JSON ({"e12": "…"}); UTC events keep the plain UTC text.
  const zoned = await env.DB.prepare(
    `SELECT e.id, e.starts_at, e.time_zone ${going} AND e.starts_at > ?2 AND e.starts_at <= ?3 AND e.time_zone != 'UTC'`,
  )
    .bind(userId, nowS, in24h)
    .all<{ id: number; starts_at: string; time_zone: string }>()
    .then((r) => r.results)
    .catch(() => [] as { id: number; starts_at: string; time_zone: string }[]);
  const zonedWhen = JSON.stringify(
    Object.fromEntries(zoned.map((e) => [`e${e.id}`, formatWhenInZone(e.starts_at, null, e.time_zone)])),
  );
  const when = `COALESCE(json_extract(?9, '$.e' || e.id),
                substr(e.starts_at, 1, 10) || ' ' || substr(e.starts_at, 12, 5) || ' UTC')`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (user_id, kind, event_id, message, href, dedupe_key)
       SELECT ?1, 'reminder_day', e.id, 'Tomorrow: ' || e.title || ' · ' || ${when}, '/stewards/events#event-' || e.id,
              'reminder_day:' || e.id
       ${going} AND e.starts_at > ?3 AND e.starts_at <= ?4`,
    ).bind(userId, nowS, in1h, in24h, null, null, null, null, zonedWhen),
    env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (user_id, kind, event_id, message, href, dedupe_key)
       SELECT ?1, 'reminder_hour', e.id, 'Starting within the hour: ' || e.title || ' · ' || ${when},
              '/stewards/events#event-' || e.id, 'reminder_hour:' || e.id
       ${going} AND e.starts_at > ?2 AND e.starts_at <= ?3`,
    ).bind(userId, nowS, in1h, null, null, null, null, null, zonedWhen),
    // Follow-up after the meeting, linking to its notes (Q5.6, Phase 7) when it has some.
    env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (user_id, kind, event_id, message, href, dedupe_key)
       SELECT ?1, 'follow_up', e.id,
              'How did ' || e.title || ' go? ' || CASE
                WHEN EXISTS (SELECT 1 FROM meeting_notes mn WHERE mn.event_id = e.id) THEN 'Read or add to its meeting notes.'
                WHEN c.slug IS NOT NULL THEN 'Find its notes on the ' || c.name || ' page.'
                ELSE 'See what''s coming next.' END,
              COALESCE((SELECT '/stewards/meetings/' || mn.id FROM meeting_notes mn WHERE mn.event_id = e.id),
                CASE WHEN c.slug IS NOT NULL THEN '/stewards/circles/' || c.slug ELSE '/stewards/events' END),
              'follow_up:' || e.id
       ${going} AND COALESCE(e.ends_at, e.starts_at) <= ?2 AND COALESCE(e.ends_at, e.starts_at) > ?5`,
    ).bind(userId, nowS, in1h, in24h, ago3d),
  ]);
}

/** Recent notifications for the bell and the Dashboard (adds any reminders now due first). */
/** One person's own notices (newest first, up to 200), optionally only those whose text contains q. */
export async function listMyNotifications(
  userId: number,
  q = "",
): Promise<{ id: number; message: string; href: string; created_at: string; read_at: string | null }[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, message, href, created_at, read_at FROM notifications
     WHERE user_id = ? AND (? = '' OR instr(message, ?) > 0)
     ORDER BY created_at DESC, id DESC LIMIT 200`,
  )
    .bind(userId, q, q)
    .all<{ id: number; message: string; href: string; created_at: string; read_at: string | null }>();
  return results;
}

export async function getNotificationSummary(
  userId: number,
  limit = 8,
): Promise<{ unread: number; items: NotificationRow[] }> {
  try {
    // Notes first, so a follow-up added now can link to them (Phase 7).
    await ensureDueMeetingNotes();
    await ensureDueRevisits();
    await syncEventReminders(userId);
    const { results } = await env.DB.prepare(
      `SELECT id, kind, event_id, message, href, created_at, read_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
      .bind(userId, limit)
      .all<NotificationRow>();
    const unread =
      (
        await env.DB.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL`)
          .bind(userId)
          .first<{ n: number }>()
      )?.n ?? 0;
    return { unread, items: results };
  } catch {
    return { unread: 0, items: [] };
  }
}

/** Mark one notification (or, with no id, all of them) as read for this person. */
export async function markNotificationsRead(userId: number, id: number | null): Promise<void> {
  if (id === null) {
    await env.DB.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`)
      .bind(nowIso(), userId)
      .run();
    return;
  }
  await env.DB.prepare(`UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL`)
    .bind(nowIso(), id, userId)
    .run();
}

function newFeedToken(): string {
  return `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
}

/** This person's private calendar feed token (5.7), made the first time it's asked for. */
export async function getOrCreateCalendarToken(userId: number): Promise<string> {
  await env.DB.prepare(`INSERT OR IGNORE INTO calendar_feed_tokens (user_id, token) VALUES (?, ?)`)
    .bind(userId, newFeedToken())
    .run();
  const row = await env.DB.prepare(`SELECT token FROM calendar_feed_tokens WHERE user_id = ?`)
    .bind(userId)
    .first<{ token: string }>();
  if (!row) throw new Error("Could not make a calendar link");
  return row.token;
}

/** Replace the token, so the old feed link stops working. */
export async function resetCalendarToken(userId: number): Promise<string> {
  const token = newFeedToken();
  await env.DB.prepare(
    `INSERT INTO calendar_feed_tokens (user_id, token, created_at) VALUES (?1, ?2, ?3)
     ON CONFLICT(user_id) DO UPDATE SET token = ?2, created_at = ?3`,
  )
    .bind(userId, token, nowIso())
    .run();
  await logActivity({ actorId: userId, action: "calendar_link_reset", subjectType: "user", subjectId: String(userId) });
  return token;
}

/** The active steward a feed token belongs to, if any. */
export async function getUserIdByCalendarToken(token: string): Promise<number | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT u.id FROM calendar_feed_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token = ? AND u.status = 'active'`,
  )
    .bind(token)
    .first<{ id: number }>();
  return row?.id ?? null;
}

// ---------------------------------------------------------------------------
// Roadmap 5.4 (Q5.3, Q5.4, Q5.7): pods, temporary pop-up groups for loose meetings.

export type PodRow = {
  id: number;
  name: string;
  description: string;
  created_by: number;
  created_by_name: string;
  status: "pending" | "approved" | "declined";
  ends_on: string | null;
  circle_id: number | null;
  circle_slug: string | null;
  circle_name: string | null;
  created_at: string;
  member_count: number;
  is_member: number;
};

const POD_SELECT = `
  SELECT pd.id, pd.name, pd.description, pd.created_by,
         COALESCE(NULLIF(p.display_name, ''), u.email, '') AS created_by_name,
         pd.status, pd.ends_on, pd.circle_id, c.slug AS circle_slug, c.name AS circle_name, pd.created_at,
         (SELECT COUNT(*) FROM pod_members m WHERE m.pod_id = pd.id) AS member_count,
         EXISTS (SELECT 1 FROM pod_members m WHERE m.pod_id = pd.id AND m.user_id = ?1) AS is_member
  FROM pods pd
  LEFT JOIN users u ON u.id = pd.created_by
  LEFT JOIN profiles p ON p.user_id = pd.created_by
  LEFT JOIN circles c ON c.id = pd.circle_id`;

/** A pod is closed once its end date has passed or it became a circle (kept for reference). */
export function podIsClosed(pod: Pick<PodRow, "ends_on" | "circle_id">, today = nowIso().slice(0, 10)): boolean {
  return Boolean(pod.circle_id) || (pod.ends_on !== null && pod.ends_on < today);
}

/**
 * Pods this person can see: every approved pod, plus their own waiting or declined ones.
 * Admins also see every waiting pod (they approve them). Open pods first, newest first.
 */
export async function listPodsForUser(viewer: { id: number; isAdmin: boolean }): Promise<PodRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${POD_SELECT}
       WHERE pd.status = 'approved'
          OR pd.created_by = ?1
          OR (?2 = 1 AND pd.status = 'pending')
       ORDER BY CASE pd.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, pd.id DESC`,
    )
      .bind(viewer.id, viewer.isAdmin ? 1 : 0)
      .all<PodRow>();
    return results;
  } catch {
    return [];
  }
}

export async function getPodById(podId: number, viewerId = 0): Promise<PodRow | null> {
  return (await env.DB.prepare(`${POD_SELECT} WHERE pd.id = ?2`).bind(viewerId, podId).first<PodRow>()) ?? null;
}

/** Members of each pod (names for the pod cards), keyed by pod id. */
export async function listPodMembers(
  podIds: number[],
): Promise<Map<number, { user_id: number; display_name: string }[]>> {
  const out = new Map<number, { user_id: number; display_name: string }[]>();
  if (podIds.length === 0) return out;
  const { results } = await env.DB.prepare(
    `SELECT m.pod_id, m.user_id, COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name
     FROM pod_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN profiles p ON p.user_id = m.user_id
     WHERE m.pod_id IN (${podIds.map(() => "?").join(",")})
     ORDER BY m.joined_at ASC`,
  )
    .bind(...podIds)
    .all<{ pod_id: number; user_id: number; display_name: string }>();
  for (const r of results) {
    const list = out.get(r.pod_id) ?? [];
    list.push({ user_id: r.user_id, display_name: r.display_name });
    out.set(r.pod_id, list);
  }
  return out;
}

export async function isPodMember(podId: number, userId: number): Promise<boolean> {
  return !!(await env.DB.prepare(`SELECT 1 AS ok FROM pod_members WHERE pod_id = ? AND user_id = ?`)
    .bind(podId, userId)
    .first());
}

/** Start a pod (anyone). Admins' pods are approved straight away; the starter joins it. */
export async function createPod(input: {
  name: string;
  description: string;
  endsOn: string | null;
  actor: { id: number; isAdmin: boolean };
}): Promise<{ id: number; status: "approved" | "pending" }> {
  const status = input.actor.isAdmin ? "approved" : "pending";
  const row = await env.DB.prepare(
    `INSERT INTO pods (name, description, created_by, status, ends_on, reviewed_by, reviewed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(
      input.name,
      input.description,
      input.actor.id,
      status,
      input.endsOn,
      input.actor.isAdmin ? input.actor.id : null,
      input.actor.isAdmin ? nowIso() : null,
    )
    .first<{ id: number }>();
  if (!row) throw new Error("Could not start pod");
  await env.DB.prepare(`INSERT OR IGNORE INTO pod_members (pod_id, user_id) VALUES (?, ?)`)
    .bind(row.id, input.actor.id)
    .run();
  await logActivity({
    actorId: input.actor.id,
    action: input.actor.isAdmin ? "pod_created" : "pod_submitted",
    subjectType: "pod",
    subjectId: String(row.id),
    detail: input.name,
  });
  return { id: row.id, status };
}

/** Approve or decline a waiting pod (admins only; checked in the API route). */
export async function reviewPod(input: {
  podId: number;
  decision: "approved" | "declined";
  reviewerId: number;
}): Promise<boolean> {
  const res = await env.DB.prepare(
    `UPDATE pods SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`,
  )
    .bind(input.decision, input.reviewerId, nowIso(), input.podId)
    .run();
  const changed = (res.meta?.changes ?? 0) > 0;
  if (changed) {
    await logActivity({
      actorId: input.reviewerId,
      action: input.decision === "approved" ? "pod_approved" : "pod_declined",
      subjectType: "pod",
      subjectId: String(input.podId),
    });
  }
  return changed;
}

export async function joinPod(podId: number, userId: number): Promise<void> {
  await env.DB.prepare(`INSERT OR IGNORE INTO pod_members (pod_id, user_id) VALUES (?, ?)`)
    .bind(podId, userId)
    .run();
}

export async function leavePod(podId: number, userId: number): Promise<void> {
  await env.DB.prepare(`DELETE FROM pod_members WHERE pod_id = ? AND user_id = ?`).bind(podId, userId).run();
}

/** Waiting pods (admins approve them). */
export async function countPendingPods(): Promise<number> {
  try {
    const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM pods WHERE status = 'pending'`).first<{ n: number }>();
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Turn an approved pod into a circle (Q5.4, admins only). The chosen Leader leads it, the other
 * pod members join as Members, and the circle goes through the normal setup steps. The pod is
 * then closed and points at the new circle.
 */
export async function convertPodToCircle(input: {
  podId: number;
  name: string;
  description: string;
  colorToken: string;
  parentId: number | null;
  leaderId: number;
  actorId: number;
}): Promise<{ ok: true; id: number; slug: string; name: string } | { ok: false; error: string }> {
  const pod = await getPodById(input.podId);
  if (!pod || pod.status !== "approved") return { ok: false, error: "Pod not found." };
  if (pod.circle_id) return { ok: false, error: "This pod has already become a circle." };
  const members = (await listPodMembers([pod.id])).get(pod.id) ?? [];
  if (!members.some((m) => m.user_id === input.leaderId)) {
    return { ok: false, error: "Choose a Leader from the pod's members." };
  }
  const created = await createCircleByAdmin({
    name: input.name,
    description: input.description,
    colorToken: input.colorToken,
    // The first id becomes Leader; the rest join as Members.
    leadUserIds: [input.leaderId, ...members.map((m) => m.user_id).filter((id) => id !== input.leaderId)],
    parentId: input.parentId,
    actorId: input.actorId,
  });
  if (!created.ok) return created;
  await env.DB.prepare(`UPDATE pods SET circle_id = ? WHERE id = ?`).bind(created.id, pod.id).run();
  await logActivity({
    actorId: input.actorId,
    action: "pod_became_circle",
    subjectType: "pod",
    subjectId: String(pod.id),
    detail: `Pod “${pod.name}” became the circle “${created.name}”.`,
  });
  return created;
}

export async function listFaqs(): Promise<{ id: number; question: string; answer: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, question, answer FROM faqs
     ORDER BY CASE WHEN trim(answer) = '' THEN 0 ELSE 1 END, sort_order ASC, id ASC`,
  ).all<{ id: number; question: string; answer: string }>();
  return results;
}

export async function upsertFaq(input: {
  id?: number;
  question: string;
  answer: string;
  userId: number;
}): Promise<void> {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  if (input.id) {
    await env.DB.prepare(
      `UPDATE faqs SET question = ?, answer = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
    )
      .bind(input.question, input.answer, input.userId, now, input.id)
      .run();
    return;
  }
  await env.DB.prepare(
    `INSERT INTO faqs (question, answer, sort_order, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(input.question, input.answer, input.answer.trim() ? 100 : 40, input.userId, now)
    .run();
}

export async function getFaq(id: number): Promise<{ id: number; question: string; answer: string } | null> {
  return (
    (await env.DB.prepare(`SELECT id, question, answer FROM faqs WHERE id = ?`)
      .bind(id)
      .first<{ id: number; question: string; answer: string }>()) ?? null
  );
}

// Roadmap 14.2 (Q14.1): suggested FAQ answers, approved by admins.
export type FaqSuggestionRow = {
  id: number;
  faq_id: number;
  question: string;
  current_answer: string;
  answer: string;
  note: string;
  suggested_by: number;
  suggested_by_name: string;
  status: "pending" | "approved" | "declined";
  created_at: string;
};

const FAQ_SUGGESTION_SELECT = `
  SELECT s.id, s.faq_id, f.question, f.answer AS current_answer, s.answer, s.note, s.suggested_by,
         COALESCE(NULLIF(p.display_name, ''), u.email, 'A steward') AS suggested_by_name,
         s.status, s.created_at
  FROM faq_suggestions s
  JOIN faqs f ON f.id = s.faq_id
  LEFT JOIN users u ON u.id = s.suggested_by
  LEFT JOIN profiles p ON p.user_id = s.suggested_by`;

/** Waiting suggestions: every one for admins, otherwise only the viewer's own. Oldest first. */
export async function listPendingFaqSuggestions(viewer: { id: number; isAdmin: boolean }): Promise<FaqSuggestionRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${FAQ_SUGGESTION_SELECT}
       WHERE s.status = 'pending' AND (?1 = 1 OR s.suggested_by = ?2)
       ORDER BY s.id ASC`,
    )
      .bind(viewer.isAdmin ? 1 : 0, viewer.id)
      .all<FaqSuggestionRow>();
    return results;
  } catch {
    return [];
  }
}

export async function countPendingFaqSuggestions(): Promise<number> {
  try {
    const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM faq_suggestions WHERE status = 'pending'`).first<{ n: number }>();
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

export async function createFaqSuggestion(input: {
  faqId: number;
  answer: string;
  note: string;
  userId: number;
}): Promise<number> {
  // One waiting suggestion per person per question: a new one replaces their earlier one.
  await env.DB.prepare(
    `DELETE FROM faq_suggestions WHERE faq_id = ? AND suggested_by = ? AND status = 'pending'`,
  )
    .bind(input.faqId, input.userId)
    .run();
  const row = await env.DB.prepare(
    `INSERT INTO faq_suggestions (faq_id, answer, note, suggested_by, created_at)
     VALUES (?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(input.faqId, input.answer, input.note, input.userId, nowIso())
    .first<{ id: number }>();
  return row?.id ?? 0;
}

export async function getFaqSuggestion(id: number): Promise<FaqSuggestionRow | null> {
  return (await env.DB.prepare(`${FAQ_SUGGESTION_SELECT} WHERE s.id = ?`).bind(id).first<FaqSuggestionRow>()) ?? null;
}

/**
 * An admin approves (the suggested answer replaces the old one) or declines a waiting suggestion.
 * The person who suggested it gets a bell notice. Returns false if it was already reviewed.
 */
export async function reviewFaqSuggestion(input: {
  id: number;
  decision: "approve" | "decline";
  adminId: number;
}): Promise<boolean> {
  const s = await getFaqSuggestion(input.id);
  if (!s || s.status !== "pending") return false;
  const now = nowIso();
  const status = input.decision === "approve" ? "approved" : "declined";
  const stmts = [
    env.DB.prepare(
      `UPDATE faq_suggestions SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`,
    ).bind(status, input.adminId, now, s.id),
  ];
  if (input.decision === "approve") {
    stmts.push(
      env.DB.prepare(`UPDATE faqs SET answer = ?, updated_by = ?, updated_at = ? WHERE id = ?`).bind(
        s.answer,
        s.suggested_by,
        now,
        s.faq_id,
      ),
    );
  }
  if (s.suggested_by !== input.adminId) {
    const message = (
      input.decision === "approve"
        ? `Your suggested FAQ answer was approved: “${s.question}”`
        : `Your suggested FAQ answer wasn’t used this time: “${s.question}”`
    ).slice(0, 300);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO notifications (user_id, kind, event_id, message, href) VALUES (?, 'faq', NULL, ?, ?)`,
      ).bind(s.suggested_by, message, `/stewards/faq#faq-${s.faq_id}`),
    );
  }
  await env.DB.batch(stmts);
  await logActivity({
    actorId: input.adminId,
    action: input.decision === "approve" ? "faq.suggestion_approved" : "faq.suggestion_declined",
    subjectType: "faq",
    subjectId: String(s.faq_id),
    detail: `${input.decision === "approve" ? "Approved" : "Declined"} ${s.suggested_by_name}’s suggested answer for “${s.question}”.`,
  });
  return true;
}

// Roadmap 14.1 (Q14.3): the Dashboard's "Getting started" checklist.
export type OnboardingFacts = {
  /** Steps recorded in onboarding_steps (settings, circles, guide, hidden). */
  steps: Set<string>;
  hasPhoto: boolean;
  hasBio: boolean;
  hasInterests: boolean;
  inPod: boolean;
  inCircle: boolean;
  /** How many times this steward has signed in. */
  loginCount: number;
};

export async function getOnboardingFacts(userId: number): Promise<OnboardingFacts> {
  const [stepsRes, row] = await Promise.all([
    env.DB.prepare(`SELECT step FROM onboarding_steps WHERE user_id = ?`)
      .bind(userId)
      .all<{ step: string }>()
      .catch(() => ({ results: [] as { step: string }[] })),
    env.DB.prepare(
      `SELECT COALESCE(p.avatar_url, '') AS avatar_url,
              trim(COALESCE(p.bio, '') || COALESCE(p.about, '')) <> '' AS has_bio,
              trim(COALESCE(p.interests, '')) <> '' AS has_interests,
              EXISTS (SELECT 1 FROM pod_members m WHERE m.user_id = ?1) AS in_pod,
              EXISTS (SELECT 1 FROM circle_members cm WHERE cm.user_id = ?1) AS in_circle,
              COALESCE(u.login_count, 0) AS login_count
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ?1`,
    )
      .bind(userId)
      .first<{ avatar_url: string; has_bio: number; has_interests: number; in_pod: number; in_circle: number; login_count: number }>(),
  ]);
  return {
    steps: new Set(stepsRes.results.map((r) => r.step)),
    hasPhoto: Boolean(row?.avatar_url),
    hasBio: Boolean(row?.has_bio),
    hasInterests: Boolean(row?.has_interests),
    inPod: Boolean(row?.in_pod),
    inCircle: Boolean(row?.in_circle),
    loginCount: Number(row?.login_count ?? 0),
  };
}

/** Record that a steward did a checklist step (visiting a page). Safe to call on every visit. */
export async function markOnboardingStep(userId: number, step: string): Promise<void> {
  try {
    await env.DB.prepare(`INSERT OR IGNORE INTO onboarding_steps (user_id, step, done_at) VALUES (?, ?, ?)`)
      .bind(userId, step.slice(0, 40), nowIso())
      .run();
  } catch {
    // The checklist must never break the page it's recorded on.
  }
}

export async function clearOnboardingStep(userId: number, step: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM onboarding_steps WHERE user_id = ? AND step = ?`).bind(userId, step).run();
}

// Roadmap 14.3 (Q14.4): people a steward might like to meet. Active stewards in the directory who
// accept messages (people, not partner organizations), not the viewer and not people they're
// already connected with (either way).
export async function listBuddyCandidates(userId: number): Promise<MatchCandidateRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, p.display_name, p.bio, p.location, p.partner_org, p.regions, p.sector,
            p.interests, p.interest_other, p.about, p.avatar_url
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN preferences pref ON pref.user_id = u.id
     WHERE u.status = 'active' AND pref.allow_directory = 1 AND pref.allow_messages = 1
       AND p.visibility != 'private' AND u.id <> ?1
       AND COALESCE(p.profile_type, 'steward') = 'steward'
       AND NOT EXISTS (SELECT 1 FROM connections c WHERE c.from_user_id = ?1 AND c.to_user_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM connections c WHERE c.to_user_id = ?1 AND c.from_user_id = u.id)
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  )
    .bind(userId)
    .all<MatchCandidateRow>();
  return results;
}

/** Record a steward page view (skip admin routes — Festival excludes admin traffic). */
export async function recordPageView(path: string, userId: number | null): Promise<void> {
  const clean = path.split("?")[0].slice(0, 200);
  if (!clean.startsWith("/stewards")) return;
  if (clean.startsWith("/stewards/admin")) return;
  await env.DB.prepare(`INSERT INTO page_views (path, user_id) VALUES (?, ?)`).bind(clean, userId).run();
}

export type AnalyticsSnapshot = {
  activeStewards: number;
  pendingApplications: number;
  directoryVisible: number;
  openInboxThreads: number;
  connectionsTotal: number;
  circleMemberships: number;
  campaignsSent: number;
  eventsTotal: number;
  pageViewsPeriod: number;
  pageViewsToday: number;
  newStewardsPeriod: number;
  applicationsPeriod: number;
  stewardMessagesPeriod: number;
  emailRepliesPeriod: number;
  rsvpsPeriod: number;
  series: {
    newStewards: { day: string; value: number }[];
    pageViews: { day: string; value: number }[];
    stewardMessages: { day: string; value: number }[];
    applications: { day: string; value: number }[];
  };
  topPaths: { path: string; view_count: number }[];
  circleSizes: { label: string; count: number }[];
  interests: { label: string; count: number }[];
  connectionStrengths: { label: string; count: number }[];
  rsvpBuckets: { label: string; count: number }[];
  rsvpStats: {
    stewardCount: number;
    withRsvp: number;
    totalRsvps: number;
    average: number;
  };
};

async function daySeries(
  sql: string,
  startIso: string | null,
): Promise<{ day: string; value: number }[]> {
  const stmt = startIso
    ? env.DB.prepare(sql.replace("/*RANGE*/", "AND created_at >= ?")).bind(startIso)
    : env.DB.prepare(sql.replace("/*RANGE*/", ""));
  const { results } = await stmt.all<{ day: string; value: number }>();
  return results.map((r) => ({ day: String(r.day).slice(0, 10), value: Number(r.value) || 0 }));
}

export async function getAnalyticsSnapshot(startIso: string | null): Promise<AnalyticsSnapshot> {
  const rangeClause = startIso ? "AND created_at >= ?" : "";

  const activeStewards =
    (
      await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE status = 'active'`).first<{ n: number }>()
    )?.n ?? 0;
  const pendingApplications =
    (
      await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'`,
      ).first<{ n: number }>()
    )?.n ?? 0;
  const directoryVisible =
    (
      await env.DB.prepare(
        `SELECT COUNT(*) AS n
         FROM users u
         JOIN preferences pref ON pref.user_id = u.id
         JOIN profiles p ON p.user_id = u.id
         WHERE u.status = 'active' AND pref.allow_directory = 1 AND p.visibility != 'private'`,
      ).first<{ n: number }>()
    )?.n ?? 0;
  const openInboxThreads =
    (
      await env.DB.prepare(`SELECT COUNT(*) AS n FROM email_threads WHERE status = 'open'`).first<{
        n: number;
      }>()
    )?.n ?? 0;
  const connectionsTotal =
    (await env.DB.prepare(`SELECT COUNT(*) AS n FROM connections`).first<{ n: number }>())?.n ?? 0;
  const circleMemberships =
    (await env.DB.prepare(`SELECT COUNT(*) AS n FROM circle_members`).first<{ n: number }>())?.n ?? 0;
  const campaignsSent =
    (
      await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM email_campaigns WHERE status IN ('sent', 'simulated')`,
      ).first<{ n: number }>()
    )?.n ?? 0;
  const eventsTotal =
    (await env.DB.prepare(`SELECT COUNT(*) AS n FROM events`).first<{ n: number }>())?.n ?? 0;

  const today = new Date().toISOString().slice(0, 10) + "T00:00:00Z";

  const pageViewsPeriod = startIso
    ? (
        await env.DB.prepare(`SELECT COUNT(*) AS n FROM page_views WHERE created_at >= ?`)
          .bind(startIso)
          .first<{ n: number }>()
      )?.n ?? 0
    : (await env.DB.prepare(`SELECT COUNT(*) AS n FROM page_views`).first<{ n: number }>())?.n ?? 0;

  const pageViewsToday =
    (
      await env.DB.prepare(`SELECT COUNT(*) AS n FROM page_views WHERE created_at >= ?`)
        .bind(today)
        .first<{ n: number }>()
    )?.n ?? 0;

  const newStewardsPeriod = startIso
    ? (
        await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM users WHERE status = 'active' AND created_at >= ?`,
        )
          .bind(startIso)
          .first<{ n: number }>()
      )?.n ?? 0
    : activeStewards;

  const applicationsPeriod = startIso
    ? (
        await env.DB.prepare(`SELECT COUNT(*) AS n FROM applications WHERE created_at >= ?`)
          .bind(startIso)
          .first<{ n: number }>()
      )?.n ?? 0
    : (await env.DB.prepare(`SELECT COUNT(*) AS n FROM applications`).first<{ n: number }>())?.n ?? 0;

  const stewardMessagesPeriod = startIso
    ? (
        await env.DB.prepare(`SELECT COUNT(*) AS n FROM steward_messages WHERE created_at >= ?`)
          .bind(startIso)
          .first<{ n: number }>()
      )?.n ?? 0
    : (
        await env.DB.prepare(`SELECT COUNT(*) AS n FROM steward_messages`).first<{ n: number }>()
      )?.n ?? 0;

  const emailRepliesPeriod = startIso
    ? (
        await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM email_messages WHERE direction = 'outbound' AND created_at >= ?`,
        )
          .bind(startIso)
          .first<{ n: number }>()
      )?.n ?? 0
    : (
        await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM email_messages WHERE direction = 'outbound'`,
        ).first<{ n: number }>()
      )?.n ?? 0;

  const newStewards = await daySeries(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS value
     FROM users WHERE status = 'active' /*RANGE*/
     GROUP BY day ORDER BY day`,
    startIso,
  );
  const pageViews = await daySeries(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS value
     FROM page_views WHERE 1=1 /*RANGE*/
     GROUP BY day ORDER BY day`,
    startIso,
  );
  const stewardMessages = await daySeries(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS value
     FROM steward_messages WHERE 1=1 /*RANGE*/
     GROUP BY day ORDER BY day`,
    startIso,
  );
  const applications = await daySeries(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS value
     FROM applications WHERE 1=1 /*RANGE*/
     GROUP BY day ORDER BY day`,
    startIso,
  );

  const topPathStmt = startIso
    ? env.DB.prepare(
        `SELECT path, COUNT(*) AS view_count FROM page_views
         WHERE created_at >= ? GROUP BY path ORDER BY view_count DESC LIMIT 10`,
      ).bind(startIso)
    : env.DB.prepare(
        `SELECT path, COUNT(*) AS view_count FROM page_views
         GROUP BY path ORDER BY view_count DESC LIMIT 10`,
      );
  const { results: topPaths } = await topPathStmt.all<{ path: string; view_count: number }>();

  const { results: circleSizes } = await env.DB.prepare(
    `SELECT c.name AS label, COUNT(cm.user_id) AS count
     FROM circles c
     LEFT JOIN circle_members cm ON cm.circle_id = c.id
     WHERE c.status = 'active'
     GROUP BY c.id
     ORDER BY count DESC, c.name COLLATE NOCASE`,
  ).all<{ label: string; count: number }>();

  const { results: interestRows } = await env.DB.prepare(
    `SELECT p.interests FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND p.interests != ''`,
  ).all<{ interests: string }>();
  const interestMap = new Map<string, number>();
  for (const row of interestRows) {
    for (const part of (row.interests || "").split("|")) {
      const label = part.trim();
      if (!label) continue;
      interestMap.set(label, (interestMap.get(label) ?? 0) + 1);
    }
  }
  const interests = [...interestMap.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 12);

  const { results: strengthRows } = await env.DB.prepare(
    `SELECT strength AS label, COUNT(*) AS count FROM connections GROUP BY strength ORDER BY strength`,
  ).all<{ label: number; count: number }>();
  const connectionStrengths = strengthRows.map((r) => ({
    label: `Strength ${r.label}`,
    count: r.count,
  }));

  const { results: rsvpCounts } = await env.DB.prepare(
    `SELECT u.id, COUNT(r.event_id) AS n
     FROM users u
     LEFT JOIN event_rsvps r ON r.user_id = u.id
     WHERE u.status = 'active'
     GROUP BY u.id`,
  ).all<{ id: number; n: number }>();
  const bucketsDef = [
    { label: "0", min: 0, max: 0 },
    { label: "1", min: 1, max: 1 },
    { label: "2", min: 2, max: 2 },
    { label: "3–4", min: 3, max: 4 },
    { label: "5+", min: 5, max: 999 },
  ];
  const rsvpBuckets = bucketsDef.map((b) => ({
    label: b.label,
    count: rsvpCounts.filter((r) => r.n >= b.min && r.n <= b.max).length,
  }));
  const withRsvp = rsvpCounts.filter((r) => r.n > 0).length;
  const totalRsvps = rsvpCounts.reduce((sum, r) => sum + r.n, 0);
  const stewardCount = rsvpCounts.length || 1;
  void rangeClause;

  return {
    activeStewards,
    pendingApplications,
    directoryVisible,
    openInboxThreads,
    connectionsTotal,
    circleMemberships,
    campaignsSent,
    eventsTotal,
    pageViewsPeriod,
    pageViewsToday,
    newStewardsPeriod,
    applicationsPeriod,
    stewardMessagesPeriod,
    emailRepliesPeriod,
    rsvpsPeriod: totalRsvps,
    series: { newStewards, pageViews, stewardMessages, applications },
    topPaths,
    circleSizes,
    interests,
    connectionStrengths,
    rsvpBuckets,
    rsvpStats: {
      stewardCount: rsvpCounts.length,
      withRsvp,
      totalRsvps,
      average: totalRsvps / stewardCount,
    },
  };
}

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

export async function logActivity(input: {
  actorId: number | null;
  action: string;
  subjectType?: string;
  subjectId?: string;
  detail?: string;
}): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO activity_log (actor_id, action, subject_type, subject_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        input.actorId,
        input.action.slice(0, 80),
        (input.subjectType ?? "").slice(0, 40),
        (input.subjectId ?? "").slice(0, 40),
        (input.detail ?? "").slice(0, 500),
        nowIso(),
      )
      .run();
  } catch {
    // Activity logging must never break the main action (e.g. before migration).
  }
}

export type ActivityRow = {
  id: number;
  actor_id: number | null;
  actor_name: string;
  action: string;
  subject_type: string;
  subject_id: string;
  detail: string;
  created_at: string;
};

export async function listActivity(limit = 80): Promise<ActivityRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.actor_id, a.action, a.subject_type, a.subject_id, a.detail, a.created_at,
            COALESCE(NULLIF(p.display_name, ''), u.email, 'System') AS actor_name
     FROM activity_log a
     LEFT JOIN users u ON u.id = a.actor_id
     LEFT JOIN profiles p ON p.user_id = u.id
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all<ActivityRow>();
  return results;
}

export type SurveyOptionKind = "sector" | "interest";

export type SurveyOptionRow = {
  id: number;
  kind: SurveyOptionKind;
  label: string;
  sort_order: number;
  active: number;
};

export async function listSurveyOptions(
  kind?: SurveyOptionKind,
  includeInactive = false,
): Promise<SurveyOptionRow[]> {
  const clauses: string[] = [];
  const binds: (string | number)[] = [];
  if (kind) {
    clauses.push("kind = ?");
    binds.push(kind);
  }
  if (!includeInactive) {
    clauses.push("active = 1");
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const { results } = await env.DB.prepare(
    `SELECT id, kind, label, sort_order, active
     FROM survey_options
     ${where}
     ORDER BY kind, sort_order ASC, id ASC`,
  )
    .bind(...binds)
    .all<SurveyOptionRow>();
  return results;
}

export async function getSurveyLabels(kind: SurveyOptionKind): Promise<string[]> {
  try {
    const rows = await listSurveyOptions(kind, false);
    if (rows.length > 0) return rows.map((r) => r.label);
  } catch {
    // fall through to empty — callers use hardcoded defaults
  }
  return [];
}

export async function addSurveyOption(
  kind: SurveyOptionKind,
  label: string,
  actorId: number,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const clean = label.trim().slice(0, 80);
  if (!clean) return { ok: false, error: "Label is required." };
  const maxSort = await env.DB.prepare(
    `SELECT COALESCE(MAX(sort_order), 0) AS n FROM survey_options WHERE kind = ? AND label != 'Other'`,
  )
    .bind(kind)
    .first<{ n: number }>();
  try {
    const row = await env.DB.prepare(
      `INSERT INTO survey_options (kind, label, sort_order, active, created_at)
       VALUES (?, ?, ?, 1, ?)
       RETURNING id`,
    )
      .bind(kind, clean, (maxSort?.n ?? 0) + 10, nowIso())
      .first<{ id: number }>();
    if (!row) return { ok: false, error: "Could not add option." };
    await logActivity({
      actorId,
      action: "survey.option_added",
      subjectType: "survey_option",
      subjectId: String(row.id),
      detail: `Added ${kind} option “${clean}”.`,
    });
    return { ok: true, id: row.id };
  } catch {
    return { ok: false, error: "That option already exists." };
  }
}

export async function setSurveyOptionActive(
  id: number,
  active: boolean,
  actorId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await env.DB.prepare(`SELECT id, kind, label FROM survey_options WHERE id = ?`)
    .bind(id)
    .first<{ id: number; kind: string; label: string }>();
  if (!row) return { ok: false, error: "Option not found." };
  if (row.label === "Other" && !active) {
    return { ok: false, error: "Keep the “Other” option available." };
  }
  await env.DB.prepare(`UPDATE survey_options SET active = ? WHERE id = ?`)
    .bind(active ? 1 : 0, id)
    .run();
  await logActivity({
    actorId,
    action: active ? "survey.option_enabled" : "survey.option_disabled",
    subjectType: "survey_option",
    subjectId: String(id),
    detail: `${active ? "Enabled" : "Disabled"} ${row.kind} option “${row.label}”.`,
  });
  return { ok: true };
}

export async function getSiteSettings(keys: string[]): Promise<Record<string, string>> {
  if (keys.length === 0) return {};
  const placeholders = keys.map(() => "?").join(", ");
  try {
    const { results } = await env.DB.prepare(
      `SELECT key, value FROM site_settings WHERE key IN (${placeholders})`,
    )
      .bind(...keys)
      .all<{ key: string; value: string }>();
    const out: Record<string, string> = {};
    for (const row of results) out[row.key] = row.value;
    return out;
  } catch {
    return {};
  }
}

export async function getSiteSetting(key: string, fallback = ""): Promise<string> {
  const map = await getSiteSettings([key]);
  return map[key] ?? fallback;
}

export async function setSiteSettings(
  updates: Record<string, string>,
  actorId: number,
): Promise<void> {
  const stamp = nowIso();
  for (const [key, value] of Object.entries(updates)) {
    await env.DB.prepare(
      `INSERT INTO site_settings (key, value, updated_at, updated_by)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`,
    )
      .bind(key.slice(0, 80), value.slice(0, 8000), stamp, actorId)
      .run();
  }
  await logActivity({
    actorId,
    action: "settings.updated",
    subjectType: "site_settings",
    subjectId: Object.keys(updates).join(",").slice(0, 40),
    detail: `Updated settings: ${Object.keys(updates).join(", ")}.`,
  });
}

export type NetworkUpdateRow = {
  id: number;
  title: string;
  body: string;
  created_by: number | null;
  created_by_name: string;
  created_at: string;
  published_at: string | null;
  expires_at: string | null;
};

export async function listPublishedNetworkUpdates(limit = 8): Promise<NetworkUpdateRow[]> {
  const now = nowIso();
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.title, n.body, n.created_by, n.created_at, n.published_at, n.expires_at,
            COALESCE(NULLIF(p.display_name, ''), u.email, 'Admin') AS created_by_name
     FROM network_updates n
     LEFT JOIN users u ON u.id = n.created_by
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE n.published_at IS NOT NULL
       AND n.published_at <= ?
       AND (n.expires_at IS NULL OR n.expires_at > ?)
     ORDER BY n.published_at DESC, n.id DESC
     LIMIT ?`,
  )
    .bind(now, now, limit)
    .all<NetworkUpdateRow>();
  return results;
}

export async function listNetworkUpdatesAdmin(limit = 50): Promise<NetworkUpdateRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.title, n.body, n.created_by, n.created_at, n.published_at, n.expires_at,
            COALESCE(NULLIF(p.display_name, ''), u.email, 'Admin') AS created_by_name
     FROM network_updates n
     LEFT JOIN users u ON u.id = n.created_by
     LEFT JOIN profiles p ON p.user_id = u.id
     ORDER BY COALESCE(n.published_at, n.created_at) DESC, n.id DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all<NetworkUpdateRow>();
  return results;
}

export async function createNetworkUpdate(input: {
  title: string;
  body: string;
  createdBy: number;
  publish: boolean;
}): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const title = input.title.trim().slice(0, 160);
  const body = input.body.trim().slice(0, 4000);
  if (!title) return { ok: false, error: "Title is required." };
  if (!body) return { ok: false, error: "Body is required." };
  const stamp = nowIso();
  const publishedAt = input.publish ? stamp : null;
  const row = await env.DB.prepare(
    `INSERT INTO network_updates (title, body, created_by, created_at, published_at, expires_at)
     VALUES (?, ?, ?, ?, ?, NULL)
     RETURNING id`,
  )
    .bind(title, body, input.createdBy, stamp, publishedAt)
    .first<{ id: number }>();
  if (!row) return { ok: false, error: "Could not create update." };
  await logActivity({
    actorId: input.createdBy,
    action: input.publish ? "network_update.published" : "network_update.drafted",
    subjectType: "network_update",
    subjectId: String(row.id),
    detail: title,
  });
  return { ok: true, id: row.id };
}

export async function setNetworkUpdatePublished(
  id: number,
  publish: boolean,
  actorId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!Number.isFinite(id)) return { ok: false, error: "Missing update." };
  const existing = await env.DB.prepare(`SELECT id, title FROM network_updates WHERE id = ?`)
    .bind(id)
    .first<{ id: number; title: string }>();
  if (!existing) return { ok: false, error: "Update not found." };
  const publishedAt = publish ? nowIso() : null;
  await env.DB.prepare(`UPDATE network_updates SET published_at = ? WHERE id = ?`)
    .bind(publishedAt, id)
    .run();
  await logActivity({
    actorId,
    action: publish ? "network_update.published" : "network_update.unpublished",
    subjectType: "network_update",
    subjectId: String(id),
    detail: existing.title,
  });
  return { ok: true };
}

export type DashboardActivityKind = "message" | "commons" | "circle" | "network" | "alliance" | "forum";

export type DashboardActivityItem = {
  kind: DashboardActivityKind;
  at: string;
  title: string;
  body: string;
  href: string;
  accent: string;
  meta: {
    threadId?: number;
    unread?: boolean;
    circleSlug?: string;
    circleName?: string;
    members?: { id?: number; name: string; avatar: string }[];
    updateId?: number;
    /** kind "forum": the forum thread, and how many new posts the item groups. */
    forumThreadId?: number;
    postCount?: number;
  };
};

export type DashboardBundle = {
  activity: DashboardActivityItem[];
  threads: { id: number; other_name: string; preview: string; last_message_at: string }[];
  commons: { id: number; title: string; summary: string }[];
  unreadMessageCount: number;
  pendingApplications: number;
  pendingCircleJoins: number;
};

function circleAccent(token: string): string {
  return getCircleColor(token).hex;
}

/** Pure helper: newest-first sort for dashboard activity (exported for tests). */
export function sortDashboardActivity(
  items: DashboardActivityItem[],
): DashboardActivityItem[] {
  return [...items].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

export async function getDashboardBundle(userId: number, isAdmin: boolean): Promise<DashboardBundle> {
  const allThreads = await listStewardThreads(userId);
  const threads = allThreads.slice(0, 8).map((t) => ({
    id: t.id,
    other_name: t.other_name,
    preview: t.preview,
    last_message_at: t.last_message_at,
  }));

  const activity: DashboardActivityItem[] = [];
  let unreadMessageCount = 0;

  for (const t of allThreads.slice(0, 8)) {
    // Unread = messages from the other person since this steward last opened it (Roadmap 9.5).
    const unread = t.unread > 0;
    if (unread) unreadMessageCount += 1;
    activity.push({
      kind: "message",
      at: t.last_message_at,
      title: t.other_name,
      body: t.preview || "No messages yet",
      href: `/stewards/messages?thread=${t.id}`,
      accent: "var(--feed-message)",
      meta: { threadId: t.id, unread },
    });
  }

  let commons: { id: number; title: string; summary: string }[] = [];
  try {
    const { results: recent } = await env.DB.prepare(
      `SELECT r.id, r.title, r.summary, r.created_at,
              c.slug AS circle_slug, c.name AS circle_name, c.color_token
       FROM commons_resources r
       JOIN circles c ON c.id = r.circle_id
       WHERE r.status = 'approved' AND r.core_key IS NULL
         AND r.circle_id IN (SELECT circle_id FROM circle_members WHERE user_id = ?)
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 8`,
    )
      .bind(userId)
      .all<{
        id: number;
        title: string;
        summary: string;
        created_at: string;
        circle_slug: string;
        circle_name: string;
        color_token: string;
      }>();
    commons = recent.slice(0, 3).map((r) => ({ id: r.id, title: r.title, summary: r.summary }));
    for (const r of recent) {
      activity.push({
        kind: "commons",
        at: r.created_at,
        title: r.title,
        body: r.summary || `New resource in ${r.circle_name}`,
        href: `/stewards/commons?circle=${r.circle_slug}`,
        accent: "var(--feed-commons)",
        meta: { circleSlug: r.circle_slug, circleName: r.circle_name },
      });
    }
  } catch {
    commons = [];
  }

  try {
    const { results: decisions } = await env.DB.prepare(
      `SELECT cd.id, cd.title, cd.detail, cd.decided_at,
              c.slug AS circle_slug, c.name AS circle_name, c.color_token
       FROM circle_decisions cd
       JOIN circles c ON c.id = cd.circle_id
       WHERE cd.circle_id IN (SELECT circle_id FROM circle_members WHERE user_id = ?)
       ORDER BY cd.decided_at DESC, cd.id DESC
       LIMIT 8`,
    )
      .bind(userId)
      .all<{
        id: number;
        title: string;
        detail: string;
        decided_at: string;
        circle_slug: string;
        circle_name: string;
        color_token: string;
      }>();
    for (const d of decisions) {
      activity.push({
        kind: "circle",
        at: d.decided_at,
        title: d.circle_name,
        body: d.title + (d.detail ? ` — ${d.detail}` : ""),
        href: `/stewards/circles/${d.circle_slug}`,
        accent: circleAccent(d.color_token),
        meta: { circleSlug: d.circle_slug, circleName: d.circle_name },
      });
    }
  } catch {
    /* decisions table may be empty */
  }


  try {
    // New members, one card per 2 days over the last 14 (client request, 2026-12-21), so a
    // steady stream of joiners shows. Opening a card lists their profiles.
    const nowMs = Date.now();
    const since = new Date(nowMs - NEW_MEMBER_DAYS * DAY_MS).toISOString().replace(/\.\d{3}Z$/, "Z");
    const { results: newcomers } = await env.DB.prepare(
      `SELECT u.id, COALESCE(NULLIF(p.display_name, ''), u.email) AS name,
              COALESCE(p.avatar_url, '') AS avatar,
              u.created_at
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.status = 'active' AND u.id != ? AND u.created_at >= ?
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT 300`,
    )
      .bind(userId, since)
      .all<{ id: number; name: string; avatar: string; created_at: string }>();
    for (const group of groupNewMembers(newcomers, nowMs)) {
      const names = group.map((m) => m.name);
      const shown = names.slice(0, 3);
      const rest = names.length - shown.length;
      const sayHi =
        names.length === 1
          ? `Say hi to ${names[0]}.`
          : rest > 0
            ? `Say hi to ${shown.join(", ")} and ${rest} more.`
            : `Say hi to ${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}.`;
      activity.push({
        kind: "network",
        at: group[0].created_at,
        title: group.length === 1 ? "1 new member joined" : `${group.length} new members joined`,
        body: sayHi,
        href: "/stewards/directory",
        accent: "var(--feed-network)",
        meta: {
          members: group.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar })),
        },
      });
    }
  } catch {
    /* ignore */
  }

  try {
    const updates = await listPublishedNetworkUpdates(8);
    for (const u of updates) {
      activity.push({
        kind: "alliance",
        at: u.published_at ?? u.created_at,
        title: u.title,
        body: u.body,
        href: `/stewards/dashboard#update-${u.id}`,
        accent: "var(--feed-alliance)",
        meta: { updateId: u.id },
      });
    }
  } catch {
    /* network_updates may not exist yet */
  }

  // Forum posts in threads this person follows, grouped per thread and 2-day window.
  try {
    activity.push(...(await listForumActivityFor(userId)));
  } catch {
    /* forums may not be set up yet */
  }

  // Each dashboard panel (Roadmap 10.1) takes its own kinds from this list, so keep them all.
  const capped = sortDashboardActivity(activity).slice(0, 40);

  let pendingApplications = 0;
  let pendingCircleJoins = 0;
  if (isAdmin) {
    pendingApplications = (await listPendingApplications()).length;
    pendingCircleJoins = (await listPendingCircleJoins()).length;
  }
  return {
    activity: capped,
    threads,
    commons,
    unreadMessageCount,
    pendingApplications,
    pendingCircleJoins,
  };
}

// ---------------------------------------------------------------------------
// Commons: per-circle resource repository
// ---------------------------------------------------------------------------

export type CommonsCircle = {
  id: number;
  slug: string;
  name: string;
  color_token: string;
  role: "member" | "lead" | null;
};

export type CommonsResourceRow = {
  id: number;
  circle_id: number;
  title: string;
  kind: "document" | "link";
  url: string;
  summary: string;
  body: string;
  tags: string;
  core_key: string | null;
  status: "pending" | "approved" | "declined" | "merged";
  update_of_id: number | null;
  update_of_title: string | null;
  source: "member" | "meeting_notes" | "system";
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  /** Roadmap Phase 6: folders, privacy and pinning. */
  parent_id: number | null;
  is_folder: number;
  visibility: "circle" | "stewards" | "public";
  pinned_at: string | null;
  /** Roadmap 6.6: how many comments the item has. */
  comment_count: number;
  /**
   * Roadmap 9.2 (Q9.5): how many forums/threads the item is connected to, and the first of them
   * (for the card's Discussion link).
   */
  forum_link_count: number;
  forum_id: number | null;
  forum_title: string | null;
  forum_visibility: "circle" | "stewards" | null;
  forum_thread_id: number | null;
  forum_thread_title: string | null;
  circle_name: string;
  circle_slug: string;
  circle_color: string;
};

/** Connections to forums that aren't archived (and threads that aren't hidden), as "lk" (Q9.5). */
const LIVE_LINKS = `commons_resource_forums lk
  JOIN forums fo ON fo.id = lk.forum_id
  LEFT JOIN forum_threads ft ON ft.id = lk.thread_id
  WHERE fo.archived_at IS NULL AND (lk.thread_id IS NULL OR ft.hidden_at IS NULL)`;

const COMMONS_SELECT = `SELECT r.id, r.circle_id, r.title, r.kind, r.url, r.summary, r.body, r.tags,
         r.core_key, r.status, r.update_of_id, t.title AS update_of_title, r.source,
         r.created_by, COALESCE(NULLIF(p.display_name, ''), u.email) AS created_by_name,
         r.created_at, r.updated_at,
         f.file_name, f.content_type AS file_type, f.size_bytes AS file_size,
         r.parent_id, r.is_folder, r.visibility, r.pinned_at,
         (SELECT COUNT(*) FROM commons_comments cc WHERE cc.resource_id = r.id) AS comment_count,
         (SELECT COUNT(*) FROM ${LIVE_LINKS} AND lk.resource_id = r.id) AS forum_link_count,
         (SELECT lk.forum_id FROM ${LIVE_LINKS} AND lk.resource_id = r.id ORDER BY lk.id LIMIT 1) AS forum_id,
         (SELECT fo.title FROM ${LIVE_LINKS} AND lk.resource_id = r.id ORDER BY lk.id LIMIT 1) AS forum_title,
         (SELECT fo.visibility FROM ${LIVE_LINKS} AND lk.resource_id = r.id ORDER BY lk.id LIMIT 1) AS forum_visibility,
         (SELECT lk.thread_id FROM ${LIVE_LINKS} AND lk.resource_id = r.id ORDER BY lk.id LIMIT 1) AS forum_thread_id,
         (SELECT ft.title FROM ${LIVE_LINKS} AND lk.resource_id = r.id ORDER BY lk.id LIMIT 1) AS forum_thread_title,
         rc.name AS circle_name, rc.slug AS circle_slug, rc.color_token AS circle_color
  FROM commons_resources r
  JOIN circles rc ON rc.id = r.circle_id
  LEFT JOIN commons_files f ON f.resource_id = r.id
  LEFT JOIN commons_resources t ON t.id = r.update_of_id
  LEFT JOIN users u ON u.id = r.created_by
  LEFT JOIN profiles p ON p.user_id = u.id`;

/**
 * Circles whose Commons the user can open: their own circles; admins see every active circle.
 * Every steward also gets Central Circle's tab (Q6.6): outside Central they see only its shared
 * items and those other circles share with all stewards (role is NULL for them).
 */
export async function listCommonsCircles(userId: number, isAdmin: boolean): Promise<CommonsCircle[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM (
       SELECT c.id, c.slug, c.name, c.color_token, c.status, ${CIRCLE_MEMBERSHIP_SQL} AS role
       FROM circles c
       LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?
     ) x
     WHERE x.role IS NOT NULL OR (? = 1 AND x.status = 'active') OR x.slug = '${CENTRAL_CIRCLE_SLUG}'
     ORDER BY CASE x.slug WHEN 'central' THEN 0 ELSE 1 END, x.name COLLATE NOCASE`,
  )
    .bind(userId, userId, isAdmin ? 1 : 0)
    .all<CommonsCircle & { status: string }>();
  return results.map(({ status: _status, ...c }) => c);
}

export async function getCircleRole(circleId: number, userId: number): Promise<"member" | "lead" | null> {
  const row = await env.DB.prepare(
    `SELECT ${CIRCLE_MEMBERSHIP_SQL} AS role
     FROM circles c
     LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?
     WHERE c.id = ?`,
  )
    .bind(userId, userId, circleId)
    .first<{ role: "member" | "lead" | null }>();
  return row?.role ?? null;
}

/** Create any missing built-in resources for a circle (safe to call on every visit). */
export async function ensureCoreResources(circleId: number): Promise<void> {
  await env.DB.batch(
    CORE_RESOURCES.map((core) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary, is_folder)
         VALUES (?, ?, 'document', ?, 'system', ?, ?)`,
      ).bind(circleId, core.title, core.key, core.summary, core.folder ? 1 : 0),
    ),
  );
}

/**
 * Resources for one circle: everything approved, plus pending items —
 * all of them for reviewers, only the viewer's own for everyone else.
 * Viewers outside the circle (memberView false) see only its approved items shared with all
 * stewards or the public, never its folders (Roadmap 6.2).
 */
export async function listCommonsResources(
  circleId: number,
  viewerId: number,
  canReview: boolean,
  memberView = true,
): Promise<CommonsResourceRow[]> {
  const { results } = await env.DB.prepare(
    `${COMMONS_SELECT}
     WHERE r.circle_id = ?
       AND (? = 1 OR (r.status = 'approved' AND r.visibility IN ('stewards', 'public') AND r.is_folder = 0))
       AND (r.status = 'approved' OR (r.status = 'pending' AND (? = 1 OR r.created_by = ?)))
     ORDER BY CASE WHEN r.core_key IS NULL THEN 1 ELSE 0 END,
              r.id ASC`,
  )
    .bind(circleId, memberView ? 1 : 0, canReview ? 1 : 0, viewerId)
    .all<CommonsResourceRow>();
  return results;
}

/**
 * Approved items other circles share with all stewards (or the public), shown in Central
 * Circle's tab with the owning circle's tag (Roadmap 6.2). Folders aren't shared.
 */
export async function listSharedCommonsResources(exceptCircleId: number): Promise<CommonsResourceRow[]> {
  const { results } = await env.DB.prepare(
    `${COMMONS_SELECT}
     WHERE r.visibility IN ('stewards', 'public') AND r.status = 'approved'
       AND r.is_folder = 0 AND r.circle_id <> ? AND rc.status = 'active'
     ORDER BY r.created_at DESC
     LIMIT 300`,
  )
    .bind(exceptCircleId)
    .all<CommonsResourceRow>();
  return results;
}

/**
 * Public resources, newest first: the hook for the public website (Q6.3), served as JSON at
 * /api/commons/public.
 */
export async function listPublicCommonsResources(): Promise<CommonsResourceRow[]> {
  const { results } = await env.DB.prepare(
    `${COMMONS_SELECT}
     WHERE r.visibility = 'public' AND r.status = 'approved' AND r.is_folder = 0 AND rc.status = 'active'
     ORDER BY r.created_at DESC
     LIMIT 500`,
  ).all<CommonsResourceRow>();
  return results;
}

/** How many items sit directly inside a folder (any status). */
export async function countCommonsChildren(folderId: number): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM commons_resources WHERE parent_id = ?`)
    .bind(folderId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Pin an item to the top of its folder, or unpin it (userId null). */
export async function setCommonsPinned(id: number, userId: number | null): Promise<void> {
  await env.DB.prepare(`UPDATE commons_resources SET pinned_at = ?, pinned_by = ? WHERE id = ?`)
    .bind(userId ? nowIso() : null, userId, id)
    .run();
}

export async function getCommonsResource(id: number): Promise<CommonsResourceRow | null> {
  return env.DB.prepare(`${COMMONS_SELECT} WHERE r.id = ?`)
    .bind(id)
    .first<CommonsResourceRow>();
}

export async function getCoreResource(circleId: number, coreKey: string): Promise<CommonsResourceRow | null> {
  return env.DB.prepare(`${COMMONS_SELECT} WHERE r.circle_id = ? AND r.core_key = ?`)
    .bind(circleId, coreKey)
    .first<CommonsResourceRow>();
}

export async function addCommonsResource(input: {
  circleId: number;
  title: string;
  kind: "document" | "link";
  url: string;
  summary: string;
  body: string;
  tags: string;
  status: "pending" | "approved";
  updateOfId?: number | null;
  source?: "member" | "meeting_notes";
  createdBy: number;
  parentId?: number | null;
  isFolder?: boolean;
  visibility?: "circle" | "stewards" | "public";
}): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO commons_resources
       (circle_id, title, kind, url, summary, body, tags, status, update_of_id, source, created_by,
        parent_id, is_folder, visibility)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  )
    .bind(
      input.circleId,
      input.title,
      input.kind,
      input.url,
      input.summary,
      input.body,
      input.tags,
      input.status,
      input.updateOfId ?? null,
      input.source ?? "member",
      input.createdBy,
      input.parentId ?? null,
      input.isFolder ? 1 : 0,
      input.isFolder ? "circle" : (input.visibility ?? "circle"),
    )
    .first<{ id: number }>();
  if (!row) throw new Error("Could not add resource");
  return row.id;
}

export async function updateCommonsResource(
  id: number,
  input: {
    title: string;
    url: string;
    summary: string;
    body: string;
    tags: string;
    parentId: number | null;
    visibility: "circle" | "stewards" | "public";
  },
): Promise<void> {
  await env.DB.prepare(
    `UPDATE commons_resources
     SET title = ?, url = ?, summary = ?, body = ?, tags = ?, parent_id = ?,
         visibility = CASE WHEN is_folder = 1 THEN 'circle' ELSE ? END, updated_at = ?
     WHERE id = ?`,
  )
    .bind(input.title, input.url, input.summary, input.body, input.tags, input.parentId, input.visibility, nowIso(), id)
    .run();
}

/** Delete a resource. Built-in resources can never be deleted. */
export async function deleteCommonsResource(id: number): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT core_key FROM commons_resources WHERE id = ?`)
    .bind(id)
    .first<{ core_key: string | null }>();
  if (!row || row.core_key) return false;
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM commons_file_chunks WHERE resource_id = ?`).bind(id),
    env.DB.prepare(`DELETE FROM commons_files WHERE resource_id = ?`).bind(id),
    env.DB.prepare(`DELETE FROM commons_resources WHERE id = ? AND core_key IS NULL`).bind(id),
  ]);
  return true;
}

/**
 * Approve or decline a pending item. An approved suggested update is added to the
 * end of the resource it updates, and the suggestion is marked "merged".
 */
export async function reviewCommonsResource(
  id: number,
  decision: "approved" | "declined",
  reviewerId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await getCommonsResource(id);
  if (!row) return { ok: false, error: "That item no longer exists." };
  if (row.status !== "pending") return { ok: false, error: "That item was already reviewed." };
  const now = nowIso();

  if (decision === "approved" && row.update_of_id) {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE commons_resources
         SET body = CASE WHEN body = '' THEN ? ELSE body || char(10) || char(10) || ? END,
             updated_at = ?
         WHERE id = ?`,
      ).bind(row.body, row.body, now, row.update_of_id),
      env.DB.prepare(
        `UPDATE commons_resources SET status = 'merged', reviewed_by = ?, reviewed_at = ? WHERE id = ?`,
      ).bind(reviewerId, now, id),
    ]);
  } else {
    await env.DB.prepare(
      `UPDATE commons_resources SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`,
    )
      .bind(decision, reviewerId, now, id)
      .run();
  }

  await logActivity({
    actorId: reviewerId,
    action: decision === "approved" ? "commons.approved" : "commons.declined",
    subjectType: "commons_resource",
    subjectId: String(id),
    detail: `${row.title}`.slice(0, 200),
  });
  return { ok: true };
}

/** True when this suggestion is already pending, or its text is already in the target. */
export async function commonsSuggestionExists(input: {
  circleId: number;
  updateOfId: number | null;
  title: string;
  body: string;
}): Promise<boolean> {
  if (input.updateOfId) {
    const row = await env.DB.prepare(
      `SELECT 1 AS ok FROM commons_resources
       WHERE (id = ? AND instr(lower(body), lower(?)) > 0)
          OR (update_of_id = ? AND status IN ('pending', 'merged', 'declined') AND lower(body) = lower(?))
       LIMIT 1`,
    )
      .bind(input.updateOfId, input.body, input.updateOfId, input.body)
      .first<{ ok: number }>();
    return !!row;
  }
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM commons_resources
     WHERE circle_id = ? AND update_of_id IS NULL AND lower(title) = lower(?)
     LIMIT 1`,
  )
    .bind(input.circleId, input.title)
    .first<{ ok: number }>();
  return !!row;
}

export const COMMONS_CHUNK_BYTES = 900_000;

/** Store an uploaded file for a resource, split into chunks under the row size limit. */
export async function addCommonsFile(input: {
  resourceId: number;
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}): Promise<void> {
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < input.bytes.length; i += COMMONS_CHUNK_BYTES) {
    chunks.push(input.bytes.subarray(i, i + COMMONS_CHUNK_BYTES));
  }
  await env.DB.prepare(
    `INSERT INTO commons_files (resource_id, file_name, content_type, size_bytes, chunk_count)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(input.resourceId, input.fileName, input.contentType, input.bytes.length, chunks.length)
    .run();
  for (let seq = 0; seq < chunks.length; seq++) {
    await env.DB.prepare(
      `INSERT INTO commons_file_chunks (resource_id, seq, data) VALUES (?, ?, ?)`,
    )
      .bind(input.resourceId, seq, chunks[seq])
      .run();
  }
}

/** Read back a stored file (details + bytes), or null if there isn't one. */
export async function getCommonsFile(resourceId: number): Promise<
  { fileName: string; contentType: string; bytes: Uint8Array } | null
> {
  const meta = await env.DB.prepare(
    `SELECT file_name, content_type, size_bytes, chunk_count FROM commons_files WHERE resource_id = ?`,
  )
    .bind(resourceId)
    .first<{ file_name: string; content_type: string; size_bytes: number; chunk_count: number }>();
  if (!meta) return null;
  const out = new Uint8Array(meta.size_bytes);
  let offset = 0;
  for (let seq = 0; seq < meta.chunk_count; seq++) {
    const row = await env.DB.prepare(
      `SELECT data FROM commons_file_chunks WHERE resource_id = ? AND seq = ?`,
    )
      .bind(resourceId, seq)
      .first<{ data: ArrayBuffer | number[] }>();
    if (!row) return null;
    const part = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : Uint8Array.from(row.data);
    out.set(part, offset);
    offset += part.length;
  }
  return { fileName: meta.file_name, contentType: meta.content_type, bytes: out };
}

// ---------------------------------------------------------------------------------------------
// Roadmap Phase 6b (6.6): comments on Commons resources, with @mentions (Q6.7–Q6.10).
// Who may comment or delete is checked in the API route (src/pages/api/commons/comments.ts).

export type CommonsCommentRow = {
  id: number;
  resource_id: number;
  user_id: number | null;
  author_name: string;
  author_avatar: string;
  body: string;
  created_at: string;
  /** JSON list of { id, name } for the stewards this comment mentions. */
  mentions: string;
};

export type MentionableSteward = { id: number; name: string };

/** Every active steward, for the @mention picker (any steward can be mentioned, Q6.8). No emails. */
export async function listMentionableStewards(): Promise<MentionableSteward[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id, p.display_name AS name
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND TRIM(COALESCE(p.display_name, '')) <> ''
     ORDER BY p.display_name COLLATE NOCASE ASC`,
  ).all<MentionableSteward>();
  return results;
}

/** A resource's comments, oldest first, with the names of the stewards each one mentions. */
export async function listCommonsComments(resourceId: number): Promise<CommonsCommentRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.resource_id, c.user_id,
            COALESCE(NULLIF(p.display_name, ''), 'Former steward') AS author_name,
            COALESCE(p.avatar_url, '') AS author_avatar,
            c.body, c.created_at,
            COALESCE((SELECT json_group_array(json_object('id', m.user_id, 'name', mp.display_name))
                      FROM commons_comment_mentions m
                      JOIN profiles mp ON mp.user_id = m.user_id
                      WHERE m.comment_id = c.id), '[]') AS mentions
     FROM commons_comments c
     LEFT JOIN profiles p ON p.user_id = c.user_id
     WHERE c.resource_id = ?
     ORDER BY c.created_at ASC, c.id ASC
     LIMIT 500`,
  )
    .bind(resourceId)
    .all<CommonsCommentRow>();
  return results;
}

export async function getCommonsComment(id: number): Promise<{ id: number; resource_id: number; user_id: number | null } | null> {
  return env.DB.prepare(`SELECT id, resource_id, user_id FROM commons_comments WHERE id = ?`)
    .bind(id)
    .first<{ id: number; resource_id: number; user_id: number | null }>();
}

/**
 * Active stewards among these ids, with their display name, whether they're a site admin and their
 * membership of one circle ("member", "lead" or null). Used to keep only real @mentions and to
 * decide whether a mentioned person can open the resource.
 */
export async function getMentionTargets(
  ids: number[],
  circleId: number,
): Promise<{ id: number; name: string; is_admin: number; role: "member" | "lead" | null }[]> {
  if (ids.length === 0) return [];
  const { results } = await env.DB.prepare(
    `SELECT u.id, p.display_name AS name,
            EXISTS (SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id
                    WHERE ur.user_id = u.id AND ro.name = 'admin') AS is_admin,
            (SELECT ${CIRCLE_MEMBERSHIP_SQL.replace("ra.user_id = ?", "ra.user_id = u.id")}
             FROM circles c LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = u.id
             WHERE c.id = ?1) AS role
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'active' AND u.id IN (SELECT value FROM json_each(?2))`,
  )
    .bind(circleId, JSON.stringify(ids))
    .all<{ id: number; name: string; is_admin: number; role: "member" | "lead" | null }>();
  return results;
}

/**
 * Add a comment, record who it mentions and send each mentioned steward a notice (not the author).
 * A mentioned steward who can't open the resource gets a notice that says so, without its title (Q6.8).
 */
export async function addCommonsComment(input: {
  resource: Pick<CommonsResourceRow, "id" | "title" | "circle_id" | "circle_name" | "circle_slug">;
  author: { id: number; name: string };
  body: string;
  mentions: { id: number; canSee: boolean }[];
}): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO commons_comments (resource_id, user_id, body) VALUES (?, ?, ?) RETURNING id`,
  )
    .bind(input.resource.id, input.author.id, input.body)
    .first<{ id: number }>();
  if (!row) throw new Error("Insert returned no row");
  const others = input.mentions.filter((m) => m.id !== input.author.id);
  if (input.mentions.length) {
    await env.DB.batch(
      input.mentions.map((m) =>
        env.DB.prepare(`INSERT OR IGNORE INTO commons_comment_mentions (comment_id, user_id) VALUES (?, ?)`).bind(row.id, m.id),
      ),
    );
  }
  const r = input.resource;
  const seeing = others.filter((m) => m.canSee).map((m) => m.id);
  const blind = others.filter((m) => !m.canSee).map((m) => m.id);
  await addNotifications(seeing, {
    kind: "mention",
    eventId: null,
    message: `${input.author.name} mentioned you in a comment on “${r.title}” (${r.circle_name}).`,
    href: `/stewards/commons/${r.id}#comment-${row.id}`,
  });
  await addNotifications(blind, {
    kind: "mention",
    eventId: null,
    message: `${input.author.name} mentioned you in a comment on a ${r.circle_name} resource you can't open. Ask a ${r.circle_name} member if you need to see it.`,
    href: `/stewards/circles/${r.circle_slug}`,
  });
  await logActivity({
    actorId: input.author.id,
    action: "commons.commented",
    subjectType: "commons_resource",
    subjectId: String(r.id),
    detail: r.title.slice(0, 200),
  });
  return row.id;
}

export async function deleteCommonsComment(input: { id: number; resourceId: number; title: string; actorId: number }): Promise<void> {
  await env.DB.prepare(`DELETE FROM commons_comments WHERE id = ?`).bind(input.id).run();
  await logActivity({
    actorId: input.actorId,
    action: "commons.comment_deleted",
    subjectType: "commons_resource",
    subjectId: String(input.resourceId),
    detail: input.title.slice(0, 200),
  });
}


// ---------------------------------------------------------------------------------------------
// Roadmap Phase 7: meeting notes made from events (Q7.1–Q7.4, Q4.8).

/** Notes are made for meetings that started at most this long ago (older events are left alone). */
const NOTES_LOOKBACK_MS = 14 * 86400000;

/** Pick the circle's template for a meeting type (or the standard text, for pods). */
async function notesTemplateFor(circleId: number | null, type: MeetingType): Promise<string> {
  if (!circleId) return standardTemplate(type);
  const templates = circleTemplates(await listMeetingTemplates(circleId));
  const html = templates.find((t) => t.kind === type)?.html ?? standardTemplate(type);
  // The circle's current Agenda goes in the notes' Agenda section (Q7.2, Phase 8).
  return fillAgendaSection(html, sortByPriority(await openAgendaTitles(circleId)).map((a) => a.title));
}

async function goingNames(eventId: number): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT COALESCE(NULLIF(p.display_name, ''), u.email) AS display_name
     FROM event_rsvps r JOIN users u ON u.id = r.user_id LEFT JOIN profiles p ON p.user_id = u.id
     WHERE r.event_id = ? AND r.status = 'going'
     ORDER BY display_name COLLATE NOCASE LIMIT 60`,
  )
    .bind(eventId)
    .all<{ display_name: string }>();
  return results.map((r) => r.display_name);
}

/**
 * Make notes for every circle or pod meeting that has started (Q7.1 / Q4.8: on the day, when the
 * meeting starts) and doesn't have notes yet. Safe to call on any page load: each event gets one
 * set of notes at most (unique index). Paused, cancelled and unapproved events get none.
 */
export async function ensureDueMeetingNotes(now = new Date()): Promise<number> {
  try {
    const nowS = now.toISOString().replace(/\.\d{3}Z$/, "Z");
    const since = new Date(now.getTime() - NOTES_LOOKBACK_MS).toISOString().replace(/\.\d{3}Z$/, "Z");
    const { results } = await env.DB.prepare(
      `SELECT e.id, e.title, e.starts_at, e.ends_at, e.time_zone, e.location, e.visibility, e.event_type, e.sub_label,
              e.circle_id, e.pod_id
       FROM events e
       WHERE e.starts_at <= ?1 AND e.starts_at > ?2
         AND e.status = 'approved' AND e.paused_at IS NULL AND e.cancelled_at IS NULL
         AND (e.circle_id IS NOT NULL OR e.pod_id IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM meeting_notes mn WHERE mn.event_id = e.id)
       ORDER BY e.starts_at ASC LIMIT 25`,
    )
      .bind(nowS, since)
      .all<{
        id: number; title: string; starts_at: string; ends_at: string | null; time_zone: string | null; location: string;
        visibility: string; event_type: MeetingType; sub_label: string; circle_id: number | null; pod_id: number | null;
      }>();
    let made = 0;
    for (const e of results) {
      // Pod meetings use the Loose template (Q7.4); circle meetings the circle's template for the type.
      const type: MeetingType = e.circle_id ? e.event_type : "loose";
      const html = buildMeetingNotesHtml(
        {
          title: e.title,
          when: formatEventWhen(e),
          typeLabel: MEETING_TYPE_LABELS[e.event_type] ?? "Meeting",
          subLabel: eventSubLabel(e.sub_label),
          location: e.location,
          going: await goingNames(e.id),
        },
        await notesTemplateFor(e.circle_id, type),
      );
      const res = await env.DB.prepare(
        `INSERT OR IGNORE INTO meeting_notes
           (event_id, circle_id, pod_id, title, meeting_date, meeting_type, visibility, body_html, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          e.id,
          e.circle_id,
          e.circle_id ? null : e.pod_id,
          e.title,
          // The meeting's date in its own zone (time zones, 2026-12-21).
          utcToZonedWallTime(e.starts_at, safeTimeZone(e.time_zone)).slice(0, 10) || e.starts_at.slice(0, 10),
          type,
          notesVisibilityFor(e.visibility),
          cleanRichText(html),
          nowS,
          nowS,
        )
        .run();
      made += res.meta.changes ?? 0;
    }
    return made;
  } catch {
    // Never break a page because notes couldn't be made (e.g. before the migration runs).
    return 0;
  }
}

export type MeetingNoteRow = {
  id: number;
  event_id: number | null;
  circle_id: number | null;
  pod_id: number | null;
  title: string;
  meeting_date: string;
  meeting_type: MeetingType;
  /** While the event exists, its audience decides (7.3); otherwise the stored copy. */
  visibility: NotesVisibility;
  body_html: string;
  updated_at: string;
  updated_by: number | null;
  updated_by_name: string | null;
  created_by: number | null;
  circle_name: string | null;
  circle_slug: string | null;
  pod_name: string | null;
  pod_created_by: number | null;
  event_starts_at: string | null;
  event_ends_at: string | null;
};

const NOTES_SELECT = `
  SELECT mn.id, mn.event_id, mn.circle_id, mn.pod_id, mn.title, mn.meeting_date, mn.meeting_type,
         CASE WHEN e.id IS NULL THEN mn.visibility WHEN e.visibility = 'circle' THEN 'circle' ELSE 'stewards' END
           AS visibility,
         mn.body_html, mn.updated_at, mn.updated_by, mn.created_by,
         CASE WHEN mn.updated_by IS NULL THEN NULL ELSE COALESCE(NULLIF(up.display_name, ''), uu.email) END
           AS updated_by_name,
         c.name AS circle_name, c.slug AS circle_slug, pd.name AS pod_name, pd.created_by AS pod_created_by,
         e.starts_at AS event_starts_at, e.ends_at AS event_ends_at
  FROM meeting_notes mn
  LEFT JOIN events e ON e.id = mn.event_id
  LEFT JOIN circles c ON c.id = mn.circle_id
  LEFT JOIN pods pd ON pd.id = mn.pod_id
  LEFT JOIN users uu ON uu.id = mn.updated_by
  LEFT JOIN profiles up ON up.user_id = mn.updated_by`;

export async function getMeetingNote(id: number): Promise<MeetingNoteRow | null> {
  try {
    return (await env.DB.prepare(`${NOTES_SELECT} WHERE mn.id = ?`).bind(id).first<MeetingNoteRow>()) ?? null;
  } catch {
    return null;
  }
}

/** A circle's notes, newest meeting first (7.5). */
export async function listCircleMeetingNotes(circleId: number): Promise<MeetingNoteRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${NOTES_SELECT} WHERE mn.circle_id = ? ORDER BY mn.meeting_date DESC, mn.id DESC LIMIT 300`,
    )
      .bind(circleId)
      .all<MeetingNoteRow>();
    return results;
  } catch {
    return [];
  }
}

/** Notes for each pod (Q7.4), newest first, keyed by pod id. */
export async function listPodMeetingNotes(podIds: number[]): Promise<Map<number, MeetingNoteRow[]>> {
  const out = new Map<number, MeetingNoteRow[]>();
  if (podIds.length === 0) return out;
  try {
    const { results } = await env.DB.prepare(
      `${NOTES_SELECT} WHERE mn.pod_id IN (${podIds.map(() => "?").join(",")})
       ORDER BY mn.meeting_date DESC, mn.id DESC`,
    )
      .bind(...podIds)
      .all<MeetingNoteRow>();
    for (const r of results) out.set(r.pod_id!, [...(out.get(r.pod_id!) ?? []), r]);
  } catch {
    // Before the migration: no notes yet.
  }
  return out;
}

/** The notes made from each of these events, keyed by event id (links from events, 7.1). */
export async function meetingNoteIdsForEvents(eventIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (eventIds.length === 0) return out;
  try {
    for (let i = 0; i < eventIds.length; i += 90) {
      const chunk = eventIds.slice(i, i + 90);
      const { results } = await env.DB.prepare(
        `SELECT id, event_id FROM meeting_notes WHERE event_id IN (${chunk.map(() => "?").join(",")})`,
      )
        .bind(...chunk)
        .all<{ id: number; event_id: number }>();
      for (const r of results) out.set(r.event_id, r.id);
    }
  } catch {
    // Before the migration: no notes yet.
  }
  return out;
}

/**
 * Who may do what with a set of notes (Q7.3, Q7.4, 7.3):
 * - edit: site admins, and members of the circle (any member; the Secretary leads as scribe), or
 *   for pod notes the pod's members and starter;
 * - see: everyone who can edit, plus every steward when the notes are for all stewards;
 * - save as a template: the circle's named roles and admins (as for templates themselves).
 */
export async function meetingNoteAccess(
  note: Pick<MeetingNoteRow, "circle_id" | "pod_id" | "pod_created_by" | "visibility">,
  viewer: { id: number; isAdmin: boolean },
): Promise<{ canView: boolean; canEdit: boolean; canSaveTemplate: boolean }> {
  if (viewer.isAdmin) return { canView: true, canEdit: true, canSaveTemplate: !!note.circle_id };
  let member = false;
  let named = false;
  if (note.circle_id) {
    const role = await getCircleRole(note.circle_id, viewer.id);
    member = role !== null;
    named = role === "lead";
  } else if (note.pod_id) {
    member = note.pod_created_by === viewer.id || (await isPodMember(note.pod_id, viewer.id));
  }
  return { canView: member || note.visibility === "stewards", canEdit: member, canSaveTemplate: named };
}

/**
 * Save edits to notes (7.4: saves automatically). If someone else saved since this person's copy
 * was loaded (baseUpdatedAt differs), nothing is saved and the newer version is returned, so two
 * people writing at once don't wipe each other's work. The html must already be cleaned.
 */
export async function saveMeetingNote(input: {
  id: number;
  html: string;
  actorId: number;
  baseUpdatedAt: string | null;
}): Promise<
  | { ok: true; updated_at: string }
  | { ok: false; conflict: { body_html: string; updated_at: string; updated_by_name: string | null } }
> {
  const now = nowIso();
  const res = await env.DB.prepare(
    `UPDATE meeting_notes SET body_html = ?1, updated_by = ?2, updated_at = ?3
     WHERE id = ?4 AND (?5 IS NULL OR updated_at = ?5 OR updated_by = ?2)`,
  )
    .bind(input.html, input.actorId, now, input.id, input.baseUpdatedAt)
    .run();
  if (res.meta.changes) return { ok: true, updated_at: now };
  const latest = await getMeetingNote(input.id);
  return {
    ok: false,
    conflict: {
      body_html: latest?.body_html ?? "",
      updated_at: latest?.updated_at ?? "",
      updated_by_name: latest?.updated_by_name ?? null,
    },
  };
}

/**
 * Notes for a meeting that wasn't scheduled as an event (7.5's +), from the circle's template for
 * the chosen type (pods: the Loose template). Access is checked in the API route.
 */
export async function createUnscheduledMeetingNote(input: {
  circleId: number | null;
  podId: number | null;
  title: string;
  date: string;
  type: MeetingType;
  visibility: NotesVisibility;
  actorId: number;
}): Promise<number> {
  const type: MeetingType = input.circleId ? input.type : "loose";
  const html = buildMeetingNotesHtml(
    { title: input.title, when: input.date, typeLabel: MEETING_TYPE_LABELS[type], going: [] },
    await notesTemplateFor(input.circleId, type),
  ).replace(/<li><strong>Going:<\/strong> No RSVPs yet<\/li>/, "<li><strong>Who came:</strong> </li>");
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO meeting_notes
       (circle_id, pod_id, title, meeting_date, meeting_type, visibility, body_html, created_by, updated_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(
      input.circleId,
      input.circleId ? null : input.podId,
      input.title,
      input.date,
      type,
      input.visibility,
      cleanRichText(html),
      input.actorId,
      input.actorId,
      now,
      now,
    )
    .first<{ id: number }>();
  const id = row!.id;
  await logActivity({
    actorId: input.actorId,
    action: "meeting_notes.create",
    subjectType: "meeting_notes",
    subjectId: String(id),
    detail: `${input.title} (${input.date})`,
  });
  return id;
}

/** Plain text of a circle's notes, for the "From meeting notes" scan (7.7). */
export async function circleMeetingNotesText(circleId: number): Promise<string[]> {
  return (await listCircleMeetingNotes(circleId)).map((n) => richTextToPlain(n.body_html));
}

// ---------------------------------------------------------------------------------------------
// Roadmap Phase 8a: Agenda (8.1) and revisit reminders (8.4). Decisions are above (circle_decisions).

export type AgendaItemRow = {
  id: number;
  circle_id: number;
  title: string;
  details: string;
  important: number;
  urgent: number;
  status: "suggested" | "open" | "decided" | "declined" | "closed";
  source: "manual" | "notes" | "revisit";
  meeting_note_id: number | null;
  meeting_note_title: string | null;
  meeting_note_date: string | null;
  /** The circle whose Agenda this is (for links from another circle's notes, 8.6). */
  circle_slug: string;
  circle_name: string;
  /** Set when another circle's meeting suggested this topic (8.6, Q8.7): shown "From <circle>". */
  from_circle_id: number | null;
  from_circle_name: string | null;
  from_circle_slug: string | null;
  revisit_of_decision_id: number | null;
  decision_id: number | null;
  submitted_by: number | null;
  submitted_by_name: string | null;
  reviewed_by_name: string | null;
  created_at: string;
  updated_at: string;
};

const AGENDA_SELECT = `
  SELECT ai.id, ai.circle_id, ai.title, ai.details, ai.important, ai.urgent, ai.status, ai.source,
         ai.meeting_note_id, mn.title AS meeting_note_title, mn.meeting_date AS meeting_note_date,
         oc.slug AS circle_slug, oc.name AS circle_name,
         ai.from_circle_id, fc.name AS from_circle_name, fc.slug AS from_circle_slug,
         ai.revisit_of_decision_id, ai.decision_id, ai.submitted_by,
         CASE WHEN ai.submitted_by IS NULL THEN NULL ELSE COALESCE(NULLIF(sp.display_name, ''), su.email) END AS submitted_by_name,
         CASE WHEN ai.reviewed_by IS NULL THEN NULL ELSE COALESCE(NULLIF(rp.display_name, ''), ru.email) END AS reviewed_by_name,
         ai.created_at, ai.updated_at
  FROM agenda_items ai
  JOIN circles oc ON oc.id = ai.circle_id
  LEFT JOIN circles fc ON fc.id = ai.from_circle_id
  LEFT JOIN meeting_notes mn ON mn.id = ai.meeting_note_id
  LEFT JOIN users su ON su.id = ai.submitted_by
  LEFT JOIN profiles sp ON sp.user_id = ai.submitted_by
  LEFT JOIN users ru ON ru.id = ai.reviewed_by
  LEFT JOIN profiles rp ON rp.user_id = ai.reviewed_by`;

/** Every Agenda item of a circle (all statuses); pages decide what to show to whom. */
export async function listAgendaItems(circleId: number): Promise<AgendaItemRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `${AGENDA_SELECT} WHERE ai.circle_id = ? ORDER BY ai.created_at ASC, ai.id ASC LIMIT 500`,
    )
      .bind(circleId)
      .all<AgendaItemRow>();
    return results;
  } catch {
    return [];
  }
}

export async function getAgendaItem(id: number): Promise<AgendaItemRow | null> {
  try {
    return (await env.DB.prepare(`${AGENDA_SELECT} WHERE ai.id = ?`).bind(id).first<AgendaItemRow>()) ?? null;
  } catch {
    return null;
  }
}

/** Agenda items added from one meeting's notes (shown on the notes, 8.1). */
export async function listAgendaItemsForMeetingNote(noteId: number): Promise<AgendaItemRow[]> {
  try {
    const { results } = await env.DB.prepare(`${AGENDA_SELECT} WHERE ai.meeting_note_id = ? ORDER BY ai.id`)
      .bind(noteId)
      .all<AgendaItemRow>();
    return results;
  } catch {
    return [];
  }
}

/** User ids of a circle's named roles (Leader, Delegate, Facilitator, Secretary). */
export async function circleNamedRoleUserIds(circleId: number): Promise<number[]> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT user_id FROM circle_role_assignments WHERE circle_id = ?`,
  )
    .bind(circleId)
    .all<{ user_id: number }>();
  return results.map((r) => r.user_id);
}

/**
 * Add an Agenda item. status "open" for named roles and admins, "suggested" for plain members
 * (Q8.1; decided in the API route). A suggestion sends the circle's named roles a notice.
 */
export async function addAgendaItem(input: {
  circleId: number;
  circleSlug: string;
  title: string;
  details: string;
  important: boolean;
  urgent: boolean;
  status: "open" | "suggested";
  source: "manual" | "notes";
  meetingNoteId: number | null;
  actorId: number;
  actorName: string;
  /** Another circle's meeting suggested this (8.6, Q8.7); it always arrives as a suggestion. */
  fromCircle?: { id: number; name: string } | null;
}): Promise<number> {
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO agenda_items
       (circle_id, title, details, important, urgent, status, source, meeting_note_id, submitted_by,
        reviewed_by, reviewed_at, created_at, updated_at, from_circle_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(
      input.circleId,
      input.title,
      input.details,
      input.important ? 1 : 0,
      input.urgent ? 1 : 0,
      input.status,
      input.source,
      input.meetingNoteId,
      input.actorId,
      input.status === "open" ? input.actorId : null,
      input.status === "open" ? now : null,
      now,
      now,
      input.fromCircle?.id ?? null,
    )
    .first<{ id: number }>();
  const id = row!.id;
  if (input.status === "suggested") {
    const who = (await circleNamedRoleUserIds(input.circleId)).filter((u) => u !== input.actorId);
    await addNotifications(who, {
      kind: "agenda_suggested",
      eventId: null,
      message: input.fromCircle
        ? `${input.fromCircle.name} suggests a topic for your agenda: ${input.title}`
        : `${input.actorName} suggested an agenda item: ${input.title}`,
      href: agendaHref(input.circleSlug, id),
    });
  }
  await logActivity({
    actorId: input.actorId,
    action: input.status === "open" ? "agenda.add" : "agenda.suggest",
    subjectType: "agenda_item",
    subjectId: String(id),
    detail: input.title,
  });
  return id;
}

/**
 * Change an Agenda item (named roles and admins; checked in the API route):
 * approve / decline a suggestion, close (take off the agenda), reopen, or edit its text and priority.
 */
export async function changeAgendaItem(input: {
  item: AgendaItemRow;
  action: "approve" | "decline" | "close" | "reopen" | "edit";
  actorId: number;
  circleSlug: string;
  title?: string;
  details?: string;
  important?: boolean;
  urgent?: boolean;
}): Promise<void> {
  const now = nowIso();
  const it = input.item;
  if (input.action === "edit") {
    await env.DB.prepare(
      `UPDATE agenda_items SET title = ?, details = ?, important = ?, urgent = ?, updated_at = ? WHERE id = ?`,
    )
      .bind(
        input.title ?? it.title,
        input.details ?? it.details,
        (input.important ?? !!it.important) ? 1 : 0,
        (input.urgent ?? !!it.urgent) ? 1 : 0,
        now,
        it.id,
      )
      .run();
  } else {
    const status =
      input.action === "approve" || input.action === "reopen" ? "open" : input.action === "decline" ? "declined" : "closed";
    await env.DB.prepare(
      `UPDATE agenda_items SET status = ?1, updated_at = ?2,
              reviewed_by = CASE WHEN ?3 THEN ?4 ELSE reviewed_by END,
              reviewed_at = CASE WHEN ?3 THEN ?2 ELSE reviewed_at END
       WHERE id = ?5`,
    )
      .bind(status, now, input.action === "approve" || input.action === "decline" ? 1 : 0, input.actorId, it.id)
      .run();
    if ((input.action === "approve" || input.action === "decline") && it.submitted_by && it.submitted_by !== input.actorId) {
      await addNotifications([it.submitted_by], {
        kind: input.action === "approve" ? "agenda_approved" : "agenda_declined",
        eventId: null,
        message:
          input.action === "approve"
            ? `Your agenda suggestion is now on the agenda: ${it.title}`
            : `Your agenda suggestion wasn't added this time: ${it.title}`,
        href: agendaHref(input.circleSlug, it.id),
      });
    }
  }
  await logActivity({
    actorId: input.actorId,
    action: `agenda.${input.action}`,
    subjectType: "agenda_item",
    subjectId: String(it.id),
    detail: input.title ?? it.title,
  });
}

/** Open Agenda items for new meeting notes (Q7.2), highest priority first. */
export async function openAgendaTitles(circleId: number): Promise<{ title: string; important: number; urgent: number; created_at: string; id: number }[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, title, important, urgent, created_at FROM agenda_items
       WHERE circle_id = ? AND status = 'open'
       ORDER BY important DESC, urgent DESC, created_at ASC, id ASC LIMIT 40`,
    )
      .bind(circleId)
      .all<{ id: number; title: string; important: number; urgent: number; created_at: string }>();
    return results;
  } catch {
    return [];
  }
}

/**
 * Revisit reminders (8.4, Q8.2): when a decision's revisit date arrives, put it back on its
 * circle's Agenda (once) and send the circle's named roles a notice. Safe on any page load.
 */
export async function ensureDueRevisits(now = new Date()): Promise<number> {
  try {
    const today = now.toISOString().slice(0, 10);
    const { results } = await env.DB.prepare(
      `SELECT cd.id, cd.circle_id, cd.title, cd.detail, cd.decided_at, c.slug AS circle_slug
       FROM circle_decisions cd JOIN circles c ON c.id = cd.circle_id
       WHERE cd.revisit_on IS NOT NULL AND cd.revisit_on <= ? AND cd.revisit_queued_at IS NULL
       ORDER BY cd.revisit_on ASC LIMIT 25`,
    )
      .bind(today)
      .all<{ id: number; circle_id: number; title: string; detail: string; decided_at: string; circle_slug: string }>();
    let made = 0;
    for (const d of results) {
      const nowS = nowIso();
      // Claim it first so two page loads at once can't both add it.
      const claim = await env.DB.prepare(
        `UPDATE circle_decisions SET revisit_queued_at = ? WHERE id = ? AND revisit_queued_at IS NULL`,
      )
        .bind(nowS, d.id)
        .run();
      if (!claim.meta.changes) continue;
      const title = `Revisit: ${d.title}`.slice(0, 200);
      const row = await env.DB.prepare(
        `INSERT INTO agenda_items
           (circle_id, title, details, important, urgent, status, source, revisit_of_decision_id, created_at, updated_at)
         VALUES (?, ?, ?, 1, 0, 'open', 'revisit', ?, ?, ?) RETURNING id`,
      )
        .bind(d.circle_id, title, `Decided ${d.decided_at.slice(0, 10)}. Time to check it still works.`, d.id, nowS, nowS)
        .first<{ id: number }>();
      const who = await circleNamedRoleUserIds(d.circle_id);
      if (who.length) {
        await env.DB.batch(
          who.map((uid) =>
            env.DB.prepare(
              `INSERT OR IGNORE INTO notifications (user_id, kind, event_id, message, href, dedupe_key)
               VALUES (?, 'decision_revisit', NULL, ?, ?, ?)`,
            ).bind(uid, `Time to revisit a decision: ${d.title}`.slice(0, 300), agendaHref(d.circle_slug, row!.id), `revisit:${d.id}`),
          ),
        );
      }
      made++;
    }
    return made;
  } catch {
    // Never break a page (e.g. before migration 0042).
    return 0;
  }
}

/** A circle's id, slug and name (for links and notices). */
export async function getCircleBasics(circleId: number): Promise<{ id: number; slug: string; name: string } | null> {
  return (
    (await env.DB.prepare(`SELECT id, slug, name FROM circles WHERE id = ?`)
      .bind(circleId)
      .first<{ id: number; slug: string; name: string }>()) ?? null
  );
}

// ---------------------------------------------------------------------------------------------
// Roadmap Phase 8b: polls in meeting notes (8.5; Q8.3, Q8.4, Q8.6, Q8.8).
// Who may add, answer and see a poll is decided in src/lib/polls.ts and the API route.

export type PollKind = "single" | "multiple" | "text";
export type PollAudience = "members" | "roles" | "people" | "stewards";

export type PollRow = {
  id: number;
  circle_id: number;
  circle_slug: string;
  circle_name: string;
  meeting_note_id: number | null;
  meeting_note_title: string | null;
  question: string;
  details: string;
  kind: PollKind;
  anonymous: number;
  audience: PollAudience;
  status: "open" | "closed";
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  closed_at: string | null;
  recipient_count: number;
  responder_count: number;
};

export type PollOptionResult = { id: number; label: string; count: number; names: string[] };
export type PollResults = {
  responders: number;
  options: PollOptionResult[];
  /** Free text answers; name is null when the poll is anonymous. */
  texts: { answer: string; name: string | null }[];
};

const POLL_SELECT = `
  SELECT p.id, p.circle_id, c.slug AS circle_slug, c.name AS circle_name,
         p.meeting_note_id, mn.title AS meeting_note_title,
         p.question, p.details, p.kind, p.anonymous, p.audience, p.status, p.created_by,
         CASE WHEN p.created_by IS NULL THEN NULL ELSE COALESCE(NULLIF(cp.display_name, ''), cu.email) END AS created_by_name,
         p.created_at, p.closed_at,
         (SELECT COUNT(*) FROM poll_recipients pr WHERE pr.poll_id = p.id) AS recipient_count,
         (SELECT COUNT(DISTINCT r.user_id) FROM poll_responses r WHERE r.poll_id = p.id) AS responder_count
  FROM polls p
  JOIN circles c ON c.id = p.circle_id
  LEFT JOIN meeting_notes mn ON mn.id = p.meeting_note_id
  LEFT JOIN users cu ON cu.id = p.created_by
  LEFT JOIN profiles cp ON cp.user_id = p.created_by`;

export async function getPoll(id: number): Promise<PollRow | null> {
  try {
    return (await env.DB.prepare(`${POLL_SELECT} WHERE p.id = ?`).bind(id).first<PollRow>()) ?? null;
  } catch {
    return null;
  }
}

/** Polls added in one meeting's notes, newest first. */
export async function listPollsForMeetingNote(noteId: number): Promise<PollRow[]> {
  try {
    const { results } = await env.DB.prepare(`${POLL_SELECT} WHERE p.meeting_note_id = ? ORDER BY p.created_at DESC, p.id DESC`)
      .bind(noteId)
      .all<PollRow>();
    return results;
  } catch {
    return [];
  }
}

export async function listPollOptions(pollId: number): Promise<{ id: number; label: string }[]> {
  const { results } = await env.DB.prepare(`SELECT id, label FROM poll_options WHERE poll_id = ? ORDER BY position, id`)
    .bind(pollId)
    .all<{ id: number; label: string }>();
  return results;
}

export async function isPollRecipient(pollId: number, userId: number): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT 1 AS ok FROM poll_recipients WHERE poll_id = ? AND user_id = ?`)
    .bind(pollId, userId)
    .first();
  return !!row;
}

/** This person's current answer, or null if they haven't answered. */
export async function getMyPollAnswer(pollId: number, userId: number): Promise<{ optionIds: number[]; text: string } | null> {
  const { results } = await env.DB.prepare(
    `SELECT option_id, text_answer FROM poll_responses WHERE poll_id = ? AND user_id = ? ORDER BY id`,
  )
    .bind(pollId, userId)
    .all<{ option_id: number | null; text_answer: string }>();
  if (results.length === 0) return null;
  return {
    optionIds: results.map((r) => r.option_id).filter((v): v is number => v !== null),
    text: results.find((r) => r.text_answer)?.text_answer ?? "",
  };
}

/** Totals for each option and the free text answers. Names only for named polls (Q8.3). */
export async function getPollResults(poll: Pick<PollRow, "id" | "anonymous">): Promise<PollResults> {
  const named = !poll.anonymous;
  const [opts, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT id, label FROM poll_options WHERE poll_id = ? ORDER BY position, id`).bind(poll.id),
    env.DB.prepare(
      `SELECT r.user_id, r.option_id, r.text_answer, COALESCE(NULLIF(pf.display_name, ''), 'A steward') AS name
       FROM poll_responses r LEFT JOIN profiles pf ON pf.user_id = r.user_id
       WHERE r.poll_id = ?
       ORDER BY ${named ? "r.id" : "r.text_answer COLLATE NOCASE"}`,
    ).bind(poll.id),
  ]);
  const options = (opts.results as { id: number; label: string }[]).map((o) => ({ ...o, count: 0, names: [] as string[] }));
  const byId = new Map(options.map((o) => [o.id, o]));
  const people = new Set<number>();
  const texts: PollResults["texts"] = [];
  for (const r of rows.results as { user_id: number; option_id: number | null; text_answer: string; name: string }[]) {
    people.add(r.user_id);
    const o = r.option_id !== null ? byId.get(r.option_id) : undefined;
    if (o) {
      o.count += 1;
      if (named) o.names.push(r.name);
    }
    if (r.text_answer) texts.push({ answer: r.text_answer, name: named ? r.name : null });
  }
  return { responders: people.size, options, texts };
}

/**
 * Add a poll and send it (Q8.4): works out who's asked, then in one step adds a bell notice for
 * each of them and, if the creator accepts messages, a message in each person's one-to-one
 * conversation with the creator (for those who accept messages). Returns the poll id and the
 * email addresses to send to (the API route sends the emails).
 */
export async function createPoll(input: {
  circleId: number;
  circleName: string;
  meetingNoteId: number | null;
  question: string;
  details: string;
  kind: PollKind;
  anonymous: boolean;
  audience: PollAudience;
  peopleIds: number[];
  options: string[];
  actorId: number;
  actorName: string;
  /** Full link to the poll's page; "{id}" is replaced with the new poll's id. */
  linkTemplate: string;
}): Promise<{ id: number; recipients: number; emails: { email: string; name: string }[] }> {
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO polls (circle_id, meeting_note_id, question, details, kind, anonymous, audience, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(
      input.circleId,
      input.meetingNoteId,
      input.question,
      input.details,
      input.kind,
      input.anonymous ? 1 : 0,
      input.audience,
      input.actorId,
      now,
    )
    .first<{ id: number }>();
  const id = row!.id;
  const link = input.linkTemplate.replace("{id}", String(id));
  const href = `/stewards/polls/${id}`;

  const stmts: D1PreparedStatement[] = [];
  if (input.kind !== "text") {
    input.options.forEach((label, i) =>
      stmts.push(env.DB.prepare(`INSERT INTO poll_options (poll_id, label, position) VALUES (?, ?, ?)`).bind(id, label, i)),
    );
  }
  const activeUser = `JOIN users u ON u.id = x.user_id AND u.status = 'active'`;
  if (input.audience === "members") {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO poll_recipients (poll_id, user_id)
         SELECT ?1, x.user_id FROM circle_members x ${activeUser} WHERE x.circle_id = ?2
         UNION
         SELECT ?1, x.user_id FROM circle_role_assignments x ${activeUser}
         JOIN circles c ON c.id = ?2 AND c.slug = '${CENTRAL_CIRCLE_SLUG}'
         WHERE x.role IN ('leader', 'delegate') AND x.circle_id <> c.id`,
      ).bind(id, input.circleId),
    );
  } else if (input.audience === "roles") {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO poll_recipients (poll_id, user_id)
         SELECT DISTINCT ?1, x.user_id FROM circle_role_assignments x ${activeUser}`,
      ).bind(id),
    );
  } else if (input.audience === "stewards") {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO poll_recipients (poll_id, user_id)
         SELECT ?1, u.id FROM users u LEFT JOIN profiles pf ON pf.user_id = u.id
         WHERE u.status = 'active' AND COALESCE(pf.profile_type, '') <> 'partner'`,
      ).bind(id),
    );
  } else {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO poll_recipients (poll_id, user_id)
         SELECT ?1, u.id FROM users u WHERE u.status = 'active' AND u.id IN (SELECT value FROM json_each(?2))`,
      ).bind(id, JSON.stringify(input.peopleIds.slice(0, 200))),
    );
  }

  // Bell notice for everyone asked (except the creator).
  const notice = `${input.actorName} asks for your input (${input.circleName}): ${input.question}`.slice(0, 300);
  stmts.push(
    env.DB.prepare(
      `INSERT INTO notifications (user_id, kind, event_id, message, href)
       SELECT r.user_id, 'poll', NULL, ?, ? FROM poll_recipients r WHERE r.poll_id = ? AND r.user_id <> ?`,
    ).bind(notice, href, id, input.actorId),
  );

  // On-site message in each one-to-one conversation with the creator (made if missing).
  if (await userCanMessage(input.actorId)) {
    const body = `${input.circleName} poll: ${input.question}\n\nPlease answer here: ${link}`.slice(0, 4000);
    const pairKey = `min(?1, r.user_id) || ':' || max(?1, r.user_id)`;
    const hasDm = `EXISTS (
      SELECT 1 FROM steward_thread_participants a
      JOIN steward_thread_participants b ON b.thread_id = a.thread_id AND b.user_id = r.user_id
      JOIN steward_threads g ON g.id = a.thread_id AND g.is_group = 0
      WHERE a.user_id = ?1 AND (SELECT COUNT(*) FROM steward_thread_participants n WHERE n.thread_id = a.thread_id) = 2)`;
    const accepts = `JOIN preferences pm ON pm.user_id = r.user_id AND pm.allow_messages = 1`;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO steward_threads (dm_key, created_at, last_message_at)
         SELECT ${pairKey}, ?3, ?3 FROM poll_recipients r ${accepts}
         WHERE r.poll_id = ?2 AND r.user_id <> ?1 AND NOT ${hasDm}`,
      ).bind(input.actorId, id, now),
      env.DB.prepare(
        `INSERT OR IGNORE INTO steward_thread_participants (thread_id, user_id)
         SELECT t.id, ?1 FROM poll_recipients r JOIN steward_threads t ON t.dm_key = ${pairKey}
         WHERE r.poll_id = ?2 AND r.user_id <> ?1 AND t.created_at = ?3`,
      ).bind(input.actorId, id, now),
      env.DB.prepare(
        `INSERT OR IGNORE INTO steward_thread_participants (thread_id, user_id)
         SELECT t.id, r.user_id FROM poll_recipients r JOIN steward_threads t ON t.dm_key = ${pairKey}
         WHERE r.poll_id = ?2 AND r.user_id <> ?1 AND t.created_at = ?3`,
      ).bind(input.actorId, id, now),
      env.DB.prepare(
        `INSERT INTO steward_messages (thread_id, from_user_id, body, created_at)
         SELECT (SELECT a.thread_id FROM steward_thread_participants a
                 JOIN steward_thread_participants b ON b.thread_id = a.thread_id AND b.user_id = r.user_id
                 JOIN steward_threads g ON g.id = a.thread_id AND g.is_group = 0
                 WHERE a.user_id = ?1
                   AND (SELECT COUNT(*) FROM steward_thread_participants n WHERE n.thread_id = a.thread_id) = 2
                 ORDER BY a.thread_id LIMIT 1),
                ?1, ?4, ?3
         FROM poll_recipients r ${accepts}
         WHERE r.poll_id = ?2 AND r.user_id <> ?1 AND ${hasDm}`,
      ).bind(input.actorId, id, now, body),
      env.DB.prepare(
        `UPDATE steward_threads SET last_message_at = ?2
         WHERE id IN (SELECT thread_id FROM steward_messages WHERE from_user_id = ?1 AND created_at = ?2 AND body = ?3)`,
      ).bind(input.actorId, now, body),
    );
  }
  await env.DB.batch(stmts);

  const { results: emails } = await env.DB.prepare(
    `SELECT u.email, COALESCE(NULLIF(pf.display_name, ''), u.email) AS name
     FROM poll_recipients r JOIN users u ON u.id = r.user_id LEFT JOIN profiles pf ON pf.user_id = r.user_id
     WHERE r.poll_id = ? AND r.user_id <> ? AND TRIM(COALESCE(u.email, '')) <> ''`,
  )
    .bind(id, input.actorId)
    .all<{ email: string; name: string }>();
  const count =
    (await env.DB.prepare(`SELECT COUNT(*) AS n FROM poll_recipients WHERE poll_id = ?`).bind(id).first<{ n: number }>())?.n ?? 0;
  await logActivity({
    actorId: input.actorId,
    action: "poll.create",
    subjectType: "poll",
    subjectId: String(id),
    detail: `${input.question} (${count} asked)`,
  });
  return { id, recipients: count, emails };
}

/** Save (or replace) this person's answer. Options must already be checked against the poll. */
export async function savePollAnswer(input: { pollId: number; userId: number; optionIds: number[]; text: string }): Promise<void> {
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(`DELETE FROM poll_responses WHERE poll_id = ? AND user_id = ?`).bind(input.pollId, input.userId),
  ];
  if (input.optionIds.length > 0) {
    for (const optionId of input.optionIds) {
      stmts.push(
        env.DB.prepare(`INSERT INTO poll_responses (poll_id, user_id, option_id, text_answer, created_at) VALUES (?, ?, ?, '', ?)`).bind(
          input.pollId,
          input.userId,
          optionId,
          now,
        ),
      );
    }
  } else {
    stmts.push(
      env.DB.prepare(`INSERT INTO poll_responses (poll_id, user_id, option_id, text_answer, created_at) VALUES (?, ?, NULL, ?, ?)`).bind(
        input.pollId,
        input.userId,
        input.text,
        now,
      ),
    );
  }
  await env.DB.batch(stmts);
}

/** Close a poll (no more answers) or open it again. */
export async function setPollStatus(input: { pollId: number; status: "open" | "closed"; actorId: number; question: string }): Promise<void> {
  await env.DB.prepare(`UPDATE polls SET status = ?, closed_at = ?, closed_by = ? WHERE id = ?`)
    .bind(
      input.status,
      input.status === "closed" ? nowIso() : null,
      input.status === "closed" ? input.actorId : null,
      input.pollId,
    )
    .run();
  await logActivity({
    actorId: input.actorId,
    action: input.status === "closed" ? "poll.close" : "poll.reopen",
    subjectType: "poll",
    subjectId: String(input.pollId),
    detail: input.question,
  });
}

// ---------------------------------------------------------------------------------------------
// Roadmap Phase 9a: forums (9.1), resources connected to a board (9.2), outside chat links (9.6).
// Who may view, post, moderate or manage is decided by forumAccess() in src/lib/forums.ts and
// checked in the API route (src/pages/api/forums.ts).

export type ForumRow = {
  id: number;
  circle_id: number | null;
  circle_name: string | null;
  circle_slug: string | null;
  circle_color: string | null;
  title: string;
  description: string;
  visibility: "circle" | "stewards";
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  archived_at: string | null;
  thread_count: number;
  post_count: number;
  last_post_at: string | null;
  /** 1 = a forum section (one per circle, plus Alliance-wide); 0 = an old board (0055). */
  is_section: number;
  /** An old board that became a thread: that thread (old links redirect there). */
  merged_thread_id: number | null;
};

// A circle's section is shown under the circle's current name.
const FORUM_SELECT = `SELECT f.id, f.circle_id, c.name AS circle_name, c.slug AS circle_slug, c.color_token AS circle_color,
         CASE WHEN f.is_section = 1 AND c.name IS NOT NULL THEN c.name ELSE f.title END AS title,
         f.description, f.visibility, f.created_by, f.is_section, f.merged_thread_id,
         COALESCE(NULLIF(p.display_name, ''), 'Former steward') AS created_by_name,
         f.created_at, f.archived_at,
         (SELECT COUNT(*) FROM forum_threads t WHERE t.forum_id = f.id AND t.hidden_at IS NULL AND t.merged_into IS NULL) AS thread_count,
         (SELECT COUNT(*) FROM forum_posts fp JOIN forum_threads t ON t.id = fp.thread_id
            WHERE t.forum_id = f.id AND t.hidden_at IS NULL AND fp.hidden_at IS NULL) AS post_count,
         (SELECT MAX(t.last_post_at) FROM forum_threads t WHERE t.forum_id = f.id AND t.hidden_at IS NULL) AS last_post_at
  FROM forums f
  LEFT JOIN circles c ON c.id = f.circle_id
  LEFT JOIN profiles p ON p.user_id = f.created_by`;

export async function getForum(id: number): Promise<ForumRow | null> {
  return env.DB.prepare(`${FORUM_SELECT} WHERE f.id = ?`).bind(id).first<ForumRow>();
}

/**
 * Forums this person can open (Q9.2): alliance-wide ones, all-steward ones, and circle-only ones
 * of circles they belong to (admins: all). Each comes with the person's role in its circle.
 */
export async function listForumsForUser(
  userId: number,
  isAdmin: boolean,
): Promise<(ForumRow & { my_role: "member" | "lead" | null })[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM (
       SELECT x.*, (SELECT ${CIRCLE_MEMBERSHIP_SQL.replace("ra.user_id = ?", "ra.user_id = ?1")} FROM circles c
                    LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?1
                    WHERE c.id = x.circle_id) AS my_role
       FROM (${FORUM_SELECT}) x
     ) y
     WHERE y.is_section = 1 AND (?2 = 1 OR y.visibility = 'stewards' OR y.my_role IS NOT NULL)
     ORDER BY y.archived_at IS NOT NULL, COALESCE(y.last_post_at, y.created_at) DESC
     LIMIT 300`,
  )
    .bind(userId, isAdmin ? 1 : 0)
    .all<ForumRow & { my_role: "member" | "lead" | null }>();
  return results;
}

/**
 * A circle's forum section, as a one-item list (client revisions 2026-12-21: one section per
 * circle). Made, with its starter threads, the first time it's asked for.
 */
export async function listCircleForums(circleId: number): Promise<ForumRow[]> {
  const sectionId = await ensureForumSection(circleId);
  if (!sectionId) return [];
  const row = await getForum(sectionId);
  return row ? [row] : [];
}

/** Sections a resource of this circle can be connected to (9.2): the circle's and Alliance-wide. */
export async function listForumsForResource(circleId: number): Promise<{ id: number; title: string; circle_name: string | null }[]> {
  await ensureForumSection(circleId);
  await ensureForumSection(null);
  const { results } = await env.DB.prepare(
    `SELECT f.id, COALESCE(c.name, f.title) AS title, c.name AS circle_name FROM forums f LEFT JOIN circles c ON c.id = f.circle_id
     WHERE f.is_section = 1 AND f.archived_at IS NULL AND (f.circle_id = ? OR f.circle_id IS NULL)
     ORDER BY f.circle_id IS NULL, title COLLATE NOCASE`,
  )
    .bind(circleId)
    .all<{ id: number; title: string; circle_name: string | null }>();
  return results;
}

/**
 * The forum section of a circle (circleId null = Alliance-wide), made if missing, with its starter
 * threads ("General" public and "Circle chat" private; Alliance-wide: "General") added once.
 * Returns the section's id, or null if the circle doesn't exist.
 */
export async function ensureForumSection(circleId: number | null): Promise<number | null> {
  const find = () =>
    env.DB.prepare(`SELECT id, starters_added_at FROM forums WHERE is_section = 1 AND COALESCE(circle_id, 0) = ?`)
      .bind(circleId ?? 0)
      .first<{ id: number; starters_added_at: string | null }>();
  let row = await find();
  if (!row) {
    let title = ALLIANCE_SECTION_TITLE;
    if (circleId !== null) {
      const c = await env.DB.prepare(`SELECT name FROM circles WHERE id = ?`).bind(circleId).first<{ name: string }>();
      if (!c) return null;
      title = c.name;
    }
    const now = nowIso();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO forums (circle_id, title, description, visibility, is_section, created_at, updated_at)
       VALUES (?, ?, ?, 'stewards', 1, ?, ?)`,
    )
      .bind(circleId, title, circleId === null ? "Conversations for the whole alliance. Any steward can start a thread here." : "", now, now)
      .run();
    row = await find();
    if (!row) return null;
  }
  if (!row.starters_added_at) {
    const now = nowIso();
    // Claim the job first, so two visits at once don't both add the starter threads.
    const claimed = await env.DB.prepare(`UPDATE forums SET starters_added_at = ? WHERE id = ? AND starters_added_at IS NULL`)
      .bind(now, row.id)
      .run();
    if (claimed.meta.changes) {
      const starters = circleId === null ? STARTER_THREADS.filter((s) => s.visibility === "public") : STARTER_THREADS;
      await env.DB.batch(
        starters.map((s) =>
          env.DB.prepare(
            `INSERT INTO forum_threads (forum_id, title, created_by, created_at, last_post_at, visibility, starter_key)
             VALUES (?, ?, NULL, ?, ?, ?, ?)`,
          ).bind(row!.id, s.title, now, now, s.visibility, s.key),
        ),
      );
    }
  }
  return row.id;
}

export type ForumSectionRow = ForumRow & { my_role: "member" | "lead" | null };

/**
 * The sections shown on the Forums page: Alliance-wide first, then the sections of the circles this
 * person belongs to (no "other circles" list; other circles' sections open from their circle page).
 */
export async function listForumSectionsFor(userId: number): Promise<ForumSectionRow[]> {
  await ensureForumSection(null);
  const { results: mine } = await env.DB.prepare(
    `SELECT c.id FROM circles c LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?
     WHERE ${CIRCLE_MEMBERSHIP_SQL} IS NOT NULL`,
  )
    .bind(userId, userId)
    .all<{ id: number }>();
  for (const c of mine) await ensureForumSection(c.id);
  const { results } = await env.DB.prepare(
    `SELECT x.*, (SELECT ${CIRCLE_MEMBERSHIP_SQL.replace("ra.user_id = ?", "ra.user_id = ?1")} FROM circles c
                  LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = ?1
                  WHERE c.id = x.circle_id) AS my_role
     FROM (${FORUM_SELECT} WHERE f.is_section = 1) x
     WHERE x.circle_id IS NULL OR x.circle_id IN (SELECT value FROM json_each(?2))
     ORDER BY x.circle_id IS NOT NULL, x.title COLLATE NOCASE`,
  )
    .bind(userId, JSON.stringify(mine.map((c) => c.id)))
    .all<ForumSectionRow>();
  return results;
}

/**
 * Make a forum. A circle's forum also adds the Forum section to that circle's page (9.1: the
 * section shows once a forum is connected to the circle).
 */
export async function createForum(input: {
  circleId: number | null;
  title: string;
  description: string;
  visibility: "circle" | "stewards";
  actorId: number;
}): Promise<number> {
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO forums (circle_id, title, description, visibility, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(input.circleId, input.title, input.description, input.circleId === null ? "stewards" : input.visibility, input.actorId, now, now)
    .first<{ id: number }>();
  if (!row) throw new Error("Could not create the forum");
  if (input.circleId !== null) {
    const has = await env.DB.prepare(
      `SELECT 1 AS ok FROM circle_elements WHERE circle_id = ? AND element_key = 'forum' AND removed_at IS NULL`,
    )
      .bind(input.circleId)
      .first();
    if (!has) await addCircleElement(input.circleId, "forum", input.actorId);
  }
  await logActivity({ actorId: input.actorId, action: "forum.create", subjectType: "forum", subjectId: String(row.id), detail: input.title });
  return row.id;
}

export async function updateForum(input: {
  id: number;
  title: string;
  description: string;
  visibility: "circle" | "stewards";
  actorId: number;
}): Promise<void> {
  await env.DB.prepare(
    `UPDATE forums SET title = ?, description = ?,
       visibility = CASE WHEN circle_id IS NULL THEN 'stewards' ELSE ? END, updated_at = ? WHERE id = ?`,
  )
    .bind(input.title, input.description, input.visibility, nowIso(), input.id)
    .run();
  await logActivity({ actorId: input.actorId, action: "forum.update", subjectType: "forum", subjectId: String(input.id), detail: input.title });
}

/** Archive (read-only, kept for reference) or bring back a forum. */
export async function setForumArchived(input: { id: number; archived: boolean; actorId: number; title: string }): Promise<void> {
  await env.DB.prepare(`UPDATE forums SET archived_at = ?, updated_at = ? WHERE id = ?`)
    .bind(input.archived ? nowIso() : null, nowIso(), input.id)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: input.archived ? "forum.archive" : "forum.unarchive",
    subjectType: "forum",
    subjectId: String(input.id),
    detail: input.title,
  });
}

export type ForumThreadRow = {
  id: number;
  forum_id: number;
  title: string;
  created_by: number | null;
  created_by_name: string;
  created_by_avatar: string;
  created_at: string;
  last_post_at: string;
  hidden_at: string | null;
  reply_count: number;
  last_author_name: string | null;
  preview: string;
  /** public = every steward; private = the circle's members and admins (0055). */
  visibility: "public" | "private";
  /** 'general' | 'circle_chat' for a section's starter threads. */
  starter_key: string | null;
  /** An old thread whose posts were moved into this thread (old links redirect). */
  merged_into: number | null;
  post_count: number;
};

const THREAD_SELECT = `SELECT t.id, t.forum_id, t.title, t.created_by,
         COALESCE(NULLIF(p.display_name, ''), 'Former steward') AS created_by_name,
         COALESCE(p.avatar_url, '') AS created_by_avatar,
         t.created_at, t.last_post_at, t.hidden_at, t.visibility, t.starter_key, t.merged_into,
         (SELECT COUNT(*) FROM forum_posts fp WHERE fp.thread_id = t.id AND fp.hidden_at IS NULL) AS post_count,
         (SELECT COUNT(*) - 1 FROM forum_posts fp WHERE fp.thread_id = t.id AND fp.hidden_at IS NULL) AS reply_count,
         (SELECT COALESCE(NULLIF(lp.display_name, ''), 'Former steward') FROM forum_posts fp
            LEFT JOIN profiles lp ON lp.user_id = fp.author_id
            WHERE fp.thread_id = t.id AND fp.hidden_at IS NULL ORDER BY fp.created_at DESC, fp.id DESC LIMIT 1) AS last_author_name,
         COALESCE((SELECT fp.body_html FROM forum_posts fp WHERE fp.thread_id = t.id ORDER BY fp.created_at ASC, fp.id ASC LIMIT 1), '') AS preview
  FROM forum_threads t
  LEFT JOIN profiles p ON p.user_id = t.created_by`;

/** A board's threads, latest activity first. Hidden ones only for moderators and their author. */
export async function listForumThreads(
  forumId: number,
  viewer: { id: number; canModerate: boolean; canSeePrivate?: boolean },
): Promise<ForumThreadRow[]> {
  // Starter threads (General, Circle chat) first, then latest activity. Private threads only for
  // the circle's members and admins.
  const { results } = await env.DB.prepare(
    `${THREAD_SELECT}
     WHERE t.forum_id = ?1 AND t.merged_into IS NULL AND (t.hidden_at IS NULL OR ?2 = 1 OR t.created_by = ?3)
       AND (t.visibility = 'public' OR ?4 = 1)
     ORDER BY CASE t.starter_key WHEN 'general' THEN 0 WHEN 'circle_chat' THEN 1 ELSE 2 END, t.last_post_at DESC, t.id DESC
     LIMIT 300`,
  )
    .bind(forumId, viewer.canModerate ? 1 : 0, viewer.id, viewer.canSeePrivate === false ? 0 : 1)
    .all<ForumThreadRow>();
  return results.map((r) => ({ ...r, preview: richTextToPlain(r.preview).slice(0, 180), reply_count: Math.max(0, r.reply_count) }));
}

export async function getForumThread(id: number): Promise<ForumThreadRow | null> {
  return env.DB.prepare(`${THREAD_SELECT} WHERE t.id = ?`).bind(id).first<ForumThreadRow>();
}

export type ForumPostRow = {
  id: number;
  thread_id: number;
  author_id: number | null;
  author_name: string;
  author_avatar: string;
  body_html: string;
  created_at: string;
  edited_at: string | null;
  hidden_at: string | null;
  hidden_by_name: string | null;
};

/** A thread's posts, oldest first (the first one is the opening message). */
export async function listForumPosts(threadId: number): Promise<ForumPostRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT fp.id, fp.thread_id, fp.author_id,
            COALESCE(NULLIF(p.display_name, ''), 'Former steward') AS author_name,
            COALESCE(p.avatar_url, '') AS author_avatar,
            fp.body_html, fp.created_at, fp.edited_at, fp.hidden_at,
            NULLIF(hp.display_name, '') AS hidden_by_name
     FROM forum_posts fp
     LEFT JOIN profiles p ON p.user_id = fp.author_id
     LEFT JOIN profiles hp ON hp.user_id = fp.hidden_by
     WHERE fp.thread_id = ?
     ORDER BY fp.created_at ASC, fp.id ASC
     LIMIT 1000`,
  )
    .bind(threadId)
    .all<ForumPostRow>();
  return results;
}

export async function getForumPost(
  id: number,
): Promise<{ id: number; thread_id: number; forum_id: number; author_id: number | null; is_first: number } | null> {
  return env.DB.prepare(
    `SELECT fp.id, fp.thread_id, t.forum_id, fp.author_id,
            (fp.id = (SELECT MIN(x.id) FROM forum_posts x WHERE x.thread_id = fp.thread_id)) AS is_first
     FROM forum_posts fp JOIN forum_threads t ON t.id = fp.thread_id WHERE fp.id = ?`,
  )
    .bind(id)
    .first();
}

// --- Forum membership and notification rules (client revisions 2026-12-21), as SQL on `u` ------

/** `u` is a site admin. */
const FORUM_IS_ADMIN_SQL = `EXISTS (SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id
                                  WHERE ur.user_id = u.id AND ro.name = 'admin')`;

/** `u` is a member of the circle `circleExpr` (Leaders and Delegates elsewhere count for Central Circle). */
const forumMemberSql = (circleExpr: string) => `(u.id IN (SELECT fcm.user_id FROM circle_members fcm WHERE fcm.circle_id = ${circleExpr})
     OR EXISTS (SELECT 1 FROM circles fcc WHERE fcc.id = ${circleExpr} AND fcc.slug = '${CENTRAL_CIRCLE_SLUG}' AND EXISTS (
          SELECT 1 FROM circle_role_assignments fra
          WHERE fra.user_id = u.id AND fra.role IN ('leader', 'delegate') AND fra.circle_id <> fcc.id)))`;

/**
 * `u` gets notices for thread `threadExpr`: their own choice for that thread if they made one,
 * otherwise on for the section circle's members, the thread's starter and anyone who posted in it.
 */
const forumSubscribedSql = (threadExpr: string, circleExpr: string) => `(
     EXISTS (SELECT 1 FROM forum_thread_subscriptions fs WHERE fs.thread_id = ${threadExpr} AND fs.user_id = u.id AND fs.subscribed = 1)
     OR (NOT EXISTS (SELECT 1 FROM forum_thread_subscriptions fs WHERE fs.thread_id = ${threadExpr} AND fs.user_id = u.id)
         AND (u.id IN (SELECT fpa.author_id FROM forum_posts fpa WHERE fpa.thread_id = ${threadExpr})
              OR u.id = (SELECT fta.created_by FROM forum_threads fta WHERE fta.id = ${threadExpr})
              OR (${circleExpr} IS NOT NULL AND ${forumMemberSql(circleExpr)}))))`;

/** `u` can read a thread with this visibility in the circle `circleExpr` (NULL = Alliance-wide). */
const forumCanSeeSql = (visibilityExpr: string, circleExpr: string) =>
  `(${visibilityExpr} = 'public' OR ${circleExpr} IS NULL OR ${FORUM_IS_ADMIN_SQL} OR ${forumMemberSql(circleExpr)})`;

/** Start a thread (public or private) with its opening message (html already cleaned). The starter is subscribed. */
export async function createForumThread(input: {
  forumId: number;
  title: string;
  bodyHtml: string;
  actorId: number;
  visibility?: "public" | "private";
}): Promise<{ id: number; postId: number }> {
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO forum_threads (forum_id, title, created_by, created_at, last_post_at, visibility) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(input.forumId, input.title, input.actorId, now, now, input.visibility ?? "public")
    .first<{ id: number }>();
  if (!row) throw new Error("Could not start the thread");
  const post = await env.DB.prepare(`INSERT INTO forum_posts (thread_id, author_id, body_html, created_at) VALUES (?, ?, ?, ?) RETURNING id`)
    .bind(row.id, input.actorId, input.bodyHtml, now)
    .first<{ id: number }>();
  await setForumThreadSubscription(row.id, input.actorId, true);
  await env.DB.prepare(`UPDATE forums SET updated_at = ? WHERE id = ?`).bind(now, input.forumId).run();
  return { id: row.id, postId: post?.id ?? 0 };
}

/**
 * Reply to a thread (html already cleaned) and send the bell notices (see notifyForumPost).
 */
export async function addForumReply(input: {
  threadId: number;
  threadTitle: string;
  bodyHtml: string;
  actorId: number;
  actorName: string;
  mentions?: { id: number; canSee: boolean }[];
}): Promise<{ id: number; notified: number[]; mentioned: number[] }> {
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO forum_posts (thread_id, author_id, body_html, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
  )
    .bind(input.threadId, input.actorId, input.bodyHtml, now)
    .first<{ id: number }>();
  if (!row) throw new Error("Could not save the reply");
  await env.DB.prepare(`UPDATE forum_threads SET last_post_at = ? WHERE id = ?`).bind(now, input.threadId).run();
  const sent = await notifyForumPost({
    threadId: input.threadId,
    postId: row.id,
    actorId: input.actorId,
    actorName: input.actorName,
    started: false,
    mentions: input.mentions ?? [],
  });
  return { id: row.id, ...sent };
}

/**
 * Bell notices for a new post. Everyone subscribed to the thread who can read it (by default: the
 * circle's members, the starter and everyone who posted; each person can turn a thread on or off),
 * except the writer. @mentioned people always get a mention notice instead; one who can't open a
 * private thread gets a notice that says so, without its title.
 */
export async function notifyForumPost(input: {
  threadId: number;
  postId: number;
  actorId: number;
  actorName: string;
  /** true for a new thread's opening message */
  started: boolean;
  mentions: { id: number; canSee: boolean }[];
}): Promise<{ notified: number[]; mentioned: number[] }> {
  const t = await env.DB.prepare(
    `SELECT t.title, t.visibility, f.circle_id, COALESCE(c.name, f.title) AS section_name, c.slug AS circle_slug
     FROM forum_threads t JOIN forums f ON f.id = t.forum_id LEFT JOIN circles c ON c.id = f.circle_id WHERE t.id = ?`,
  )
    .bind(input.threadId)
    .first<{ title: string; visibility: "public" | "private"; circle_id: number | null; section_name: string; circle_slug: string | null }>();
  if (!t) return { notified: [], mentioned: [] };
  const { results } = await env.DB.prepare(
    `SELECT u.id FROM users u
     WHERE u.status = 'active' AND u.id <> ?2
       AND ${forumCanSeeSql("?4", "?3")}
       AND ${forumSubscribedSql("?1", "?3")}`,
  )
    .bind(input.threadId, input.actorId, t.circle_id, t.visibility)
    .all<{ id: number }>();
  const others = input.mentions.filter((m) => m.id !== input.actorId);
  const mentionedIds = new Set(others.map((m) => m.id));
  const notified = results.map((r) => r.id).filter((id) => !mentionedIds.has(id));
  const href = `/stewards/forums/thread/${input.threadId}#post-${input.postId}`;
  await addNotifications(notified, {
    kind: "forum_reply",
    eventId: null,
    message: input.started
      ? `${input.actorName} started “${t.title}” in ${t.section_name}.`
      : `${input.actorName} replied in “${t.title}”.`,
    href,
  });
  const seeing = others.filter((m) => m.canSee).map((m) => m.id);
  const blind = others.filter((m) => !m.canSee).map((m) => m.id);
  await addNotifications(seeing, {
    kind: "mention",
    eventId: null,
    message: `${input.actorName} mentioned you in “${t.title}” (${t.section_name}).`,
    href,
  });
  await addNotifications(blind, {
    kind: "mention",
    eventId: null,
    message: `${input.actorName} mentioned you in a private ${t.section_name} thread you can't open. Ask a ${t.section_name} member if you need to see it.`,
    href: t.circle_slug ? `/stewards/circles/${t.circle_slug}` : "/stewards/forums",
  });
  return { notified, mentioned: seeing };
}

/** Turn one thread's notices on or off for one person. */
export async function setForumThreadSubscription(threadId: number, userId: number, on: boolean): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO forum_thread_subscriptions (thread_id, user_id, subscribed, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (thread_id, user_id) DO UPDATE SET subscribed = ?3, updated_at = ?4`,
  )
    .bind(threadId, userId, on ? 1 : 0, nowIso())
    .run();
}

/** Whether this person gets notices for this thread (their choice, or the default). */
export async function isSubscribedToForumThread(threadId: number, userId: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT ${forumSubscribedSql("t.id", "f.circle_id")} AS on_
     FROM users u, forum_threads t JOIN forums f ON f.id = t.forum_id
     WHERE u.id = ?1 AND t.id = ?2`,
  )
    .bind(userId, threadId)
    .first<{ on_: number }>();
  return !!row?.on_;
}

/** A moderator (or the starter) changes a thread's title and public/private. */
export async function updateForumThread(input: {
  threadId: number;
  title: string;
  visibility: "public" | "private";
  actorId: number;
}): Promise<void> {
  await env.DB.prepare(`UPDATE forum_threads SET title = ?, visibility = ? WHERE id = ?`)
    .bind(input.title, input.visibility, input.threadId)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: "forum.thread.update",
    subjectType: "forum_thread",
    subjectId: String(input.threadId),
    detail: `${input.title} (${input.visibility})`,
  });
}

/** A moderator deletes a whole thread and its posts (connected Commons items are disconnected). */
export async function deleteForumThread(input: { threadId: number; actorId: number; title: string }): Promise<void> {
  await env.DB.prepare(`DELETE FROM forum_threads WHERE id = ?`).bind(input.threadId).run();
  await logActivity({
    actorId: input.actorId,
    action: "forum.thread.delete",
    subjectType: "forum_thread",
    subjectId: String(input.threadId),
    detail: input.title,
  });
}

/** A moderator deletes one post. */
export async function deleteForumPost(input: { postId: number; actorId: number }): Promise<void> {
  await env.DB.prepare(`DELETE FROM forum_posts WHERE id = ?`).bind(input.postId).run();
  await logActivity({
    actorId: input.actorId,
    action: "forum.post.delete",
    subjectType: "forum_post",
    subjectId: String(input.postId),
  });
}

/**
 * Dashboard Updates (kind "forum"): new posts by others in threads this person gets notices for,
 * over the last two weeks. Posts in the same thread within the same 2-day window become one item
 * ("5 new posts in General · Finance Circle").
 */
export async function listForumActivityFor(userId: number): Promise<DashboardActivityItem[]> {
  const since = new Date(Date.now() - 14 * 86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const { results } = await env.DB.prepare(
    `SELECT fp.id, fp.thread_id, fp.created_at, COALESCE(NULLIF(p.display_name, ''), 'A steward') AS author_name,
            t.title AS thread_title, COALESCE(c.name, f.title) AS section_name, c.slug AS circle_slug, c.color_token
     FROM forum_posts fp
     JOIN forum_threads t ON t.id = fp.thread_id
     JOIN forums f ON f.id = t.forum_id
     LEFT JOIN circles c ON c.id = f.circle_id
     LEFT JOIN profiles p ON p.user_id = fp.author_id
     JOIN users u ON u.id = ?1
     WHERE fp.created_at >= ?2 AND fp.hidden_at IS NULL AND (fp.author_id IS NULL OR fp.author_id <> ?1)
       AND t.hidden_at IS NULL AND t.merged_into IS NULL AND f.is_section = 1
       AND ${forumCanSeeSql("t.visibility", "f.circle_id")}
       AND ${forumSubscribedSql("t.id", "f.circle_id")}
     ORDER BY fp.created_at DESC, fp.id DESC
     LIMIT 200`,
  )
    .bind(userId, since)
    .all<{
      id: number;
      thread_id: number;
      created_at: string;
      author_name: string;
      thread_title: string;
      section_name: string;
      circle_slug: string | null;
      color_token: string | null;
    }>();
  return clusterForumActivity(results);
}

/** Pure helper (exported for tests): group posts by thread and 2-day window into Updates items. */
export function clusterForumActivity(
  posts: {
    id: number;
    thread_id: number;
    created_at: string;
    author_name: string;
    thread_title: string;
    section_name: string;
    circle_slug: string | null;
    color_token: string | null;
  }[],
): DashboardActivityItem[] {
  const WINDOW = 2 * 86400000;
  const groups = new Map<string, typeof posts>();
  for (const p of posts) {
    const key = `${p.thread_id}:${Math.floor(Date.parse(p.created_at) / WINDOW)}`;
    const g = groups.get(key);
    if (g) g.push(p);
    else groups.set(key, [p]);
  }
  const items: DashboardActivityItem[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id));
    const first = g[0];
    const latest = g[g.length - 1];
    const names = [...new Set(g.map((p) => p.author_name))];
    const who =
      names.length === 1
        ? names[0]
        : names.length === 2
          ? `${names[0]} and ${names[1]}`
          : `${names.slice(0, 2).join(", ")} and ${names.length - 2} other${names.length - 2 === 1 ? "" : "s"}`;
    items.push({
      kind: "forum",
      at: latest.created_at,
      title: `${g.length === 1 ? "New post" : `${g.length} new posts`} in ${first.thread_title} · ${first.section_name}`,
      body: `From ${who}`,
      href: `/stewards/forums/thread/${first.thread_id}#post-${first.id}`,
      accent: first.color_token ? circleAccent(first.color_token) : "var(--feed-alliance)",
      meta: {
        forumThreadId: first.thread_id,
        postCount: g.length,
        circleSlug: first.circle_slug ?? undefined,
        circleName: first.circle_slug ? first.section_name : undefined,
      },
    });
  }
  return items;
}

/** The author edits their own post (html already cleaned). */
export async function editForumPost(input: { postId: number; bodyHtml: string }): Promise<void> {
  await env.DB.prepare(`UPDATE forum_posts SET body_html = ?, edited_at = ? WHERE id = ?`)
    .bind(input.bodyHtml, nowIso(), input.postId)
    .run();
}

/** A moderator hides or unhides a post (Q9.1). */
export async function setForumPostHidden(input: { postId: number; hidden: boolean; actorId: number }): Promise<void> {
  await env.DB.prepare(`UPDATE forum_posts SET hidden_at = ?, hidden_by = ? WHERE id = ?`)
    .bind(input.hidden ? nowIso() : null, input.hidden ? input.actorId : null, input.postId)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: input.hidden ? "forum.post.hide" : "forum.post.unhide",
    subjectType: "forum_post",
    subjectId: String(input.postId),
  });
}

/** A moderator hides or unhides a whole thread (Q9.1). */
export async function setForumThreadHidden(input: { threadId: number; hidden: boolean; actorId: number; title: string }): Promise<void> {
  await env.DB.prepare(`UPDATE forum_threads SET hidden_at = ?, hidden_by = ? WHERE id = ?`)
    .bind(input.hidden ? nowIso() : null, input.hidden ? input.actorId : null, input.threadId)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: input.hidden ? "forum.thread.hide" : "forum.thread.unhide",
    subjectType: "forum_thread",
    subjectId: String(input.threadId),
    detail: input.title,
  });
}

export type LinkedResourceRow = CommonsResourceRow & { link_thread_id: number | null; link_thread_title: string | null };

/**
 * Commons items connected to a board (every connection in it, threads included) or, with threadId,
 * to one thread (Q9.5). Check each with canSeeResource before showing.
 */
export async function listLinkedResources(forumId: number, threadId: number | null): Promise<LinkedResourceRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT x.*, lk.thread_id AS link_thread_id, ft.title AS link_thread_title
     FROM commons_resource_forums lk
     JOIN (${COMMONS_SELECT} WHERE r.status = 'approved') x ON x.id = lk.resource_id
     LEFT JOIN forum_threads ft ON ft.id = lk.thread_id
     WHERE lk.forum_id = ?1 AND (?2 IS NULL OR lk.thread_id = ?2) AND (lk.thread_id IS NULL OR ft.hidden_at IS NULL)
     ORDER BY x.title COLLATE NOCASE, lk.id LIMIT 200`,
  )
    .bind(forumId, threadId)
    .all<LinkedResourceRow>();
  return results;
}

export type ResourceForumLink = {
  forum_id: number;
  forum_title: string;
  forum_circle_id: number | null;
  forum_visibility: "circle" | "stewards";
  forum_created_by: number | null;
  thread_id: number | null;
  thread_title: string | null;
  /** "public" or "private" (forum sections, 2026-12-21); null for a link to a whole section. */
  thread_visibility: string | null;
};

/** Everywhere one Commons item is connected (Q9.5), skipping archived forums and hidden threads. */
export async function listResourceForumLinks(resourceId: number): Promise<ResourceForumLink[]> {
  const { results } = await env.DB.prepare(
    `SELECT lk.forum_id, fo.title AS forum_title, fo.circle_id AS forum_circle_id, fo.visibility AS forum_visibility,
            fo.created_by AS forum_created_by, lk.thread_id, ft.title AS thread_title,
            ft.visibility AS thread_visibility
     FROM ${LIVE_LINKS} AND lk.resource_id = ?
     ORDER BY fo.title COLLATE NOCASE, lk.thread_id IS NOT NULL, ft.title COLLATE NOCASE LIMIT 50`,
  )
    .bind(resourceId)
    .all<ResourceForumLink>();
  return results;
}

export async function countResourceForumLinks(resourceId: number): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM commons_resource_forums WHERE resource_id = ?`)
    .bind(resourceId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Open threads of a board, for the "connect to a thread" pickers. */
export async function listForumThreadTitles(forumIds: number[]): Promise<{ id: number; forum_id: number; title: string }[]> {
  if (forumIds.length === 0) return [];
  const { results } = await env.DB.prepare(
    `SELECT id, forum_id, title FROM forum_threads
     WHERE forum_id IN (SELECT value FROM json_each(?)) AND hidden_at IS NULL AND merged_into IS NULL
     ORDER BY last_post_at DESC LIMIT 300`,
  )
    .bind(JSON.stringify(forumIds))
    .all<{ id: number; forum_id: number; title: string }>();
  return results;
}

/**
 * Approved, non-folder Commons items of these circles, for the "Connect a Commons item" picker on a
 * forum or thread. Who may connect each one (its editors) is checked by the caller.
 */
export async function listConnectableResources(circleIds: number[]): Promise<CommonsResourceRow[]> {
  if (circleIds.length === 0) return [];
  const { results } = await env.DB.prepare(
    `${COMMONS_SELECT} WHERE r.circle_id IN (SELECT value FROM json_each(?)) AND r.status = 'approved' AND r.is_folder = 0
     ORDER BY rc.name COLLATE NOCASE, r.title COLLATE NOCASE LIMIT 500`,
  )
    .bind(JSON.stringify(circleIds))
    .all<CommonsResourceRow>();
  return results;
}

/** Connect a Commons item to a board or one of its threads (Q9.5: an item can have several). */
export async function addResourceForumLink(input: {
  resourceId: number;
  forumId: number;
  threadId: number | null;
  actorId: number;
  title: string;
}): Promise<void> {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO commons_resource_forums (resource_id, forum_id, thread_id, created_by) VALUES (?, ?, ?, ?)`,
  )
    .bind(input.resourceId, input.forumId, input.threadId, input.actorId)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: "commons.forum.connect",
    subjectType: "commons_resource",
    subjectId: String(input.resourceId),
    detail: `${input.title} → forum ${input.forumId}${input.threadId ? ` thread ${input.threadId}` : ""}`,
  });
}

/** Remove one connection (the whole-forum one when threadId is null). */
export async function removeResourceForumLink(input: {
  resourceId: number;
  forumId: number;
  threadId: number | null;
  actorId: number;
  title: string;
}): Promise<void> {
  await env.DB.prepare(
    `DELETE FROM commons_resource_forums WHERE resource_id = ? AND forum_id = ? AND COALESCE(thread_id, 0) = COALESCE(?, 0)`,
  )
    .bind(input.resourceId, input.forumId, input.threadId)
    .run();
  await logActivity({
    actorId: input.actorId,
    action: "commons.forum.disconnect",
    subjectType: "commons_resource",
    subjectId: String(input.resourceId),
    detail: `${input.title} ✕ forum ${input.forumId}${input.threadId ? ` thread ${input.threadId}` : ""}`,
  });
}

export type ChatLinkRow = { id: number; circle_id: number | null; forum_id: number | null; label: string; url: string };

/** Outside group chat links (9.6) for a circle or a forum. */
export async function listChatLinks(owner: { circleId: number } | { forumId: number }): Promise<ChatLinkRow[]> {
  const [col, id] = "circleId" in owner ? ["circle_id", owner.circleId] : ["forum_id", owner.forumId];
  const { results } = await env.DB.prepare(
    `SELECT id, circle_id, forum_id, label, url FROM chat_links WHERE ${col} = ? ORDER BY id LIMIT 20`,
  )
    .bind(id)
    .all<ChatLinkRow>();
  return results;
}

export async function getChatLink(id: number): Promise<ChatLinkRow | null> {
  return env.DB.prepare(`SELECT id, circle_id, forum_id, label, url FROM chat_links WHERE id = ?`).bind(id).first<ChatLinkRow>();
}

export async function addChatLink(input: {
  circleId: number | null;
  forumId: number | null;
  label: string;
  url: string;
  actorId: number;
}): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO chat_links (circle_id, forum_id, label, url, created_by) VALUES (?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(input.circleId, input.forumId, input.label, input.url, input.actorId)
    .first<{ id: number }>();
  if (!row) throw new Error("Could not save the link");
  await logActivity({
    actorId: input.actorId,
    action: "chat_link.add",
    subjectType: input.circleId ? "circle" : "forum",
    subjectId: String(input.circleId ?? input.forumId),
    detail: `${input.label}: ${input.url}`,
  });
  return row.id;
}

export async function deleteChatLink(input: { id: number; actorId: number; label: string }): Promise<void> {
  await env.DB.prepare(`DELETE FROM chat_links WHERE id = ?`).bind(input.id).run();
  await logActivity({ actorId: input.actorId, action: "chat_link.remove", subjectType: "chat_link", subjectId: String(input.id), detail: input.label });
}

// ---------------------------------------------------------------------------------------------
// Roadmap Phase 10: dashboard panels (10.1) and Assigned items (10.2).

/** This person's saved panel layout (always complete; the default if nothing is saved). */
export async function getDashboardLayout(userId: number): Promise<PanelSetting[]> {
  try {
    const row = await env.DB.prepare(`SELECT layout_json FROM dashboard_layouts WHERE user_id = ?`)
      .bind(userId)
      .first<{ layout_json: string }>();
    return row ? normalizeDashboardLayout(row.layout_json) : defaultDashboardLayout();
  } catch {
    return defaultDashboardLayout();
  }
}

/** Save a layout (cleaned first). Saving the default layout just forgets the saved one. */
export async function saveDashboardLayout(userId: number, input: unknown): Promise<PanelSetting[]> {
  const layout = normalizeDashboardLayout(input);
  if (sameLayout(layout, defaultDashboardLayout())) {
    await env.DB.prepare(`DELETE FROM dashboard_layouts WHERE user_id = ?`).bind(userId).run();
    return layout;
  }
  await env.DB.prepare(
    `INSERT INTO dashboard_layouts (user_id, layout_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET layout_json = excluded.layout_json, updated_at = excluded.updated_at`,
  )
    .bind(userId, JSON.stringify(layout), nowIso())
    .run();
  return layout;
}

export type WaitingPollRow = {
  id: number;
  question: string;
  created_at: string;
  circle_name: string;
  circle_slug: string;
};

/** Open polls this person was asked and hasn't answered yet, newest first. */
export async function listPollsWaitingFor(userId: number, limit = 20): Promise<WaitingPollRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.question, p.created_at, c.name AS circle_name, c.slug AS circle_slug
       FROM poll_recipients pr
       JOIN polls p ON p.id = pr.poll_id
       JOIN circles c ON c.id = p.circle_id
       WHERE pr.user_id = ?1 AND p.status = 'open'
         AND NOT EXISTS (SELECT 1 FROM poll_responses r WHERE r.poll_id = p.id AND r.user_id = ?1)
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ?2`,
    )
      .bind(userId, limit)
      .all<WaitingPollRow>();
    return results;
  } catch {
    return [];
  }
}

export type AgendaToApproveRow = {
  id: number;
  title: string;
  details: string;
  created_at: string;
  circle_name: string;
  circle_slug: string;
  from_circle_name: string | null;
  submitted_by_name: string | null;
};

/**
 * Suggested Agenda topics this person can approve (Q8.1, Q8.7): in circles where they hold a
 * named role; admins see every circle's.
 */
export async function listAgendaSuggestionsToApprove(
  viewer: { id: number; isAdmin: boolean },
  limit = 20,
): Promise<AgendaToApproveRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT ai.id, ai.title, COALESCE(ai.details, '') AS details, ai.created_at, c.name AS circle_name, c.slug AS circle_slug,
              fc.name AS from_circle_name,
              CASE WHEN ai.submitted_by IS NULL THEN NULL ELSE COALESCE(NULLIF(sp.display_name, ''), 'A steward') END AS submitted_by_name
       FROM agenda_items ai
       JOIN circles c ON c.id = ai.circle_id
       LEFT JOIN circles fc ON fc.id = ai.from_circle_id
       LEFT JOIN profiles sp ON sp.user_id = ai.submitted_by
       WHERE ai.status = 'suggested'
         AND (?2 = 1 OR ai.circle_id IN (SELECT circle_id FROM circle_members WHERE user_id = ?1 AND role = 'lead'))
       ORDER BY ai.created_at ASC, ai.id ASC
       LIMIT ?3`,
    )
      .bind(viewer.id, viewer.isAdmin ? 1 : 0, limit)
      .all<AgendaToApproveRow>();
    return results;
  } catch {
    return [];
  }
}

export type PendingCommonsItemRow = {
  id: number;
  title: string;
  kind: string;
  url: string;
  summary: string;
  created_at: string;
  circle_name: string;
  circle_slug: string;
  created_by_name: string;
};

/**
 * The Commons items themselves that listCommonsReviewsFor counts, so the dashboard's Assigned
 * items can approve or decline each one in place (client request, 2026-12-21).
 */
export async function listPendingCommonsItemsFor(
  viewer: { id: number; isAdmin: boolean },
  limit = 20,
): Promise<PendingCommonsItemRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.title, r.kind, r.url, r.summary, r.created_at,
              c.name AS circle_name, c.slug AS circle_slug,
              COALESCE(NULLIF(p.display_name, ''), 'A steward') AS created_by_name
       FROM commons_resources r
       JOIN circles c ON c.id = r.circle_id
       LEFT JOIN profiles p ON p.user_id = r.created_by
       WHERE r.status = 'pending' AND (r.created_by IS NULL OR r.created_by <> ?1)
         AND (?2 = 1 OR r.circle_id IN (SELECT circle_id FROM circle_members WHERE user_id = ?1 AND role = 'lead'))
       ORDER BY r.created_at ASC, r.id ASC
       LIMIT ?3`,
    )
      .bind(viewer.id, viewer.isAdmin ? 1 : 0, limit)
      .all<PendingCommonsItemRow>();
    return results;
  } catch {
    return [];
  }
}

/**
 * Commons items waiting for review that this person can approve (named roles of the item's
 * circle, or admins), not counting their own. One row per circle with how many are waiting.
 */
export async function listCommonsReviewsFor(viewer: { id: number; isAdmin: boolean }): Promise<
  { circle_name: string; circle_slug: string; waiting: number }[]
> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT c.name AS circle_name, c.slug AS circle_slug, COUNT(*) AS waiting
       FROM commons_resources r
       JOIN circles c ON c.id = r.circle_id
       WHERE r.status = 'pending' AND (r.created_by IS NULL OR r.created_by <> ?1)
         AND (?2 = 1 OR r.circle_id IN (SELECT circle_id FROM circle_members WHERE user_id = ?1 AND role = 'lead'))
       GROUP BY c.id
       ORDER BY c.name COLLATE NOCASE`,
    )
      .bind(viewer.id, viewer.isAdmin ? 1 : 0)
      .all<{ circle_name: string; circle_slug: string; waiting: number }>();
    return results;
  } catch {
    return [];
  }
}

export type RecentForumThreadRow = {
  id: number;
  title: string;
  last_post_at: string;
  forum_id: number;
  forum_title: string;
  circle_name: string | null;
  reply_count: number;
};

/** The latest threads in forums this person can open (Q9.2), newest activity first. */
export async function listRecentForumThreadsFor(
  viewer: { id: number; isAdmin: boolean },
  limit = 6,
): Promise<RecentForumThreadRow[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT t.id, t.title, t.last_post_at, f.id AS forum_id, COALESCE(c.name, f.title) AS forum_title, c.name AS circle_name,
              (SELECT COUNT(*) - 1 FROM forum_posts fp WHERE fp.thread_id = t.id AND fp.hidden_at IS NULL) AS reply_count
       FROM forum_threads t
       JOIN forums f ON f.id = t.forum_id
       LEFT JOIN circles c ON c.id = f.circle_id
       LEFT JOIN circle_members cm ON cm.circle_id = f.circle_id AND cm.user_id = ?1
       WHERE t.hidden_at IS NULL AND t.merged_into IS NULL AND f.is_section = 1
         AND EXISTS (SELECT 1 FROM forum_posts fx WHERE fx.thread_id = t.id)
         AND (?2 = 1 OR f.circle_id IS NULL OR t.visibility = 'public' OR cm.user_id IS NOT NULL
              OR (c.slug = '${CENTRAL_CIRCLE_SLUG}' AND EXISTS (
                    SELECT 1 FROM circle_role_assignments ra
                    WHERE ra.user_id = ?1 AND ra.role IN ('leader', 'delegate') AND ra.circle_id <> c.id)))
       ORDER BY t.last_post_at DESC, t.id DESC
       LIMIT ?3`,
    )
      .bind(viewer.id, viewer.isAdmin ? 1 : 0, limit)
      .all<RecentForumThreadRow>();
    // A circle's section is named after the circle, so don't say the circle twice.
    return results.map((r) => ({ ...r, circle_name: r.circle_name === r.forum_title ? null : r.circle_name, reply_count: Math.max(0, r.reply_count) }));
  } catch {
    return [];
  }
}
