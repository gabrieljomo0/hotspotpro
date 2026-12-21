import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { findSub } from "@/server/ispSubscriptions";
import { currentTenantId } from "@/server/store";

/** The business behind this request, when the owner is signed in (not agents, view-only or system users). */
export function ownerTenant(request: Request): string | null {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  return session && session.role === "admin" && !session.st && !session.ro && tenantId ? tenantId : null;
}

/** A subscription by its id and private key (?id=&k=, or in the body), or the signed-in business's own. */
export function subFrom(request: Request, body: { id?: unknown; k?: unknown } = {}) {
  const url = new URL(request.url);
  const id = String(body.id ?? url.searchParams.get("id") ?? "");
  const key = String(body.k ?? url.searchParams.get("k") ?? "");
  const sub = findSub(id, key || null, ownerTenant(request));
  return sub ? { sub } : { denied: NextResponse.json({ message: "This subscription link is not valid." }, { status: 404 }) };
}
