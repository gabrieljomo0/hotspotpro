import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { portalConfigFor } from "@/server/hotspotPages";
import { loginDnsFromName } from "@/server/routeros";
import { portalOrigin, publicOrigin } from "@/server/provision";
import { routerRows } from "@/server/routerUsage";
import { hasOwnLogin, scanId } from "@/server/scan";
import { currentTenantId, currentTenantIsPro, getState, platformSettings } from "@/server/store";

// What a printed voucher says besides its code: for each router its own name, its site's and the
// business name on it, which of them the owner wants printed, the address that opens its login page, whether that page
// asks for one code or for a username and password, the address a QR code on it opens (followed by # and the code), and whether the small HotspotPro watermark is printed (off unless the super admin switches it on).
export async function GET(request: Request) {
  if (!sessionFromRequest(request)) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
  const branding = (getState("branding")?.value ?? {}) as { businessName?: string; showNameOnVouchers?: boolean; voucherName?: string; voucherOwnName?: string };
  const business = text(branding.businessName);
  // The router's name unless the owner chose another one (agents cannot read that setting themselves).
  const use = ["router", "site", "business", "own", "none"].includes(branding.voucherName ?? "") ? branding.voucherName : branding.showNameOnVouchers === false ? "none" : "router";
  const sites = getState("businessLocations")?.value;
  const siteName = new Map((Array.isArray(sites) ? (sites as { id?: string; name?: string }[]) : []).map((s) => [s?.id, text(s?.name)]));
  const customs = new Set<string>();
  const routers = Object.fromEntries(routerRows().map((r) => {
    const row = r as unknown as { ip: string; name?: string; siteId?: string; dnsName?: string; provisioningToken?: string };
    // Only a MikroTik we set up has the address.
    const mikrotik = hasOwnLogin(r);
    // One code, or a username and password? Null: nobody has set up its login page yet.
    const login = portalConfigFor(null, row.ip).authMethod;
    // A custom name typed for the login page, unless another name was picked there since.
    const page = portalConfigFor(null, row.ip) as { businessNameOverride?: string; portalNameFrom?: string };
    const custom = !page.portalNameFrom || page.portalNameFrom === "own" ? text(page.businessNameOverride) : "";
    if (custom) customs.add(custom);
    return [row.ip, { pin: login === undefined ? null : login === "PIN Only", router: text(row.name?.split(" (")[0]), site: siteName.get(row.siteId) ?? "", name: custom || business, address: mikrotik ? `http://${loginDnsFromName(row.name ?? "", row.dnsName)}` : "" }];
  }));
  return NextResponse.json({ business, use, own: text(branding.voucherOwnName) || (customs.size === 1 ? [...customs][0] : ""), scan: `${portalOrigin(publicOrigin(request))}/v/${scanId(currentTenantId() ?? "")}`, watermark: !currentTenantIsPro() && platformSettings().watermarkOn === true, routers }, { headers: { "Cache-Control": "no-store" } });
}
