import { routerByToken } from "@/server/control";
import { limited } from "@/server/limit";
import { mapFeatureOn, recordLive } from "@/server/networkMap";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router's half-minute report for the network map (hotspotpro-map scheduler, see networkMapScripts.ts).
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token) || !routerByToken(token) || !mapFeatureOn()) return new Response("", { status: 404 });
  if (limited(`map:${token}`, 12, 60_000)) return new Response("slow down\n", { status: 429 });
  recordLive(token, (await request.text().catch(() => "")).slice(0, 70_000));
  return new Response("ok\n", { headers: { "Content-Type": "text/plain" } });
}
