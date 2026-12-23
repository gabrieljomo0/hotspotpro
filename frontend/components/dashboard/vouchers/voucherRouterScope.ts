// Resolve which routers a voucher batch should cover.

export type RouterScopeRow = {
  ip: string;
  provisioningToken?: string;
  /** Not paid for: still listed, but no vouchers can be made for it. */
  unpaid?: boolean;
};

export type PackageScope = {
  routerIps?: string[];
  applyToAllSites?: boolean;
  /** Locked routers: vouchers always go on these routers. */
  lockedRouterIps?: string[] | null;
  /** Older single-router lock. */
  lockedRouterIp?: string | null;
};

/** The routers this package is locked to (only ones that still exist). Empty = not locked. */
export function lockedRoutersFor<T extends RouterScopeRow>(pkg: PackageScope | null | undefined, routers: T[]): T[] {
  const ips = pkg?.lockedRouterIps?.length ? pkg.lockedRouterIps : pkg?.lockedRouterIp ? [pkg.lockedRouterIp] : [];
  return routers.filter((r) => ips.includes(r.ip));
}

export function isLinkedRouter(router: RouterScopeRow) {
  return typeof router.provisioningToken === "string" && router.provisioningToken.length > 0;
}

/** Routers the admin/agent may pick for this package (never ones that are not paid). */
export function pickableRoutersForPackage<T extends RouterScopeRow>(pkg: PackageScope | null | undefined, routers: T[]): T[] {
  return scopeOf(pkg, routers).filter((r) => !r.unpaid);
}

function scopeOf<T extends RouterScopeRow>(
  pkg: PackageScope | null | undefined,
  routers: T[],
): T[] {
  const locked = lockedRoutersFor(pkg, routers);
  if (locked.length > 0) return locked;
  if (!pkg || pkg.applyToAllSites || !pkg.routerIps?.length) return routers;
  const listed = routers.filter((r) => pkg.routerIps!.includes(r.ip));
  return listed.length > 0 ? listed : routers;
}

/** Default selection when opening generate / switching package. */
export function defaultRouterIpsForPackage(
  pkg: PackageScope | null | undefined,
  routers: RouterScopeRow[],
): string[] {
  const open = routers.filter((r) => !r.unpaid);
  if (!pkg) return open.length === 1 ? [open[0].ip] : [];
  const locked = lockedRoutersFor(pkg, routers);
  if (locked.length > 0) return locked.map((r) => r.ip);
  if (pkg.applyToAllSites) return open.length === 1 ? [open[0].ip] : [];
  const pickable = pickableRoutersForPackage(pkg, routers);
  if (pickable.length === 1) return [pickable[0].ip];
  return pickable.filter((r) => (pkg.routerIps || []).includes(r.ip)).map((r) => r.ip);
}

/** The routers that were chosen, without ones that no longer exist. Never swapped for others. */
export function normalizeVoucherRouterIps(requested: string[], routers: RouterScopeRow[]): string[] {
  const known = requested.filter((ip) => routers.some((r) => r.ip === ip));
  return Array.from(new Set(known.length > 0 ? known : requested));
}
