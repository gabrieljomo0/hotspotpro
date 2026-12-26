import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { isCloudRow, isLoginGateway } from "@/server/cloudGateway";
import { portalConfigFor } from "@/server/hotspotPages";
import { loginDnsFromName } from "@/server/routeros";
import { routerRows } from "@/server/routerUsage";
import { currentTenantIsPro, getState, platformSettings } from "@/server/store";

// What a printed voucher says besides its code: for each router the business name on it and the address that opens
// its login page, and whether "Powered by HotspotPro" is printed (not for a business that has its own brand).
export async function GET(request: Request) {
  if (!sessionFromRequest(request)) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
  const business = text((getState("branding")?.value as { businessName?: string } | undefined)?.businessName);
  const routers = Object.fromEntries(routerRows().map((r) => {
    const row = r as unknown as { ip: string; name?: string; dnsName?: string; provisioningToken?: string };
    // Only a MikroTik we set up has the address.
    const mikrotik = !!row.provisioningToken && !isCloudRow(r) && !isLoginGateway(r);
    return [row.ip, { name: text(portalConfigFor(null, row.ip).businessNameOverride) || business, address: mikrotik ? `http://${loginDnsFromName(row.name ?? "", row.dnsName)}` : "" }];
  }));
  return NextResponse.json({ business, brand: !currentTenantIsPro(), watermark: !currentTenantIsPro() && !platformSettings().watermarkOff, routers }, { headers: { "Cache-Control": "no-store" } });
}
