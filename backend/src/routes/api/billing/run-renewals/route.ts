import { NextResponse } from "next/server";
import { runAutoRenewals } from "@/server/billing";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin: run automatic renewals now (normally every hour). { force: true } ignores the 12-hour wait.
export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { force?: boolean };
  const charged = await runAutoRenewals(Date.now(), body.force === true);
  return NextResponse.json({ ok: true, charged });
}
