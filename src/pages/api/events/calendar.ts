import type { APIRoute } from "astro";
import { currentUser } from "../../../lib/auth";
import { listEventsForUser } from "../../../lib/db";
import { buildIcsCalendar } from "../../../lib/ics";

// ?id=N downloads one event (5.6: "Add to Apple / Outlook calendar").
export const GET: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return new Response("Sign in required.", { status: 401 });
  }

  const onlyId = url.searchParams.get("id");
  let events = (await listEventsForUser(user.id)).filter((e) => !e.paused_at);
  if (onlyId) {
    events = events.filter((e) => String(e.id) === onlyId);
    if (events.length === 0) return new Response("Event not found.", { status: 404 });
  }
  const body = buildIcsCalendar(
    events.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      location: e.location,
      cancelled: Boolean(e.cancelled_at),
    })),
  );

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="weall-stewards-events.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
};
