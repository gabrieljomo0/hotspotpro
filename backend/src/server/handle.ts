// A business's web address name (Settings -> Sites), e.g. hotspotpro.../b/jnetwifi.
// The owner can always choose it. Whether the address opens a public page is the super admin's switch
// (Super admin -> Settings -> Public business pages), off until switched on.

import { type Pkg, packageText } from "./packages";
import { toInternational } from "./sms";
import { getState, listAccounts, listTenants, platformSettings, withTenant, type TenantRecord } from "./store";

export const HANDLE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
// Names that would clash with the app's own pages or mislead people.
const RESERVED = new Set([
  "admin", "super-admin", "superadmin", "api", "login", "dashboards", "dashboard", "portal", "agent", "agents", "agent-apply",
  "installers", "installer", "learn", "subscribe", "privacy", "terms", "support", "help", "hotspotpro", "www", "app", "b",
]);

export function cleanHandle(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
}

/** Why a name cannot be used, or "" if it can. */
export function handleProblem(handle: string, tenantId: string): string {
  if (!HANDLE.test(handle)) return "Use 3 to 30 letters, numbers or dashes (no dash at the start or end).";
  if (RESERVED.has(handle)) return "That name is reserved. Try another.";
  if (listTenants().some((t) => t.id !== tenantId && t.handle === handle)) return "Another business already uses that name.";
  return "";
}

export function publicPagesOn(): boolean {
  return (platformSettings() as { publicPages?: boolean }).publicPages === true;
}

export function tenantByHandle(handle: string): TenantRecord | null {
  const h = cleanHandle(handle);
  return listTenants().find((t) => t.handle === h && t.status === "active") ?? null;
}

/**
 * Businesses that signed up before Dec 2026 were saved with the site owner's own support number
 * (it used to be the built-in default). It is not theirs, so their page does not show it.
 */
export function siteOwnersNumber(tenantId: string): string | null {
  const owner = listAccounts().find((a) => a.role === "superadmin")?.tenantId;
  if (!owner || owner === tenantId) return null;
  const b = withTenant(owner, () => (getState("branding")?.value ?? {}) as { supportNumber?: string });
  return b.supportNumber ? String(b.supportNumber) : null;
}

/** What the public page shows: name, contacts, WhatsApp group and the packages on sale. */
export function publicBusiness(tenant: TenantRecord) {
  const owners = siteOwnersNumber(tenant.id);
  return withTenant(tenant.id, () => {
    const b = (getState("branding")?.value ?? {}) as Record<string, unknown>;
    const region = (getState("region")?.value ?? {}) as { country?: string; area?: string; city?: string };
    const links = (getState("communityLinks")?.value ?? {}) as { customers?: string };
    const pkgs = getState("packages")?.value;
    const packages = (Array.isArray(pkgs) ? (pkgs as Record<string, unknown>[]) : [])
      .filter((p) => (p.status ?? "Active") === "Active")
      .slice(0, 30)
      .map((p) => ({ name: String(p.name ?? ""), price: String(p.price ?? ""), duration: p.durationValue || p.limitBy === "data" ? packageText(p as unknown as Pkg) : "" }));
    const number = String(b.supportNumber ?? "");
    // With the country code, so the Call and WhatsApp buttons work from any phone.
    const intl = (p: string) => (/\d/.test(p) ? `+${toInternational(p)}` : "");
    return {
      name: String(b.businessName || tenant.name),
      phone: number === owners ? "" : intl(number),
      whatsapp: intl(String(b.whatsappNumber ?? "")),
      email: b.supportEmail === "support@hotspotpro.com" ? "" : String(b.supportEmail ?? ""),
      place: [region.city, region.area, region.country].filter(Boolean).join(", "),
      group: typeof links.customers === "string" ? links.customers : "",
      packages,
    };
  });
}
