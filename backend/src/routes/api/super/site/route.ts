import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { ispSettings, saveIspSettings } from "@/server/ispSubscriptions";
import { LANDING_PARTS, saveSite, setCharging, showPart, siteView } from "@/server/siteSettings";
import { setSiteBlockPlan } from "@/server/siteBlock";

// Super admin → Website. GET: the menu, extra links, pricing and charging switch.
// POST { action: "show", key, on } | { action: "save", nav?, customNav?, pricing? } | { action: "charging", on } | { action: "siteblock", on?, price?, freeDays? }

/** The website settings, with the ISP section's own switch among the parts of the page. */
function view() {
  const v = siteView(), isp = ispSettings();
  return { ...v, nav: { ...v.nav, isp: isp.on && isp.landing }, ispOpen: isp.on };
}

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(view());
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; key?: unknown; nav?: unknown; customNav?: unknown; pricing?: unknown; on?: unknown; price?: unknown; freeDays?: unknown };
  if (body.action === "siteblock") {
    const result = setSiteBlockPlan({
      on: typeof body.on === "boolean" ? body.on : undefined,
      price: body.price === undefined ? undefined : Number(body.price),
      freeDays: body.freeDays === undefined ? undefined : Number(body.freeDays),
    });
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    if (typeof body.on === "boolean") addAudit({ type: "billing", text: body.on ? "Switched ON charging for Site blocking" : "Switched OFF charging: Site blocking is free for every business", actor: guard.email });
    return NextResponse.json(siteView());
  }
  if (body.action === "show") {
    const part = LANDING_PARTS.find((p) => p.key === body.key), on = body.on === true;
    if (!part) return NextResponse.json({ message: "Unknown part of the page." }, { status: 400 });
    if (part.key === "isp") {
      if (on && !ispSettings().on) return NextResponse.json({ message: "Switch ISP subscriptions on first, on its own page." }, { status: 409 });
      saveIspSettings({ landing: on });
    } else showPart(part.key, on);
    addAudit({ type: "site", text: `Landing page: ${part.label} ${on ? "shown" : "hidden"}`, actor: guard.email });
    return NextResponse.json(view());
  }
  if (body.action === "save") {
    const result = saveSite(body);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: "Changed the website menu or pricing", actor: guard.email });
    return NextResponse.json(view());
  }
  if (body.action === "charging") {
    const on = body.on === true;
    const view = setCharging(on);
    addAudit({ type: "billing", text: on ? "Switched ON charging businesses (subscriptions)" : "Switched OFF charging: HotspotPro is free for every business", actor: guard.email });
    return NextResponse.json(view);
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
