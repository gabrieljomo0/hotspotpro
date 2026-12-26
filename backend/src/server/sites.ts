// Deleting a site (Configuration → Sites). Only the group goes: its routers, access points and packages stay and keep
// working, so what was set for the site as a whole (login page, Wi-Fi name, payment account, sender name, who may
// see it) is first handed to each of its routers.
import { logActivity } from "./packages";
import { getState, setState } from "./store";

type Row = Record<string, unknown>;

const rows = (key: string): Row[] => {
  const v = getState(key)?.value;
  return Array.isArray(v) ? (v as Row[]) : [];
};
const map = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {});
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Saves a list only when a row of it changed. */
function patch(key: string, change: (row: Row) => Row) {
  const before = rows(key);
  const after = before.map((row) => (row && typeof row === "object" ? change(row) : row));
  if (after.some((row, i) => row !== before[i])) setState(key, after, "server");
}

/** Hands the site's entry of a { siteId | routerIp: … } map to its routers that have none of their own. */
function handDown(sites: Record<string, unknown>, routers: Record<string, unknown>, id: string, ips: string[]) {
  const own = sites[id];
  delete sites[id];
  if (own !== undefined) for (const ip of ips) if (!Object.hasOwn(routers, ip)) routers[ip] = own;
  return own !== undefined;
}

export function deleteSite(id: string): { name: string; routers: number } | null {
  const site = rows("businessLocations").find((s) => s?.id === id);
  if (!site) return null;
  const ips = rows("routers").filter((r) => r?.siteId === id && r.ip).map((r) => String(r.ip));

  // The login page is kept per site, or per router when it has no site. A router on a site uses the site's page,
  // so that one replaces an older page of its own.
  const pages = map(getState("captivePortalConfigs")?.value);
  if (Object.hasOwn(pages, id)) {
    for (const ip of ips) pages[ip] = pages[id];
    delete pages[id];
    setState("captivePortalConfigs", pages, "server");
  }

  const accounts = map(getState("paymentAccounts")?.value);
  const accountSites = map(accounts.sites), accountRouters = map(accounts.routers);
  if (handDown(accountSites, accountRouters, id, ips)) setState("paymentAccounts", { ...accounts, sites: accountSites, routers: accountRouters }, "server");

  const names = map(getState("senderNames")?.value);
  const nameSites = map(names.sites), nameRouters = map(names.routers);
  if (handDown(nameSites, nameRouters, id, ips)) setState("senderNames", { ...names, sites: nameSites, routers: nameRouters }, "server");

  const wifi = site.ssidMode === "siteWide" ? text(site.siteWideSsid) || text(site.name) : "";
  patch("routers", (r) => (r.siteId === id ? { ...r, siteId: null, ...(wifi && !text(r.wifiSsid) ? { wifiSsid: wifi } : {}) } : r));
  patch("accessPoints", (a) => (a.siteId === id ? { ...a, siteId: null } : a));
  patch("installers", (i) => (i.assignedSiteId === id ? { ...i, assignedSiteId: null } : i));
  // People who were given the site keep its routers, and get no others.
  patch("systemUsers", (u) => {
    const sites = Array.isArray(u.siteIds) ? u.siteIds.map(String) : [];
    if (!sites.includes(id)) return u;
    const mine = Array.isArray(u.routerIps) ? u.routerIps.map(String) : [];
    return { ...u, siteIds: sites.filter((s) => s !== id), routerIps: [...new Set([...mine, ...ips])] };
  });
  // A package made for this site stays on its routers only.
  patch("packages", (p) => {
    if (p.applySiteId !== id) return p;
    const on = Array.isArray(p.routerIps) ? p.routerIps : [];
    return { ...p, applySiteId: null, routerIps: on.length || p.applyToAllSites === true ? on : ips };
  });

  setState("businessLocations", rows("businessLocations").filter((s) => s?.id !== id), "server");
  const name = text(site.name) || "A site";
  logActivity(`Site "${name}" was deleted.${ips.length ? ` Its ${ips.length} router${ips.length === 1 ? "" : "s"} stayed and kept working.` : ""}`, "Router");
  return { name, routers: ips.length };
}
