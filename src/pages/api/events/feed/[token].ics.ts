import type { APIRoute } from "astro";
import { getUserIdByCalendarToken, listEventsForUser } from "../../../../lib/db";
import { buildIcsCalendar } from "../../../../lib/ics";

// Roadmap 5.7: a private calendar feed for calendar apps to subscribe to (webcal://). The secret
// token in the address stands in for signing in; it shows only events this person can see.
// Paused events are left out; cancelled ones are sent as cancelled so calendars remove them.
export const GET: APIRoute = async ({ params }) => {
  const userId = await getUserIdByCalendarToken(String(params.token ?? ""));
  if (!userId) return new Response("Calendar not found.", { status: 404 });

  const events = (await listEventsForUser(userId)).filter((e) => !e.paused_at);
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
    "WeAll Canada Stewards (my events)",
  );
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
    },
  });
};
