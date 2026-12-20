import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { saveSite, setCharging, siteView } from "@/server/siteSettings";
import { setSiteBlockPlan } from "@/server/siteBlock";

// Super admin → Website. GET: the menu, extra links, pricing and charging switch.
// POST { action: "save", nav?, customNav?, pricing? } | { action: "charging", on } | { action: "siteblock", on?, price?, freeDays? }

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(siteView());
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; nav?: unknown; customNav?: unknown; pricing?: unknown; on?: unknown; price?: unknown; freeDays?: unknown };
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
  if (body.action === "save") {
    const result = saveSite(body);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: "Changed the website menu or pricing", actor: guard.email });
    return NextResponse.json(result.site);
  }
  if (body.action === "charging") {
    const on = body.on === true;
    const view = setCharging(on);
    addAudit({ type: "billing", text: on ? "Switched ON charging businesses (subscriptions)" : "Switched OFF charging: HotspotPro is free for every business", actor: guard.email });
    return NextResponse.json(view);
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
