import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { activityPage } from "@/server/activity";
import { listAudit } from "@/server/store";

// ?view=all: everything from every business, its agents and the super admin, newest first:
//   &clients=1 (only businesses built by installers)
//   &from=&to= (ms) &tenant= &group=business|agent|super|other &q= &limit=
// Without it: only the platform's activity log (sign-ups, sign-ins, suspensions, deletions, "view as", settings).
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const query = new URL(request.url).searchParams;
  if (query.get("view") === "all") {
    const n = (key: string) => (query.get(key) ? Number(query.get(key)) || 0 : undefined);
    return NextResponse.json(
      activityPage({ from: n("from"), to: n("to"), tenantId: query.get("tenant") || undefined, clients: query.get("clients") === "1", group: query.get("group") ?? "", q: query.get("q") ?? "", limit: Math.min(5000, Math.max(1, n("limit") ?? 100)) }),
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const limit = Math.min(1000, Number(query.get("limit") ?? 200) || 200);
  return NextResponse.json({ entries: listAudit(limit) });
}
