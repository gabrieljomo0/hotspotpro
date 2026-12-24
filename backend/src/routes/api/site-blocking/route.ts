import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { billingCurrency, paystackEnabled } from "@/server/billing";
import { SITE_BLOCK_MAX, blockSettings, blockableRouters, cleanDomain, saveBlockSettings, siteBlockAccess, siteBlockPlan } from "@/server/siteBlock";
import { addAudit, currentTenantId } from "@/server/store";

// Site blocking, set for each router on its own (business owner and admins).
//   GET             -> every router with what it blocks, and whether the add-on is free / in its free days / paid / expired
//   GET ?router=ip  -> that router's switches and list as well
//   POST { router, protect?, adult?, domains? } -> save (each address is cleaned: "https://www.x.com/a" becomes "x.com")
function me(request: Request) {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  return session?.role === "admin" && tenantId ? { tenantId, by: session.email ?? "admin" } : null;
}

function view(tenantId: string, router?: string) {
  const plan = siteBlockPlan();
  return {
    ...(router ? blockSettings(router) : {}),
    routers: blockableRouters().map((r) => {
      const s = blockSettings(r.ip);
      return { ...r, protect: s.protect, adult: s.adult || s.protect, count: s.domains.length };
    }),
    max: SITE_BLOCK_MAX,
    access: siteBlockAccess(tenantId),
    plan: { charging: plan.charging, price: plan.price, freeDays: plan.freeDays, currency: billingCurrency(), payOnline: paystackEnabled() },
  };
}

export async function GET(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const router = new URL(request.url).searchParams.get("router");
  if (router && !blockableRouters().some((r) => r.ip === router)) return NextResponse.json({ message: "This router was not found." }, { status: 404 });
  return NextResponse.json(view(m.tenantId, router ?? undefined), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { router?: unknown; protect?: unknown; adult?: unknown; domains?: unknown };
  const router = blockableRouters().find((r) => r.ip === body.router);
  if (!router) return NextResponse.json({ message: "Choose the router these sites are blocked on." }, { status: 400 });
  const before = blockSettings(router.ip);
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
  saveBlockSettings(router.ip, { adult, protect, domains }, m.by);
  addAudit({ type: "settings", text: `Site blocking on ${router.name}: ${domains.length} site(s) blocked, adult filter ${adult || protect ? "on" : "off"}, torrents and piracy ${protect ? "blocked" : "allowed"}.`, tenantId: m.tenantId, actor: m.by });
  return NextResponse.json(view(m.tenantId, router.ip));
}
