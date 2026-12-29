import { platformGroups } from "@/server/community";
import { region } from "@/server/region";
import { NextResponse } from "next/server";
import { lockedContact } from "@/server/supportContact";
import { portalConfigFor, portalDesign, voucherOnlyLogin } from "@/server/hotspotPages";
import { deviceRule, type Pkg, list, packageText, priceOf, slowSpeed, soldOnLoginPage } from "@/server/packages";
import { payCountry, paymentMode } from "@/server/payments";
import { currentTenantId, getProvision, getState, tenantOfToken } from "@/server/store";
import { trialSettings } from "@/server/freeTrial";
import { liveFor } from "@/server/announcements";
import { portalDeactivated } from "@/server/accessGate";
import { notePortalHit } from "@/server/cloudGateway";
import { autoRenewOn, runningOutOn } from "@/server/runningOut";
import { loyaltyFor, rewardsOn } from "@/server/loyalty";

/** Pictures get their own address (see /api/portal/image), so the settings stay small and the page opens quickly. */
function withPictureLinks(design: ReturnType<typeof portalDesign>, token: string | null) {
  if (!token) return design;
  const link = (kind: string, data: string, id = "") => {
    if (!data) return "";
    let hash = data.length;
    for (let i = 0; i < data.length; i += 7) hash = (hash * 33 + data.charCodeAt(i)) >>> 0;
    return `/api/portal/image?rt=${encodeURIComponent(token)}&kind=${kind}${id ? `&id=${id}` : ""}&v=${hash.toString(36)}`;
  };
  return {
    ...design,
    logoImage: link("logo", design.logoImage),
    backgroundImage: link("background", design.backgroundImage),
    adverts: design.adverts.map((a) => ({ ...a, image: link("ad", a.image, a.id) })),
    advert: design.advert ? { ...design.advert, image: link("advert", design.advert.image) } : null,
  };
}

/** "10 Mbps", or "10 Mbps, 1 Mbps after 5 GB" when the package slows down. */
const speedText = (p: Pkg) => {
  const slow = slowSpeed({ packageName: p.name }, p);
  return `${p.downloadMbps} Mbps${slow ? `, ${slow.down} Mbps after ${p.fupValue} ${p.fupUnit}` : ""}`;
};

const publicTrial = (t: ReturnType<typeof trialSettings>) => (t ? { button: t.button, top: t.top, verifyPhone: t.verifyPhone } : null);

// Public: what a customer on the WiFi portal may buy (packages for the router
// they are connected to, and whether online payment is available).
export async function GET(request: Request) {
  const url = new URL(request.url);
  let routerIp = url.searchParams.get("router");
  const token = url.searchParams.get("rt");
  if (token) {
    const routers = getState("routers")?.value;
    const match = Array.isArray(routers) ? (routers as { ip: string; provisioningToken?: string }[]).find((r) => r.provisioningToken === token) : undefined;
    if (match) routerIp = match.ip;
    else if (!getProvision(token)) routerIp = routerIp ?? null;
  }
  const packages = list<Pkg>("packages")
    .filter((p) => soldOnLoginPage(p, routerIp))
    // Featured first, then the order set on the Packages page, then the cheapest.
    .sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || priceOf(a) - priceOf(b))
    .map((p) => ({
      id: p.id,
      name: p.name,
      speed: speedText(p),
      validity: packageText(p),
      ...(p.limitBy === "data" ? { noTimeLimit: true } : {}),
      validityDays: p.durationUnit === "Days" ? p.durationValue : p.durationUnit === "Weeks" ? p.durationValue * 7 : p.durationUnit === "Months" ? p.durationValue * 30 : 0,
      validityHours: p.durationUnit === "Hours" ? p.durationValue : p.durationUnit === "Minutes" ? Math.max(1, Math.round(p.durationValue / 60)) : undefined,
      price: priceOf(p),
      ...(p.featured ? { popular: true } : {}),
      devices: deviceRule(p).devices,
    }));
  let hotspotLogin = "http://10.10.0.1/login";
  if (token) {
    const routers = getState("routers")?.value;
    const match = Array.isArray(routers)
      ? (routers as { ip: string; provisioningToken?: string; hotspotGatewayIp?: string }[]).find((r) => r.provisioningToken === token)
      : undefined;
    const gateway = match?.hotspotGatewayIp?.trim();
    if (gateway && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(gateway)) hotspotLogin = `http://${gateway}/login`;
  }
  // Cloud Gateway: which brand of access point runs this login, and its login address if typed in.
  // brand: only for gateways made before devices carried their own brand; new ones say it in the address.
  let cloud: { brand: string | null; loginUrl: string | null } | null = null;
  if (token) {
    const routers = getState("routers")?.value;
    const row = Array.isArray(routers)
      ? (routers as { provisioningToken?: string; vendor?: string; cloudBrand?: string; cloudLoginUrl?: string }[]).find((r) => r.provisioningToken === token)
      : undefined;
    if (row?.vendor === "Cloud") {
      cloud = { brand: row.cloudBrand || null, loginUrl: /^https?:\/\//.test(row.cloudLoginUrl ?? "") ? row.cloudLoginUrl! : null };
    }
    if (row) notePortalHit(token);
  }
  const place = region();
  return NextResponse.json({
    currency: { code: place.currency, symbol: place.symbol },
    customersGroupLink: platformGroups().clients || null,
    routerIp,
    cloud,
    packages,
    payments: paymentMode(routerIp),
    // Outside Ghana: how customers pay in this country (null = Ghana's Mobile Money check).
    payCountry: payCountry(paymentMode(routerIp)),
    authMethod: token && voucherOnlyLogin(token) ? "PIN Only" : "Username & Password",
    // Fallback when the phone opened /portal without MikroTik login= query params.
    hotspotLogin,
    // The captive portal template and branding chosen for this router's site.
    design: withPictureLinks(portalDeactivated(routerIp) ? { ...portalDesign(token, routerIp), ...lockedContact(portalConfigFor(token, routerIp)) } : portalDesign(token, routerIp), token && currentTenantId() === tenantOfToken(token) ? token : null),
    // Returning phones can earn a free voucher: the page asks /api/portal/reward about this phone.
    rewards: !!routerIp && rewardsOn() && loyaltyFor(routerIp).enabled,
    // The page asks /api/portal/running-out whether this phone's voucher is about to finish; auto renew can be ticked when buying.
    runningOut: !!routerIp && runningOutOn(),
    autoRenew: !!routerIp && autoRenewOn(routerIp),
    trial: publicTrial(trialSettings(portalConfigFor(token, routerIp), routerIp)),
    // The subscription ran out (on the flat fee: this router's own): customers are told to contact support, nothing can be bought.
    deactivated: portalDeactivated(routerIp),
    // Notices and adverts the platform sent to this business's captive portal.
    notices: liveFor("portal", currentTenantId()),
  }, { headers: { "Cache-Control": "no-store" } });
}
