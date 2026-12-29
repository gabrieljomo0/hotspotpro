import { portalDesign } from "@/server/hotspotPages";

// Public: a picture of this router's login page (?rt=<router>&kind=logo|background|advert). The page opens
// quicker when its pictures come on their own, and the phone keeps them (the address changes with the picture).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const design = portalDesign(params.get("rt"), null);
  const kind = params.get("kind");
  const data = kind === "logo" ? design.logoImage : kind === "background" ? design.backgroundImage : kind === "advert" ? design.advert?.image : kind === "ad" ? design.adverts.find((a) => a.id === params.get("id"))?.image : "";
  const match = data ? /^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/.exec(data) : null;
  if (!match) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(match[2], "base64")), {
    headers: { "content-type": match[1], "cache-control": "public, max-age=604800, immutable" },
  });
}
