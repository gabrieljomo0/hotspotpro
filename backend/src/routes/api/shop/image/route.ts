import { productPhoto } from "@/server/shop";

// Public: an uploaded Shop product photo, ?id=<product id>.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const data = productPhoto(id);
  const match = data ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data) : null;
  if (!match) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(match[2], "base64")), {
    headers: { "content-type": match[1], "cache-control": "public, max-age=86400" },
  });
}
