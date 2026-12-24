import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { billingCurrency, paystackEnabled } from "@/server/billing";
import { SITE_BLOCK_MAX, blockSettings, cleanDomain, siteBlockAccess, siteBlockPlan } from "@/server/siteBlock";
import { addAudit, currentTenantId, setState } from "@/server/store";

// Settings → Site blocking (business owner and admins).
//   GET  -> the list, the adult filter, and whether the add-on is free / in its free days / paid / expired
//   POST { protect?, adult?, domains? } -> save (each address is cleaned: "https://www.x.com/a" becomes "x.com")
function me(request: Request) {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  return session?.role === "admin" && tenantId ? { tenantId, by: session.email ?? "admin" } : null;
}

function view(tenantId: string) {
  const plan = siteBlockPlan();
  return {
    ...blockSettings(),
    max: SITE_BLOCK_MAX,
    access: siteBlockAccess(tenantId),
    plan: { charging: plan.charging, price: plan.price, freeDays: plan.freeDays, currency: billingCurrency(), payOnline: paystackEnabled() },
  };
}

export async function GET(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  return NextResponse.json(view(m.tenantId), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { protect?: unknown; adult?: unknown; domains?: unknown };
  const before = blockSettings();
  let domains = before.domains;
  if (body.domains !== undefined) {
    if (!Array.isArray(body.domains)) return NextResponse.json({ message: "Send a list of website addresses." }, { status: 400 });
    const bad = body.domains.filter((d) => !cleanDomain(d));
    if (bad.length) return NextResponse.json({ message: `Not a website address: ${String(bad[0]).slice(0, 80)}` }, { status: 400 });
    domains = [...new Set(body.domains.map((d) => cleanDomain(d) as string))];
    if (domains.length > SITE_BLOCK_MAX) return NextResponse.json({ message: `At most ${SITE_BLOCK_MAX} sites.` }, { status: 400 });
  }
  const adult = body.adult === undefined ? before.adult : body.adult === true;
  const protect = body.protect === undefined ? before.protect : body.protect === true;
  setState("siteBlocking", { adult, protect, domains }, m.by);
  addAudit({ type: "settings", text: `Site blocking: ${domains.length} site(s) blocked, adult filter ${adult || protect ? "on" : "off"}, torrents and piracy ${protect ? "blocked" : "allowed"}.`, tenantId: m.tenantId, actor: m.by });
  return NextResponse.json(view(m.tenantId));
}
