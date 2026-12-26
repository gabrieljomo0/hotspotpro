import { NextResponse } from "next/server";
import { canWrite } from "@/server/access";
import { sessionFromRequest } from "@/server/auth";
import { answerUnused } from "@/server/unusedVouchers";

// The owner's answer to "these vouchers were not used for 3 months".   POST { action: "keep" | "delete" }
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  if (session.ro || session.st || session.role !== "admin" || !canWrite(session, "vouchers")) return NextResponse.json({ message: "Only the business owner can do this." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { action?: unknown };
  if (body.action !== "keep" && body.action !== "delete") return NextResponse.json({ message: "Unknown action." }, { status: 400 });
  return NextResponse.json({ count: answerUnused(body.action) });
}
