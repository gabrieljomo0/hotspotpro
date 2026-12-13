import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { cleanHandle, handleProblem, publicPagesOn } from "@/server/handle";
import { addAudit, getTenant, updateTenant } from "@/server/store";

// The owner's web address name (Settings -> Sites).
//   GET            { handle, pagesOn }   pagesOn: whether HotspotPro has switched public pages on
//   PUT { handle } choose or change it ("" clears it)
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session?.tid) return NextResponse.json({ message: "Sign in first." }, { status: 401 });
  return NextResponse.json({ handle: getTenant(session.tid)?.handle ?? "", pagesOn: publicPagesOn() }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const session = sessionFromRequest(request);
  if (!session?.tid || session.role !== "admin") return NextResponse.json({ message: "Only the business owner can change this." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { handle?: string };
  const handle = cleanHandle(body.handle);
  if (handle) {
    const problem = handleProblem(handle, session.tid);
    if (problem) return NextResponse.json({ message: problem }, { status: 400 });
  }
  updateTenant(session.tid, { handle: handle || undefined });
  addAudit({ type: "settings", text: `${session.email} set the business web address name to "${handle || "(none)"}"`, actor: session.email });
  return NextResponse.json({ handle, pagesOn: publicPagesOn() });
}
