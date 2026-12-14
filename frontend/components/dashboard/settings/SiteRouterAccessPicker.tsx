"use client";

// Where a system user may work: every site, or chosen sites (all their routers) and/or single routers.
// The server shows them only these sites and routers and the users, packages and sales on them.

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { useMe } from "@/components/dashboard/shared/useMe";

export type SiteRouterAccess = { allSites: boolean; siteIds: string[]; routerIps: string[] };

export function SiteRouterAccessPicker({ value, onChange, locked }: { value: SiteRouterAccess; onChange: (next: SiteRouterAccess) => void; locked?: boolean }) {
  const { businessLocations, routers } = useDashboard();
  // A system user with some routers can only share those (the server holds to this too).
  const me = useMe();
  const limited = !!me?.staff && me.staff.role !== "administrator" && !me.staff.allSites;
  const sites = new Set(value.siteIds);
  const picked = new Set(value.routerIps);
  const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const groups = [
    ...businessLocations.map((site) => ({ id: site.id as string | null, name: site.name, routers: routers.filter((r) => r.siteId === site.id) })),
    { id: null, name: "Routers without a site", routers: routers.filter((r) => !r.siteId || !businessLocations.some((s) => s.id === r.siteId)) },
  ].filter((g) => g.id !== null || g.routers.length > 0);

  if (locked) {
    return <p className="text-sm text-muted">Administrators always have every site and router.</p>;
  }

  return (
    <div className="space-y-3" data-testid="site-router-access">
      {!limited && <label className="flex items-center gap-2 text-sm font-semibold text-ink">
        <input type="checkbox" checked={value.allSites} onChange={(e) => onChange({ ...value, allSites: e.target.checked })} />
        All sites and routers (including ones added later)
      </label>}
      {(!value.allSites || limited) && (
        <>
          {groups.length === 0 ? (
            <p className="text-sm text-muted">There are no sites or routers yet. Add them first, or choose All sites.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-line p-3">
              {groups.map((g) => {
                const wholeSite = g.id !== null && sites.has(g.id);
                return (
                  <div key={g.id ?? "none"}>
                    {g.id !== null ? (
                      <label className="flex items-center gap-2 text-sm font-bold text-ink">
                        <input type="checkbox" checked={wholeSite} onChange={() => onChange({ ...value, siteIds: toggle(value.siteIds, g.id as string) })} />
                        {g.name} <span className="font-normal text-faint">· whole site ({g.routers.length} router{g.routers.length === 1 ? "" : "s"})</span>
                      </label>
                    ) : (
                      <p className="text-sm font-bold text-ink-2">{g.name}</p>
                    )}
                    <div className="mt-1 space-y-1 pl-6">
                      {g.routers.map((r) => (
                        <label key={r.ip} className="flex items-center gap-2 text-sm text-ink-2">
                          <input
                            type="checkbox"
                            disabled={wholeSite}
                            checked={wholeSite || picked.has(r.ip)}
                            onChange={() => onChange({ ...value, routerIps: toggle(value.routerIps, r.ip) })}
                          />
                          {r.name || r.ip}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {value.siteIds.length === 0 && value.routerIps.length === 0 && groups.length > 0 && (
            <p className="text-xs font-semibold text-[#b45309]">Nothing chosen yet: this user will not see any site or router.</p>
          )}
        </>
      )}
    </div>
  );
}
