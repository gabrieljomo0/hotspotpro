import { NextResponse } from "next/server";
import { sessionFromRequest } from "./auth";
import { currentTenantId } from "./store";

/** Paying for the subscription: the business owner (or the person looking after it), never system users or agents. */
export function billingSession(request: Request): { tenantId: string; actor: string } | { denied: NextResponse } {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  if (!session || session.role !== "admin" || session.st || !tenantId) {
    return { denied: NextResponse.json({ message: "Only the business owner can manage the subscription." }, { status: 403 }) };
  }
  if (session.ro) return { denied: NextResponse.json({ message: "View-only access." }, { status: 403 }) };
  return { tenantId, actor: session.sub };
}
