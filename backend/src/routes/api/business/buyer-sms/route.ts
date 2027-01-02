import { NextResponse } from "next/server";
import { canWrite } from "@/server/access";
import { sessionFromRequest } from "@/server/auth";
import { buyerSmsView, saveBuyerSms } from "@/server/buyerSms";
import { featureOn } from "@/server/features";
import { limited } from "@/server/limit";
import { currentTenantId } from "@/server/store";

// What online buyers are texted, and the sender name asked for.   GET -> it   PUT { message, name } -> save, and ask for a new name
const allowed = (request: Request) => {
  const session = sessionFromRequest(request);
  return session && session.role === "admin" && canWrite(session, "notificationSettings") && featureOn("buyer-sms", currentTenantId(), session) ? session : null;
};
const no = () => NextResponse.json({ message: "You cannot change this." }, { status: 403 });

export async function GET(request: Request) {
  return allowed(request) ? NextResponse.json(buyerSmsView(), { headers: { "Cache-Control": "no-store" } }) : no();
}
export async function PUT(request: Request) {
  const session = allowed(request);
  if (!session || session.ro) return no();
  if (limited(`buyer-sms|${currentTenantId()}`, 20, 10 * 60_000)) return NextResponse.json({ message: "Too many changes. Wait a few minutes." }, { status: 429 });
  const r = saveBuyerSms((await request.json().catch(() => ({}))) as Record<string, unknown>, session.email ?? session.sub);
  return "error" in r ? NextResponse.json({ message: r.error }, { status: 400 }) : NextResponse.json(buyerSmsView());
}
