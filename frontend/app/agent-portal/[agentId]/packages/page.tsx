"use client";

import { packageLimitText } from "@/components/dashboard/packages/duration";
import { customersPerPackage } from "@/components/dashboard/packages/packageCustomers";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Zap, Copy, Ban, Pencil, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { getSellablePackages, getPackageRights } from "@/components/dashboard/agents/agentPackages";
import { QuickTemplatesModal } from "@/components/dashboard/packages/QuickTemplatesModal";
import { ConfirmDialog } from "@/components/dashboard/shared/ConfirmDialog";

// Tiles above the table (they filter it): every package, the admin's, and the agent's own.
const TILES: { key: string; label: string; dot: string; test: (isOwn: boolean) => boolean }[] = [
  { key: "All", label: "All packages", dot: "var(--hp-ink-2)", test: () => true },
  { key: "Admin", label: "Managed by admin", dot: "#2563eb", test: (own) => !own },
  { key: "Own", label: "Your own", dot: "#16a34a", test: (own) => own },
];

export default function AgentPackagesPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);
  const router = useRouter();
  const { packages, duplicatePackage, setPackageStatus, packageTemplates, vouchers } = useDashboard();
  const customers = customersPerPackage(vouchers);
  const [quickOpen, setQuickOpen] = useState(false);
  const [disableTarget, setDisableTarget] = useState<{ id: string; name: string } | null>(null);
  const [tile, setTile] = useState("All");
  const [query, setQuery] = useState("");

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="packages.view"
      featureLabel="Packages"
      render={(agent) => {
        const availablePackages = getSellablePackages(packages, agent);
        const waiting = packages.filter((p) => p.agentId === agent.id && p.pendingApproval);
        const canCreate = agent.permissions["packages.create"] === "Allowed";
        const canViewPricing = agent.permissions["packages.viewPricing"] === "Allowed";
        const canViewSubscribers = agent.permissions["packages.viewSubscribers"] === "Allowed";
        const tileTest = TILES.find((t) => t.key === tile)?.test ?? (() => true);
        const q = query.trim().toLowerCase();
        const shown = availablePackages.filter(
          (pkg) => tileTest(getPackageRights(agent, pkg).isOwn) && (!q || pkg.name.toLowerCase().includes(q)),
        );
        return (
          <section>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Packages</h1>
                <p className="mt-1 text-sm text-muted">What you can sell on your router.</p>
              </div>
              {canCreate && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="agent-templates-btn"
                    onClick={() => setQuickOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border-2 bg-soft px-4 py-2.5 text-sm font-bold text-ink hover:bg-surface"
                  >
                    <Zap size={16} />
                    Quick templates
                  </button>
                  <Link
                    href={`/agent-portal/${agentId}/packages/create`}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
                  >
                    <Plus size={16} />
                    Create Package
                  </Link>
                </div>
              )}
            </div>

            {/* Laid out like the business Packages page: tiles that filter, then one table. */}
            <div className="mb-4 grid grid-cols-3 gap-2" data-testid="package-filters">
              {TILES.map((t) => {
                const active = tile === t.key;
                return (
                  <button
                    type="button"
                    key={t.key}
                    onClick={() => setTile(t.key)}
                    aria-pressed={active}
                    className={`min-w-0 rounded-xl border px-3 py-2.5 text-left transition ${
                      active ? "border-focus bg-surface shadow-sm ring-1 ring-focus" : "border-line bg-surface hover:border-line-strong"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.dot }} />
                      <span className="truncate">{t.label}</span>
                    </span>
                    <span className="mt-0.5 block text-2xl font-black tabular-nums text-ink">
                      {availablePackages.filter((pkg) => t.test(getPackageRights(agent, pkg).isOwn)).length}
                    </span>
                  </button>
                );
              })}
            </div>

            {waiting.length > 0 && (
              <p className="mb-4 rounded-xl bg-soft px-4 py-3 text-sm text-ink-2" data-testid="packages-waiting">
                Waiting for your admin to approve: <b>{waiting.map((p) => p.name).join(", ")}</b>. You can sell {waiting.length === 1 ? "it" : "them"} once approved.
              </p>
            )}

            <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
              <div className="flex flex-wrap items-center justify-end gap-3 border-b border-line px-5 py-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    data-testid="package-search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search package name..."
                    className="h-9 w-60 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
                  />
                </div>
                <span className="text-xs text-faint">
                  Showing {shown.length} of {availablePackages.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="text-[11px] font-bold uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-5 py-3">Package</th>
                      {canViewPricing && <th className="px-3 py-3">Price</th>}
                      <th className="px-3 py-3">Validity</th>
                      <th className="px-3 py-3">Speed ↓ / ↑</th>
                      {canViewSubscribers && <th className="px-3 py-3">Customers</th>}
                      <th className="px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody data-testid="package-rows">
                    {shown.map((pkg) => {
                      const rights = getPackageRights(agent, pkg);
                      const pushed =
                        (pkg.pushedToAgentIds ?? []).includes(agent.id) &&
                        !pkg.applyToAllSites &&
                        !(agent.routerIp && (pkg.routerIps ?? []).includes(agent.routerIp));
                      return (
                        <tr key={pkg.id} className="border-t border-line-soft hover:bg-soft-2">
                          <td className="px-5 py-3.5">
                            <p className="flex items-center gap-1.5 font-bold text-ink">
                              {pkg.name}
                              {pkg.featured && <Zap size={13} className="text-ink" />}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-ink-2">
                                {rights.isOwn ? "Your own" : "Managed by admin"}
                              </span>
                              {pushed && <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-ink">Pushed to you</span>}
                            </div>
                          </td>
                          {canViewPricing && <td className="px-3 py-3.5 font-black text-ink">{localizeAmountString(pkg.price)}</td>}
                          <td className="px-3 py-3.5 text-ink-2">{packageLimitText(pkg)}</td>
                          <td className="px-3 py-3.5 text-ink-2">
                            {pkg.download || pkg.upload ? (
                              <>
                                {pkg.download || "—"} <span className="text-faint">/</span> {pkg.upload || "—"}
                              </>
                            ) : (
                              <span className="text-faint">—</span>
                            )}
                          </td>
                          {canViewSubscribers && <td className="px-3 py-3.5 text-ink-2">{customers.get(pkg.name) ?? 0}</td>}
                          <td className="px-3 py-3.5">
                            <div className="flex justify-end gap-1">
                              {rights.canEdit && (
                                <Link
                                  href={`/agent-portal/${agentId}/packages/${pkg.id}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft"
                                >
                                  <Pencil size={12} />
                                  Edit
                                </Link>
                              )}
                              {rights.canDuplicate && (
                                <button
                                  type="button"
                                  onClick={() => duplicatePackage(pkg.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft"
                                >
                                  <Copy size={12} />
                                  Duplicate
                                </button>
                              )}
                              {rights.canDisableDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDisableTarget({ id: pkg.id, name: pkg.name })}
                                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                                >
                                  <Ban size={12} />
                                  Disable
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {shown.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-sm text-faint">
                          {availablePackages.length === 0
                            ? canCreate
                              ? "No packages available to you yet. Use Quick templates or Create Package above, or ask admin to push you one."
                              : "No packages available to you yet. Ask admin to push a package to you."
                            : "No packages match."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <QuickTemplatesModal
              open={quickOpen && canCreate}
              onClose={() => setQuickOpen(false)}
              onUseTemplate={(template) => {
                setQuickOpen(false);
                router.push(`/agent-portal/${agentId}/packages/create?template=${template.key}`);
              }}
              // The admin's templates shared with agents, and this agent's own.
              saved={packageTemplates.filter((t) => t.forAgents || t.ownerAgentId === agent.id)}
              ownerName={(id) => (id === agent.id ? "you" : "Admin")}
              canManageSaved={false}
            />

            <ConfirmDialog
              open={disableTarget !== null}
              title="Disable this package?"
              subtitle={disableTarget?.name}
              confirmLabel="Yes, disable package"
              cancelLabel="Keep it"
              points={[
                "Nobody can buy it or generate new vouchers from it while it's disabled — that includes other agents and customers on the same package.",
                "Vouchers already generated from it stay valid and keep working.",
                "It disappears from your list straight away, and you can't switch it back on yourself — you'd need admin to re-enable it.",
              ]}
              onCancel={() => setDisableTarget(null)}
              onConfirm={() => {
                if (disableTarget) setPackageStatus(disableTarget.id, "Disabled");
                setDisableTarget(null);
              }}
            />
          </section>
        );
      }}
    />
  );
}
