import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { clientIp, limited } from "@/server/limit";
import { payoutCallback, payouts } from "@/server/payouts";
import { webhookSecret } from "@/server/payments";
import { addEvent, listTenants, withTenant } from "@/server/store";

// Hubtel's callback for an agent payout (Send Money). Callbacks are not signed, so it is only a hint:
// we ask Hubtel's status API what really happened before marking anything paid.
export async function POST(request: Request) {
  const given = new URL(request.url).searchParams.get("secret") ?? "";
  const expected = webhookSecret();
  const trusted = given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!trusted && limited(`hook|${clientIp(request)}`, 120, 60_000)) return NextResponse.json({ message: "Too many requests." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { ResponseCode?: string; Data?: { ClientReference?: string } } | null;
  const ref = String(body?.Data?.ClientReference ?? "");
  const tenant = ref ? listTenants().find((t) => withTenant(t.id, () => payouts().some((p) => p.id === ref))) : undefined;
  if (tenant || trusted) addEvent({ tenantId: tenant?.id ?? null, id: crypto.randomUUID(), source: "hubtel", receivedAt: new Date().toISOString(), verified: trusted, headers: {}, body });
  if (tenant) await withTenant(tenant.id, () => payoutCallback(ref));
  return NextResponse.json({ received: true });
}
