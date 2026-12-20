import type { APIRoute } from "astro";
import { resolveAvatarSrc, svgThumb } from "../../../lib/avatars";
import { currentUser } from "../../../lib/auth";
import { getStewardAvatar } from "../../../lib/db";

// Roadmap 9.4: a steward's photo by id, so any page can show a photo beside a name with just the
// person's id (<img src="/api/avatar/12">). Signed-in stewards only. Browsers keep it for an hour.
const headers = (type: string) => ({
  "Content-Type": type,
  "Cache-Control": "private, max-age=3600",
  "X-Content-Type-Options": "nosniff",
});

function fromDataUrl(src: string): Response | null {
  const svg = src.match(/^data:image\/svg\+xml;utf8,(.*)$/s);
  if (svg) return new Response(decodeURIComponent(svg[1]), { headers: headers("image/svg+xml") });
  const b64 = src.match(/^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!b64) return null;
  const bin = atob(b64[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: headers(b64[1]) });
}

export const GET: APIRoute = async ({ request, params }) => {
  const placeholder = () => fromDataUrl(svgThumb("WE", "#00a9e0"))!;
  const user = await currentUser(request);
  if (!user || user.status !== "active") return new Response(null, { status: 401 });
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return placeholder();
  const row = await getStewardAvatar(id);
  if (!row) return placeholder();
  const src = resolveAvatarSrc(row.avatar_url, row.display_name);
  if (src.startsWith("data:")) return fromDataUrl(src) ?? placeholder();
  // Older profiles may hold a web address; only follow https links or this site's own paths.
  if (src.startsWith("https://") || (src.startsWith("/") && !src.startsWith("//"))) {
    return new Response(null, { status: 302, headers: { Location: src, "Cache-Control": "private, max-age=3600" } });
  }
  return placeholder();
};
