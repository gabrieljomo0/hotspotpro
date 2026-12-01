import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { beatOf, getState, jobsFor, outageLogOf, routerLogsOf } from "@/server/store";

// Admin: everything happening on one router, newest first — the router's own log (sent with each
// check-in) plus HotspotPro's events for it (commands sent and their result, times it went offline).
//   GET ?ip=<router ip>
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  const routers = getState("routers")?.value;
  const router = Array.isArray(routers) ? (routers as { ip?: string; provisioningToken?: string }[]).find((r) => r && r.ip === ip) : undefined;
  const token = router?.provisioningToken;
  if (!token) return NextResponse.json({ message: "This router has no setup link yet, so it cannot send its log." }, { status: 404 });

  const log = routerLogsOf(token)
    .slice()
    .reverse()
    .map((l) => ({ kind: "router" as const, at: l.at, time: l.time, topics: l.topics, message: l.message }));

  const events: { kind: "hotspotpro"; at: string; level: "info" | "warning" | "error"; message: string }[] = [];
  for (const job of jobsFor(token)) {
    const first = job.script.split("\n").find((line) => line.trim())?.trim() ?? "";
    const what = first.length > 90 ? `${first.slice(0, 90)}…` : first;
    events.push({ kind: "hotspotpro", at: job.at, level: "info", message: `Command queued by ${job.by}: ${what}` });
    if (job.finishedAt) {
      events.push({
        kind: "hotspotpro",
        at: job.finishedAt,
        level: job.status === "failed" ? "error" : job.status === "expired" ? "warning" : "info",
        message:
          job.status === "failed"
            ? `Router reported an error running: ${what}`
            : job.status === "expired"
              ? `Not sent (router was offline too long, or a newer copy ran): ${what}`
              : `Router ran: ${what}`,
      });
    }
  }
  for (const o of outageLogOf(token)) {
    const minutes = Math.max(1, Math.round((Date.parse(o.to) - Date.parse(o.from)) / 60000));
    events.push({ kind: "hotspotpro", at: o.from, level: "warning", message: "Router stopped checking in (offline or no internet)." });
    events.push({ kind: "hotspotpro", at: o.to, level: "info", message: `Router is back online after about ${minutes} min.` });
  }
  events.sort((a, b) => b.at.localeCompare(a.at));

  return NextResponse.json({ lastCheckIn: beatOf(token), log, events: events.slice(0, 300) }, { headers: { "Cache-Control": "no-store" } });
}
