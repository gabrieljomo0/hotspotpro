import { announcementImage } from "@/server/announcements";
import { builderPhoto } from "@/server/builders";
import { teamPhoto } from "@/server/siteSettings";

// Public: an uploaded picture from the super admin's pages, by its owner's id.
// ?team=<member id> (Support team photo), ?builder=<id> (a published person on Our team) or ?announcement=<id> (announcement picture).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const team = params.get("team");
  const announcement = params.get("announcement");
  const builder = params.get("builder");
  const data = builder ? builderPhoto(builder) : team ? teamPhoto(team) : announcement ? announcementImage(announcement) : null;
  const match = data ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data) : null;
  if (!match) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(match[2], "base64")), {
    headers: { "content-type": match[1], "cache-control": "public, max-age=86400" },
  });
}
