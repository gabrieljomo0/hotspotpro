import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { featuresFor } from "@/server/features";
import { runningOutSettings, saveRunningOut } from "@/server/runningOut";
import { staffOf, staffPerms } from "@/server/staff";
import { currentTenantId } from "@/server/store";

// The business's settings for warning customers whose time or data is about to finish.
//   GET → { settings, released }     PUT { …settings }
function may(request: Request, write: boolean) {
  const session = sessionFromRequest(request);
  if (!session) return { error: "Not signed in.", status: 401 };
  if (session.role !== "admin" || (write && session.ro)) return { error: "Only the business owner can do this.", status: 403 };
  if (session.st) { const staff = staffOf(session); if (!staff || !staffPerms(staff).settings) return { error: "You are not allowed to do this. Ask the business owner.", status: 403 }; }
  return null;
}
const view = () => ({ settings: runningOutSettings(), released: featuresFor(currentTenantId()).includes("running-out") });

export async function GET(request: Request) {
  const no = may(request, false);
  return no ? NextResponse.json({ message: no.error }, { status: no.status }) : NextResponse.json(view(), { headers: { "Cache-Control": "no-store" } });
}
export async function PUT(request: Request) {
  const no = may(request, true);
  if (no) return NextResponse.json({ message: no.error }, { status: no.status });
  saveRunningOut((await request.json().catch(() => ({}))) as Record<string, unknown>);
  return NextResponse.json(view());
}
