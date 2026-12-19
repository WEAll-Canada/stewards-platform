import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../lib/auth";
import {
  convertPodToCircle,
  createPod,
  getPodById,
  joinPod,
  leavePod,
  podIsClosed,
  reviewPod,
} from "../../lib/db";

// Roadmap 5.4 (Q5.3, Q5.4): pods. Anyone starts one; only admins approve it or turn it into a
// circle. Stewards join and leave approved, open pods.
export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  const isAdmin = hasRole(user, "admin");

  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  const action = String(body.action ?? "");

  if (action === "create") {
    const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
    const description = String(body.description ?? "").trim();
    const endsOnRaw = String(body.endsOn ?? "").trim();
    if (!name) return Response.json({ error: "Give the pod a name." }, { status: 400 });
    if (!description) return Response.json({ error: "Say what the pod is about." }, { status: 400 });
    let endsOn: string | null = null;
    if (endsOnRaw) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(endsOnRaw) || Number.isNaN(Date.parse(endsOnRaw))) {
        return Response.json({ error: "The end date must be a valid date." }, { status: 400 });
      }
      if (endsOnRaw < new Date().toISOString().slice(0, 10)) {
        return Response.json({ error: "The end date can't be in the past." }, { status: 400 });
      }
      endsOn = endsOnRaw;
    }
    const created = await createPod({
      name: name.slice(0, 120),
      description: description.slice(0, 1000),
      endsOn,
      actor: { id: user.id, isAdmin },
    });
    return Response.json({ ok: true, ...created }, { status: 201 });
  }

  const podId = Number(body.podId);
  if (!Number.isFinite(podId)) return Response.json({ error: "Missing pod." }, { status: 400 });
  const pod = await getPodById(podId, user.id);
  // Waiting and declined pods are only visible to their starter and admins.
  if (!pod || (pod.status !== "approved" && !isAdmin && pod.created_by !== user.id)) {
    return Response.json({ error: "Pod not found." }, { status: 404 });
  }

  if (action === "review") {
    if (!isAdmin) return Response.json({ error: "Only admins can approve pods." }, { status: 403 });
    const decision = String(body.decision ?? "");
    if (decision !== "approved" && decision !== "declined") {
      return Response.json({ error: "Choose approve or decline." }, { status: 400 });
    }
    if (pod.status !== "pending") {
      return Response.json({ error: "This pod has already been reviewed." }, { status: 409 });
    }
    await reviewPod({ podId, decision, reviewerId: user.id });
    return Response.json({ ok: true, status: decision });
  }

  if (action === "join") {
    if (pod.status !== "approved") {
      return Response.json({ error: "You can join once an admin approves this pod." }, { status: 409 });
    }
    if (podIsClosed(pod)) return Response.json({ error: "This pod is closed." }, { status: 409 });
    await joinPod(podId, user.id);
    return Response.json({ ok: true });
  }

  if (action === "leave") {
    await leavePod(podId, user.id);
    return Response.json({ ok: true });
  }

  if (action === "convert") {
    if (!isAdmin) return Response.json({ error: "Only admins can turn a pod into a circle." }, { status: 403 });
    const result = await convertPodToCircle({
      podId,
      name: String(body.name ?? ""),
      description: String(body.description ?? ""),
      colorToken: String(body.colorToken ?? ""),
      parentId: body.parentId ? Number(body.parentId) : null,
      leaderId: Number(body.leaderId),
      actorId: user.id,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ ok: true, id: result.id, slug: result.slug, name: result.name });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
};
