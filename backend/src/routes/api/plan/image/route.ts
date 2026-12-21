import { packagePhoto } from "@/server/planPackages";

// Public: a photo of a ready-made hotspot setup, ?id=<setup id>&i=<photo number>.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const data = packagePhoto(url.searchParams.get("id") ?? "", Number(url.searchParams.get("i") ?? 0));
  const match = data ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data) : null;
  if (!match) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(match[2], "base64")), {
    headers: { "content-type": match[1], "cache-control": "public, max-age=86400" },
  });
}
