import { findRouterByToken } from "@/server/provision";
import { recordApPings } from "@/server/apWatch";
import { limited } from "@/server/limit";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router posts which of its added access points answered a ping at check-in: "up=ip,ip,".
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token) || !findRouterByToken(token)) return new Response("unknown\n", { status: 404 });
  if (limited(`aps|${token}`, 10, 60_000)) return new Response("slow down\n", { status: 429 });
  let text = "";
  try {
    text = (await request.text()).slice(0, 2000);
  } catch {
    return new Response("bad\n", { status: 400 });
  }
  try {
    text = decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    /* keep as is */
  }
  const up = (text.match(/up=([0-9.,]*)/)?.[1] ?? "").trim();
  recordApPings(token, up);
  return new Response("ok\n", { headers: { "Content-Type": "text/plain" } });
}
