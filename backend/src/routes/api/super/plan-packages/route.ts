import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { siteView } from "@/server/siteSettings";
import { planCatalog, planPackages, savePackages } from "@/server/planPackages";

// Super admin → Hotspot plans → Ready-made setups.
// GET: the setups, every item they can use, and the prices. POST { packages } saves; { reset: true } goes back to the defaults.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const prices = siteView().planPrices;
  return NextResponse.json({ ...planPackages(prices), catalog: planCatalog(prices, true), prices });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { packages?: unknown; reset?: boolean };
  const result = savePackages(body.reset ? null : body.packages, siteView().planPrices);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  addAudit({ type: "site", text: body.reset ? "Hotspot Plan setups set back to the defaults" : "Saved the Hotspot Plan ready-made setups", actor: guard.email });
  return NextResponse.json(result);
}
