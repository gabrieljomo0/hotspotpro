import { allNames, noteActiveUsers, pingAnswer } from "@/server/fastPush";
import { clientIp } from "@/server/limit";
import { noteRouterSource } from "@/server/siteUsage";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router's hotspotpro-ping scheduler asks this every ~2s. A few bytes back: "2<id>" = run that command now, "1" = run the full
// check-in now (a job, a portal login, or new packages/vouchers are waiting), "0" = nothing new.
// The ping also says who is online (?active=N&users=a,b), so Active Users stays fresh.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return new Response("0", { headers: { "Content-Type": "text/plain" } });
  // With two ISPs this address changes from call to call; its traffic reports come from the same ones.
  noteRouterSource(token, clientIp(request));
  const query = new URL(request.url).searchParams;
  const active = Number(query.get("active"));
  if (query.has("active") && Number.isFinite(active) && active >= 0) {
    const clients = Math.min(10_000, Math.round(active));
    const named = (query.get("users") ?? "")
      .split(",")
      .map((u) => u.trim())
      .filter((u) => /^[A-Za-z0-9_-]{1,32}$/.test(u))
      .slice(0, 40);
    const users = allNames(token, named, clients).sort();
    // Online on the hotspot but not connected to Wi-Fi right now (phone turned Wi-Fi off).
    const away = (query.get("away") ?? "")
      .split(",")
      .map((u) => u.trim())
      .filter((u) => users.includes(u))
      .sort();
    noteActiveUsers(token, clients, users, query.has("away") ? away : null);
  }
  return new Response(pingAnswer(token, query.get("q") === "1"), { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
