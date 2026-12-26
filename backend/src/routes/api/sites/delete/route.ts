import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { deleteSite } from "@/server/sites";
import { scopeOf, staffConfigures, staffOf } from "@/server/staff";

// Configuration → Sites → Delete. POST { id }. The routers of the site stay (see server/sites.ts).
const no = (message: string, status: number) => NextResponse.json({ message }, { status });

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return no("Admin only.", 401);
  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  if (session.ro) return no("You can only look at this business.", 403);
  if (session.st) {
    const staff = staffOf(session);
    if (!staff || !staffConfigures(staff)) return no("Your role cannot delete a site.", 403);
    const scope = scopeOf(staff);
    if (!scope.all && !(staff.siteIds ?? []).map(String).includes(id)) return no("This site is not one of yours.", 403);
  }
  const gone = deleteSite(id);
  return gone ? NextResponse.json({ ok: true, ...gone }) : no("This site was already deleted.", 404);
}
