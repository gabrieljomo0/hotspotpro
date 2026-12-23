"use client";

import { saleAmount } from "@/components/dashboard/shared/sale";
import { sym } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import { defaultPeriod, inPeriod, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Router as RouterIcon,
  Building2,
  Users,
  Banknote,
  TrendingUp,
  CheckCircle2,
  Clock,
  XCircle,
  ListFilter,
  X,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { channelOf, isPaidSale, parsePrice, routerIpOf, saleTimeMs, sellerOf } from "@/components/dashboard/revenue/sales";


export default function RouterAgentRevenuePage() {
  const { salesVouchers: vouchers, voucherBatches, packages, agents, routers, businessLocations } = useDashboard();
  const searchParams = useSearchParams();

  const [siteFilter, setSiteFilter] = useState(searchParams.get("site") ?? "All");
  const [routerFilter, setRouterFilter] = useState(searchParams.get("router") ?? "All");
  const [agentFilter, setAgentFilter] = useState("All");
  // All time to start, like before; Day / Week / Month / Year / Custom narrow it down.
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "all" });

  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const batchById = new Map<string, (typeof voucherBatches)[number]>(voucherBatches.map((b) => [b.id, b]));
  const defaultAgentId = agents.find((a) => a.isDefault)?.id ?? null;

  const agentById = new Map(agents.map((a) => [a.id, a]));
  // The shared sales rules (components/dashboard/revenue/sales.ts): each sale belongs to one router (its batch's
  // router, else its seller's), so the routers' totals add up to the grand total; the seller is whoever sold it.
  function routerIpsForVoucher(v: (typeof vouchers)[number]): string[] {
    const ip = routerIpOf(v, batchById, agentById);
    return ip ? [ip] : [];
  }
  const sellerIdOf = (v: (typeof vouchers)[number]) => sellerOf(v, batchById);

  // --- Filter scope: which routers/agents are in play right now ---
  // Linked dropdowns: a router fills in its site; an agent fills in their
  // router and site.
  function pickRouter(ip: string) {
    setRouterFilter(ip);
    setAgentFilter("All");
    const router = routers.find((r) => r.ip === ip);
    if (router?.siteId) setSiteFilter(router.siteId);
  }
  function pickAgent(id: string) {
    setAgentFilter(id);
    const agent = agents.find((a) => a.id === id);
    const router = agent?.routerIp ? routers.find((r) => r.ip === agent.routerIp) : undefined;
    if (router) {
      setRouterFilter(router.ip);
      if (router.siteId) setSiteFilter(router.siteId);
    }
  }

  const routersForSite = siteFilter === "All" ? routers : routers.filter((r) => r.siteId === siteFilter);
  const routersInScope = routerFilter === "All" ? routersForSite : routersForSite.filter((r) => r.ip === routerFilter);
  const routerIpsInScope = new Set(routersInScope.map((r) => r.ip));

  // The agent picker still lists people "assigned" to a router in scope
  // (the normal, expected set to filter by) — admin's own sales from
  // are covered separately below regardless of this list.
  const agentsForRouter = routerFilter === "All" ? agents.filter((a) => a.routerIp && routerIpsInScope.has(a.routerIp)) : agents.filter((a) => a.routerIp === routerFilter);

  const hasFilter = siteFilter !== "All" || routerFilter !== "All" || agentFilter !== "All" || period.kind !== "all";

  function inDateRange(ms: number) {
    return inPeriod(ms, period);
  }

  // Every voucher whose batch touches a router in scope — covers agent
  // sales AND admin's own sales from the router (routers with no agent working
  // them still show up here), filtered down to one seller only when a
  // specific agent is picked.
  const scopedVouchers = vouchers.filter((v) => {
    if (!routerIpsForVoucher(v).some((ip) => routerIpsInScope.has(ip))) return false;
    if (agentFilter !== "All") return sellerIdOf(v) === agentFilter;
    return true;
  });

  // Generated / Available / Expired: vouchers made in the dates picked. Sold / Revenue: paid sales used in those dates
  // (giveaways and free trials bring no money).
  function statsFromVouchers(list: typeof vouchers) {
    const madeInDates = list.filter((v) => inDateRange(v.generatedAtMs));
    const sold = list.filter((v) => isPaidSale(v) && inDateRange(saleTimeMs(v)));
    const available = madeInDates.filter((v) => v.status === "Available").length;
    const expired = madeInDates.filter((v) => v.status === "Expired").length;
    const revenue = sold.reduce((sum, v) => sum + saleAmount(v, priceByPackage), 0);
    return { generated: madeInDates.length, sold: sold.length, available, expired, revenue };
  }

  // Same stats, but for one seller (agent or admin) on one specific
  // router — used inside each router's block so a person selling across
  // several routers in the same site doesn't have their numbers mixed
  // together under just one of them.
  function statsForSellerOnRouter(agentId: string, routerIp: string) {
    return statsFromVouchers(
      scopedVouchers.filter((v) => sellerIdOf(v) === agentId && routerIpsForVoucher(v).includes(routerIp)),
    );
  }


  const grandTotals = statsFromVouchers(scopedVouchers);

  const siteGroups = businessLocations
    .filter((s) => siteFilter === "All" || siteFilter === s.id)
    .map((site) => ({
      site,
      siteRouters: routersInScope.filter((r) => r.siteId === site.id),
    }));
  const unassignedRouters = routersInScope.filter((r) => !businessLocations.some((s) => s.id === r.siteId));

  function clearFilters() {
    setSiteFilter("All");
    setRouterFilter("All");
    setAgentFilter("All");
    setPeriod({ ...defaultPeriod(), kind: "all" });
  }

  function renderRouterBlock(router: (typeof routers)[number], isLast: boolean) {
    // The name admin gave this router — used as the label for its own
    // direct sales, so it reads as "Main Router: 3 · GH₵15" rather than
    // a generic phrase.
    const routerName = router.name.split(" (")[0];
    // Every voucher actually touching this specific router, whoever sold
    // it — this is what "belongs to this router" means, not who admin
    // happened to assign here.
    const routerVouchers = scopedVouchers.filter((v) => routerIpsForVoucher(v).includes(router.ip));
    const sellerIds = new Set(routerVouchers.map(sellerIdOf));

    // Agents who actually sold something on this router, in the current
    // filter — not just whoever is "assigned" here, so a shared-batch
    // sale from another agent still shows up.
    const routerAgents = agents.filter((a) => !a.isDefault && sellerIds.has(a.id));
    // Admin's own sales from this router — the case that used to
    // vanish entirely when a router had no dedicated agent.
    const directVouchers = defaultAgentId ? routerVouchers.filter((v) => sellerIdOf(v) === defaultAgentId) : [];
    const directStats = statsFromVouchers(directVouchers);
    const hasDirectSales = directVouchers.length > 0;
    // Sellers who were deleted: what they sold still counts for this router.
    const goneVouchers = routerVouchers.filter((v) => sellerIdOf(v) !== defaultAgentId && !agentById.has(sellerIdOf(v)));
    const goneStats = statsFromVouchers(goneVouchers);

    const routerTotal =
      routerAgents.reduce((sum, a) => sum + statsForSellerOnRouter(a.id, router.ip).revenue, 0) + directStats.revenue + goneStats.revenue;
    const routerSold =
      routerAgents.reduce((sum, a) => sum + statsForSellerOnRouter(a.id, router.ip).sold, 0) + directStats.sold + goneStats.sold;

    return (
      <div key={router.ip} className={`overflow-hidden rounded-xl border border-line bg-surface ${isLast ? "" : "mb-3"}`}>
        <div className="border-b border-line-soft bg-soft px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-bold text-ink">
              <RouterIcon size={15} className="text-muted" />
              {router.name.split(" (")[0]}
            </span>
            <span className="text-base font-black text-ink">
              {sym()} {routerTotal.toLocaleString()}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>{router.ip}</span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${router.status === "Online" ? "bg-emerald-500" : "bg-faint"}`} />
              {router.status}
            </span>
            <span>{router.clients} client{router.clients === 1 ? "" : "s"} now</span>
            {hasDirectSales && (
              <span>
                Direct: {directStats.sold} · {sym()} {directStats.revenue.toLocaleString()}
              </span>
            )}
            <span>
              {routerAgents.length === 0 ? "No agent" : `${routerAgents.length} agent${routerAgents.length === 1 ? "" : "s"}`}
            </span>
            <span>{routerSold} sold</span>
          </div>
        </div>

        {routerVouchers.length === 0 ? (
          <p className="px-4 py-4 text-sm text-faint">
            No sales on this router yet for this filter.
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-soft text-xs font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Agent</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Generated</th>
                <th className="px-4 py-2.5">Sold</th>
                <th className="px-4 py-2.5">Available</th>
                <th className="px-4 py-2.5">Expired</th>
                <th className="px-4 py-2.5">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {hasDirectSales && (
                <tr className="hover:bg-soft">
                  <td className="px-4 py-2.5">
                    <span className="font-bold text-ink">{routerName}</span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">Admin (direct sales)</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{directStats.generated}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{directStats.sold}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-ink-2">
                      {directStats.available}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-ink-2">
                      {directStats.expired}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-bold text-ink">
                      {sym()} {directStats.revenue.toLocaleString()}
                    </span>
                  </td>
                </tr>
              )}
              {routerAgents.map((agent) => {
                const stats = statsForSellerOnRouter(agent.id, router.ip);
                return (
                  <tr key={agent.id} className="hover:bg-soft">
                    <td className="px-4 py-2.5">
                      <Link href={`/dashboards/agents/${agent.id}`} className="font-bold text-ink hover:underline">
                        {agent.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted">{agent.role}</td>
                    <td className="px-4 py-2.5 font-semibold text-ink">{stats.generated}</td>
                    <td className="px-4 py-2.5 font-semibold text-ink">{stats.sold}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-ink-2">
                        {stats.available}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-ink-2">
                        {stats.expired}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-bold text-ink">
                        {sym()} {stats.revenue.toLocaleString()}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {goneVouchers.length > 0 && (
                <tr className="hover:bg-soft">
                  <td className="px-4 py-2.5 font-bold text-ink">Removed agents</td>
                  <td className="px-4 py-2.5 text-muted">No longer here</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{goneStats.generated}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{goneStats.sold}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink-2">{goneStats.available}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink-2">{goneStats.expired}</td>
                  <td className="px-4 py-2.5 font-bold text-ink">
                    {sym()} {goneStats.revenue.toLocaleString()}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  // Full, individual sale-by-sale detail — every completed sale for
  // whoever/whatever is currently in scope, newest first.
  const fullSalesDetails = scopedVouchers
    .filter((v) => isPaidSale(v) && inDateRange(saleTimeMs(v)))
    .sort((a, b) => saleTimeMs(b) - saleTimeMs(a));

  return (
    <section className="w-full">

      <div className="mb-6 rounded-2xl border border-line bg-surface p-6 shadow-sm md:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="text-ink">
            <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
              <TrendingUp size={14} />
              Revenue Breakdown
            </p>
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
              Router &amp; Agent Revenue
            </h2>
            <p className="mt-2 max-w-xl text-sm text-muted">Sales for every router and agent.</p>
          </div>
          <div className="rounded-2xl bg-soft px-6 py-4 text-center">
            <p className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
              <Banknote size={13} />
              {hasFilter ? "Filtered Total" : "Grand Total"}
            </p>
            <p className="mt-1 text-3xl font-black text-ink">{sym()} {grandTotals.revenue.toLocaleString()}</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-6 rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-faint">
          <ListFilter size={14} />
          Filter this page
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Building2 size={14} className="text-muted" />
            <select
              value={siteFilter}
              onChange={(event) => {
                setSiteFilter(event.target.value);
                setRouterFilter("All");
                setAgentFilter("All");
              }}
              className="h-10 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
            >
              <option value="All">All sites</option>
              {businessLocations.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <RouterIcon size={14} className="text-muted" />
            <select
              value={routerFilter}
              onChange={(event) => pickRouter(event.target.value)}
              className="h-10 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
            >
              <option value="All">All routers</option>
              {routersForSite.map((r) => (
                <option key={r.ip} value={r.ip}>
                  {r.name.split(" (")[0]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <Users size={14} className="text-muted" />
            <select
              value={agentFilter}
              onChange={(event) => pickAgent(event.target.value)}
              className="h-10 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
            >
              <option value="All">All agents</option>
              {defaultAgentId && (
                <option value={defaultAgentId}>Admin (No Agent)</option>
              )}
              {agentsForRouter.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <RevenuePeriodPicker period={period} onChange={setPeriod} testId="breakdown-period" />

          {hasFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink-2 hover:bg-soft"
            >
              <X size={12} />
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Summary stat cards for the current filter */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold text-muted">
            <Banknote size={13} />
            Revenue
          </p>
          <p className="mt-1 text-2xl font-black text-ink">{sym()} {grandTotals.revenue.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold text-muted">
            <CheckCircle2 size={13} />
            Vouchers Sold
          </p>
          <p className="mt-1 text-2xl font-black text-ink">{grandTotals.sold}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold text-muted">
            <Clock size={13} />
            Available
          </p>
          <p className="mt-1 text-2xl font-black text-ink">{grandTotals.available}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold text-muted">
            <XCircle size={13} />
            Expired
          </p>
          <p className="mt-1 text-2xl font-black text-ink">{grandTotals.expired}</p>
        </div>
      </div>

      <div className="space-y-6">
        {siteGroups.map(({ site, siteRouters }) => {
          if (siteRouters.length === 0) return null;
          const siteTotal = siteRouters.reduce(
            (sum, router) =>
              sum +
              statsFromVouchers(scopedVouchers.filter((v) => routerIpsForVoucher(v).includes(router.ip))).revenue,
            0,
          );

          return (
            <article key={site.id} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-5 py-4">
                <span className="flex items-center gap-2 text-base font-bold text-ink">
                  <Building2 size={18} className="text-muted" />
                  {site.name}
                </span>
                <span className="text-sm text-muted">
                  Site total <b className="text-base font-black text-ink">{sym()} {siteTotal.toLocaleString()}</b>
                </span>
              </div>
              <div className="p-4">
                {siteRouters.map((router, index) => renderRouterBlock(router, index === siteRouters.length - 1))}
              </div>
            </article>
          );
        })}

        {unassignedRouters.length > 0 && (
          <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <p className="flex items-center gap-2 border-b border-line-soft px-5 py-4 text-base font-bold text-ink">
              <Users size={18} className="text-muted" />
              No Site Assigned
            </p>
            <div className="p-4">
              {unassignedRouters.map((router, index) => renderRouterBlock(router, index === unassignedRouters.length - 1))}
            </div>
          </article>
        )}

        {routersInScope.length === 0 && (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-faint">
            No routers match this filter.
          </div>
        )}
      </div>

      {/* Full sale-by-sale detail */}
      <article className="mt-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className="border-b border-line-soft px-5 py-4">
          <h3 className="text-base font-bold text-ink">Full Sales Details</h3>
          <p className="text-xs text-muted">
            Every completed sale for the current filter — {fullSalesDetails.length} sale{fullSalesDetails.length === 1 ? "" : "s"}.
          </p>
        </div>
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="sticky top-0 bg-surface text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Agent</th>
                <th className="px-4 py-3">Router</th>
                <th className="px-4 py-3">Voucher Code</th>
                <th className="px-4 py-3">Package</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {fullSalesDetails.map((v) => {
                const soldByAgent = agentById.get(sellerIdOf(v));
                // Which router this sale was actually for — from the
                // voucher's own batch, not the seller's assigned router
                // (admin's sales from a router aren't tied to just one router).
                const saleRouterIps = routerIpsForVoucher(v);
                const soldOnRouter = routers.find((r) => saleRouterIps.includes(r.ip));
                return (
                  <tr key={v.code} className="hover:bg-soft">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {new Date(saleTimeMs(v)).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="px-4 py-3">
                      {soldByAgent ? (
                        <Link href={`/dashboards/agents/${soldByAgent.id}`} className="font-semibold text-ink hover:underline">
                          {soldByAgent.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-2">
                      {soldOnRouter
                        ? saleRouterIps.length > 1
                          ? `${soldOnRouter.name.split(" (")[0]} +${saleRouterIps.length - 1}`
                          : soldOnRouter.name.split(" (")[0]
                        : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-ink">{v.code}</td>
                    <td className="px-4 py-3">{v.packageName}</td>
                    <td className="px-4 py-3">{v.redeemerPhone ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold text-ink-2">
                        {channelOf(v)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-ink">
                        {sym()} {saleAmount(v, priceByPackage).toLocaleString()}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {fullSalesDetails.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-faint">
                    No sales match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
