// FAQ: ask or add a question, edit (admins), suggest a new answer (stewards, Roadmap 14.2 / Q14.1),
// and approve or decline suggestions (admins).
import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../lib/auth";
import {
  createFaqSuggestion,
  getFaq,
  logActivity,
  reviewFaqSuggestion,
  upsertFaq,
} from "../../lib/db";

export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  const isAdmin = hasRole(user, "admin");

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  const body = (input ?? {}) as Record<string, unknown>;
  const action = String(body.action ?? "add");

  // 14.2: suggest a new answer for an existing question. Admins' own edits go live straight away.
  if (action === "suggest") {
    const faq = await getFaq(Number(body.faqId));
    if (!faq) return Response.json({ error: "That question no longer exists." }, { status: 404 });
    const answer = String(body.answer ?? "").trim().slice(0, 4000);
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (!answer) return Response.json({ error: "Write the answer you’d suggest." }, { status: 400 });
    if (answer === faq.answer.trim()) {
      return Response.json({ error: "That’s the same as the current answer." }, { status: 400 });
    }
    if (isAdmin) {
      await upsertFaq({ id: faq.id, question: faq.question, answer, userId: user.id });
      await logActivity({
        actorId: user.id,
        action: "faq.edited",
        subjectType: "faq",
        subjectId: String(faq.id),
        detail: `Edited the answer to “${faq.question}”.`,
      });
      return Response.json({ ok: true, live: true });
    }
    const id = await createFaqSuggestion({ faqId: faq.id, answer, note, userId: user.id });
    await logActivity({
      actorId: user.id,
      action: "faq.suggested",
      subjectType: "faq",
      subjectId: String(faq.id),
      detail: `Suggested a new answer to “${faq.question}”.`,
    });
    return Response.json({ ok: true, live: false, id });
  }

  // 14.2: an admin approves or declines a suggestion.
  if (action === "review") {
    if (!isAdmin) return Response.json({ error: "Only admins can approve FAQ suggestions." }, { status: 403 });
    const decision = body.decision === "approve" ? "approve" : body.decision === "decline" ? "decline" : null;
    if (!decision) return Response.json({ error: "Choose approve or decline." }, { status: 400 });
    const ok = await reviewFaqSuggestion({ id: Number(body.suggestionId), decision, adminId: user.id });
    if (!ok) return Response.json({ error: "That suggestion was already reviewed." }, { status: 409 });
    return Response.json({ ok: true });
  }

  if (action !== "add") return Response.json({ error: "Unknown action." }, { status: 400 });

  const question = String(body.question ?? "").trim();
  const answer = String(body.answer ?? "").trim();
  const id = body.id == null ? undefined : Number(body.id);
  if (!question) {
    return Response.json({ error: "Question is required." }, { status: 400 });
  }
  // Changing an existing question directly is for admins only; stewards suggest instead (14.2).
  if (id !== undefined) {
    if (!isAdmin) {
      return Response.json({ error: "Only admins can edit a question directly. Suggest an edit instead." }, { status: 403 });
    }
    if (!Number.isFinite(id) || !(await getFaq(id))) {
      return Response.json({ error: "That question no longer exists." }, { status: 404 });
    }
  }

  await upsertFaq({
    id,
    question: question.slice(0, 300),
    answer: answer.slice(0, 4000),
    userId: user.id,
  });
  return Response.json({ ok: true });
};
