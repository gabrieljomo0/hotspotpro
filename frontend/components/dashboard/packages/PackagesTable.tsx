"use client";

// The packages list, one row per package: search, select one / many / all for bulk actions
// (activate / hide / disable / delete), and per package a menu (view, edit,
// duplicate, push to agents, hide / unhide, enable / disable, expire its vouchers, delete).

import { customersPerPackage } from "./packageCustomers";
import { askConfirm, confirmThen } from "../shared/askConfirm";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { packageLimitText } from "./duration";
import { useState, type ReactNode } from "react";
import Link from "@/components/shared/AppLink";
import {
  Search,
  Eye,
  Pencil,
  Copy,
  EyeOff,
  Ban,
  CheckCircle2,
  CircleSlash,
  Trash2,
  MoreVertical,
  UserCheck,
  ArrowDown,
  ArrowUp,
  Clock,
  Users,
  Router as RouterIcon,
} from "lucide-react";

import { usePortal } from "@/components/shared/portalView";
import { getPackageRights } from "../agents/agentPackages";
import { useDashboard } from "../context/DashboardContext";
import type { Package, PackageStatus } from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { DeletePackageDialog } from "./DeletePackageDialog";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import { InfoTip } from "../shared/InfoTip";

// Hex colours: the theme turns Tailwind's green and red grey.
const STATUS_STYLE: Record<PackageStatus, { bg: string; fg: string; ring: string; dot: string }> = {
  Active: { bg: "#f0fdf4", fg: "#15803d", ring: "#bbf7d0", dot: "#16a34a" },
  Hidden: { bg: "#fffbeb", fg: "#b45309", ring: "#fde68a", dot: "#f59e0b" },
  Disabled: { bg: "#fef2f2", fg: "#b91c1c", ring: "#fecaca", dot: "#dc2626" },
};

function StatusPill({ status, pending }: { status: PackageStatus; pending?: boolean }) {
  const s = (pending ? STATUS_STYLE.Hidden : STATUS_STYLE[status]) ?? STATUS_STYLE.Disabled;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1"
      style={{ background: s.bg, color: s.fg, ["--tw-ring-color" as string]: s.ring }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.dot }} />
      {pending ? "Waiting for approval" : status}
    </span>
  );
}

function Tag({ children, tone = "grey", testId, title }: { children: ReactNode; tone?: "grey" | "blue" | "amber" | "green"; testId?: string; title?: string }) {
  const style = {
    grey: { background: "var(--hp-soft)", color: "var(--hp-ink-2)" },
    blue: { background: "#eff6ff", color: "#1d4ed8" },
    amber: { background: "#fffbeb", color: "#b45309" },
    green: { background: "#f0fdf4", color: "#15803d" },
  }[tone];
  return (
    <span data-testid={testId} title={title} className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold" style={style}>
      {children}
    </span>
  );
}

export function PackagesTable({
  packages,
  routers,
  onSetStatus,
}: {
  packages: Package[];
  routers: RouterInfo[];
  onSetStatus: (id: string, status: Package["status"]) => void;
}) {
  // An agent: what their permissions allow on each package (their own, or the business's).
  const portal = usePortal();
  const rightsOf = (pkg: Package) => (portal ? getPackageRights(portal.agent, pkg) : { isOwn: true, canEdit: true, canDisableDelete: true, canDuplicate: true });
  const owner = !portal || portal.agent.isDefault === true;
  const seesPrice = !portal || portal.can("packages.viewPricing");
  const seesCustomers = !portal || portal.can("packages.viewSubscribers");
  const canTick = owner || packages.some((pkg) => rightsOf(pkg).canDisableDelete);
  const { duplicatePackage, expirePackageVouchers, businessLocations, vouchers, deletePackages, showToast } = useDashboard();

  // Packages waiting for the admin to confirm the delete (one from a card's menu, or the bulk selection).
  const [pendingDelete, setPendingDelete] = useState<Package[] | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const visiblePackages = packages.filter((pkg) => !query || pkg.name.toLowerCase().includes(query.toLowerCase()));

  // Ticked packages that are still in this list (a filter may have taken some out of it).
  const chosenIds = selectedIds.filter((id) => packages.some((pkg) => pkg.id === id));
  const allVisibleSelected = visiblePackages.length > 0 && visiblePackages.every((pkg) => selectedIds.includes(pkg.id));
  const someVisibleSelected = visiblePackages.some((pkg) => selectedIds.includes(pkg.id));

  function toggleSelectAllVisible() {
    const visibleIds = visiblePackages.map((pkg) => pkg.id);
    if (allVisibleSelected) {
      setSelectedIds((current) => current.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((current) => [...new Set([...current, ...visibleIds])]);
    }
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((current) => (current.includes(id) ? current.filter((i) => i !== id) : [...current, id]));
  }

  const customers = customersPerPackage(vouchers);

  async function endVouchers(pkg: Package) {
    const left = vouchers.filter((v) => v.packageName === pkg.name && v.status !== "Expired");
    const using = left.filter((v) => v.status === "Used").length;
    if (left.length === 0) {
      showToast(`"${pkg.name}" has no vouchers to end.`);
      return;
    }
    const text = `End ${left.length} voucher${left.length === 1 ? "" : "s"} of "${pkg.name}"? ${using > 0 ? `${using} ${using === 1 ? "is a customer's who is" : "belong to customers who are"} using it now and will be signed out. ` : ""}They go to the Trash, where you can restore them for 7 days.`;
    if (await askConfirm(text, "End vouchers")) expirePackageVouchers(pkg.name);
  }

  function handleBulkStatus(status: PackageStatus) {
    chosenIds.forEach((id) => onSetStatus(id, status));
    if (chosenIds.length > 1) showToast(`${chosenIds.length} packages marked as ${status}.`);
    setSelectedIds([]);
  }

  function handleBulkDelete() {
    const chosen = packages.filter((pkg) => selectedIds.includes(pkg.id));
    if (chosen.length > 0) setPendingDelete(chosen);
  }

  // The admin picked one of the two ways in DeletePackageDialog.
  function confirmDelete(keepCustomers: boolean) {
    const chosen = pendingDelete ?? [];
    setPendingDelete(null);
    if (chosen.length === 0) return;
    deletePackages(chosen.map((pkg) => pkg.id), keepCustomers);
    setSelectedIds((current) => current.filter((id) => !chosen.some((pkg) => pkg.id === id)));
  }

  function handleOpenMenu(id: string, event: React.MouseEvent<HTMLElement>) {
    setMenuRect((event.currentTarget as HTMLElement).getBoundingClientRect());
    setOpenMenu((current) => (current === id ? null : id));
  }

  function closeMenu() {
    setOpenMenu(null);
  }

  function routerNameFor(ip: string) {
    return routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? "Unknown";
  }

  /** Where the package is sold: all agents, every site, one site, chosen routers, or nowhere yet. */
  function soldOn(pkg: Package) {
    const where = pkg.applyToAllSites ? (
      <Tag tone="blue">Universal</Tag>
    ) : pkg.applySiteId ? (
      (() => {
        const site = businessLocations.find((s) => s.id === pkg.applySiteId);
        const siteTotalRouters = routers.filter((r) => r.siteId === pkg.applySiteId).length;
        const isWholeSite = siteTotalRouters > 0 && pkg.routerIps.length === siteTotalRouters;
        return (
          <Tag tone="blue">
            {site?.name ?? "Unknown site"}
            {isWholeSite ? ` (all ${siteTotalRouters})` : ` (${pkg.routerIps.length} of ${siteTotalRouters})`}
          </Tag>
        );
      })()
    ) : pkg.routerIps.length === 0 ? (
      <span className="text-xs text-faint">Unassigned</span>
    ) : pkg.routerIps.length <= 2 ? (
      pkg.routerIps.map((ip) => <Tag key={ip}>{routerNameFor(ip)}</Tag>)
    ) : (
      <Tag title={pkg.routerIps.map(routerNameFor).join(", ")}>
        {routerNameFor(pkg.routerIps[0])} +{pkg.routerIps.length - 1} more
      </Tag>
    );
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {pkg.applyToAllAgents && (
          <Tag tone="green" testId="all-agents-badge">
            All agents
          </Tag>
        )}
        {where}
      </div>
    );
  }

  const bulkButton = "inline-flex items-center gap-1.5 rounded-lg border bg-surface px-3 py-1.5 text-xs font-semibold hover:bg-soft";

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="package-list">
      {/* Search and select-all */}
      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-5 py-3">
        {canTick && <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink-2">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            ref={(el) => {
              if (el) el.indeterminate = someVisibleSelected && !allVisibleSelected;
            }}
            onChange={toggleSelectAllVisible}
            aria-label="Select all visible packages"
            className="h-4 w-4 cursor-pointer accent-[var(--hp-primary)]"
          />
          Select all
        </label>}
        <div className="relative w-full sm:ml-auto sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search package name..."
            className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
          />
        </div>
        <span className="text-xs text-faint">
          Showing {visiblePackages.length} of {packages.length}
        </span>
      </div>

      {/* Bulk actions, while something is ticked */}
      {chosenIds.length > 0 && (
        <div data-testid="package-bulk" className="flex flex-wrap items-center gap-2 border-b border-line-soft bg-soft/40 px-5 py-2.5">
          <strong className="mr-1 text-sm text-ink">{chosenIds.length} selected</strong>
          <button type="button" onClick={() => handleBulkStatus("Active")} className={bulkButton} style={{ borderColor: "#bbf7d0", color: "#15803d" }}>
            <CheckCircle2 size={13} />
            Activate
          </button>
          <button type="button" onClick={() => handleBulkStatus("Hidden")} className={bulkButton} style={{ borderColor: "#fde68a", color: "#b45309" }}>
            <EyeOff size={13} />
            Hide
          </button>
          <button type="button" onClick={() => confirmThen(`Disable the ${chosenIds.length} ticked ${chosenIds.length === 1 ? "package" : "packages"}? Nobody can buy or use them until you enable them again.`, "Disable", () => handleBulkStatus("Disabled"))} className={bulkButton} style={{ borderColor: "#fecaca", color: "#dc2626" }}>
            <Ban size={13} />
            Disable
          </button>
          <button type="button" onClick={handleBulkDelete} className={bulkButton} style={{ borderColor: "#fecaca", color: "#dc2626" }}>
            <Trash2 size={13} />
            Delete
          </button>
          <button type="button" onClick={() => setSelectedIds([])} className="ml-auto text-xs font-semibold text-ink hover:underline">
            Deselect all
          </button>
        </div>
      )}

      {visiblePackages.length === 0 ? (
        packages.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-muted" data-testid="packages-empty">
            No packages yet.{" "}
            {!portal || portal.can("packages.create") ? <Link href="/dashboards/packages/create" className="font-semibold text-ink underline">
              Create your first package
            </Link> : "Ask your admin to give you one."}
          </div>
        ) : (
          <p className="px-5 py-12 text-center text-sm text-faint">No packages match this filter.</p>
        )
      ) : (
        <>
          {/* Column labels (wide screens only) */}
          <div className="hidden grid-cols-[20px_minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1fr)_80px_92px_40px] items-center gap-4 border-b border-line-soft bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint lg:grid">
            <span />
            <span className="inline-flex items-center gap-1">
              Package
              <InfoTip label="About the package column">
                Under each name: where it is sold. Universal = every site; a site name = that site&apos;s routers; All agents = every agent can sell it.
              </InfoTip>
            </span>
            <span>Price</span>
            <span>Validity</span>
            <span>Speed ↓ / ↑</span>
            <span>Customers</span>
            <span>Status</span>
            <span><span className="sr-only">Actions</span></span>
          </div>
        <ul className="divide-y divide-line-soft">
          {visiblePackages.map((pkg) => {
            const selected = selectedIds.includes(pkg.id);
            const rights = rightsOf(pkg);
            const hasMenu = rights.canEdit || rights.canDuplicate || rights.canDisableDelete || owner;
            return (
              <li
                key={pkg.id}
                data-testid="package-row"
                className={`grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 transition lg:grid-cols-[20px_minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1fr)_80px_92px_40px] ${
                  selected ? "bg-soft/60" : "hover:bg-soft/40"
                }`}
              >
                {rights.canDisableDelete ? <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => toggleSelectOne(pkg.id)}
                  aria-label={`Select ${pkg.name}`}
                  className="h-4 w-4 cursor-pointer accent-[var(--hp-primary)]"
                /> : <span />}

                {/* Package: name, tags, where it is sold */}
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5">
                    {rights.canEdit ? <Link href={`/dashboards/packages/${pkg.id}`} className="truncate font-semibold text-ink hover:underline">
                      {pkg.name}
                    </Link> : <span className="truncate font-semibold text-ink">{pkg.name}</span>}
                    {portal && !owner && rights.isOwn && <Tag>Your own</Tag>}
                    {pkg.freeTrial && <Tag tone="blue">Free Trial</Tag>}
                    {pkg.featured && <Tag tone="amber">Featured</Tag>}
                    <span className="lg:hidden">
                      <StatusPill status={pkg.status} pending={pkg.pendingApproval} />
                  {pkg.pendingApproval && owner && (
                    <button
                      type="button"
                      data-testid="approve-package"
                      title="An agent made this package. Check its price, then approve it so it can be sold."
                      onClick={() => onSetStatus(pkg.id, "Active")}
                      className="ml-1.5 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-on-primary"
                    >
                      Approve
                    </button>
                  )}
                    </span>
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <RouterIcon size={12} className="shrink-0 text-faint" aria-label="Router" />
                    {soldOn(pkg)}
                  </div>
                  {/* Small screens: the figures under the name */}
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2 lg:hidden">
                    {seesPrice && <span className="font-bold text-ink">{localizeAmountString(pkg.price)}</span>}
                    <span className="inline-flex items-center gap-1"><Clock size={12} className="text-faint" />{packageLimitText(pkg)}</span>
                    <span className="inline-flex items-center gap-1"><ArrowDown size={12} className="text-faint" />{pkg.download}</span>
                    <span className="inline-flex items-center gap-1"><ArrowUp size={12} className="text-faint" />{pkg.upload}</span>
                    {seesCustomers && <span className="inline-flex items-center gap-1"><Users size={12} className="text-faint" />{(customers.get(pkg.name) ?? 0)}</span>}
                  </p>
                </div>

                {/* Wide screens: one column each */}
                <span className="hidden font-bold tabular-nums text-ink lg:block">{seesPrice ? localizeAmountString(pkg.price) : "—"}</span>
                <span className="hidden text-sm text-ink-2 lg:block">{packageLimitText(pkg)}</span>
                <span className="hidden whitespace-nowrap text-sm text-ink-2 lg:block">
                  {pkg.download} <span className="text-faint">/</span> {pkg.upload}
                </span>
                <span className="hidden text-sm font-semibold tabular-nums text-ink lg:block">{seesCustomers ? customers.get(pkg.name) ?? 0 : "—"}</span>
                <span className="hidden lg:block">
                  <StatusPill status={pkg.status} pending={pkg.pendingApproval} />
                  {pkg.pendingApproval && owner && (
                    <button
                      type="button"
                      data-testid="approve-package"
                      title="An agent made this package. Check its price, then approve it so it can be sold."
                      onClick={() => onSetStatus(pkg.id, "Active")}
                      className="ml-1.5 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-on-primary"
                    >
                      Approve
                    </button>
                  )}
                </span>

                {/* Actions */}
                <div className="col-start-3 row-start-1 flex items-center justify-end gap-1.5 lg:col-start-8 lg:w-[40px]">
                  {hasMenu && <button
                    type="button"
                    onClick={(event) => handleOpenMenu(pkg.id, event)}
                    className="rounded-lg border border-line-strong p-1.5 text-ink-2 hover:bg-soft"
                    aria-label="Package actions"
                  >
                    <MoreVertical size={15} />
                  </button>}

                  {openMenu === pkg.id && (
                    <DropdownMenuPortal anchorRect={menuRect} onClose={closeMenu} width={230}>
                      {rights.canEdit && <Link href={`/dashboards/packages/${pkg.id}`} className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft" onClick={closeMenu}>
                        <Eye size={15} />
                        View Package
                      </Link>}
                      {rights.canEdit && <Link href={`/dashboards/packages/${pkg.id}`} className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft" onClick={closeMenu}>
                        <Pencil size={15} />
                        Edit Package
                      </Link>}
                      {rights.canDuplicate && <button
                        type="button"
                        onClick={() => {
                          duplicatePackage(pkg.id);
                          closeMenu();
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft"
                      >
                        <Copy size={15} />
                        Duplicate Package
                      </button>}
                      {!portal && <Link
                        href={`/dashboards/packages/${pkg.id}#push-to-agents`}
                        className="flex items-center gap-2 px-4 py-2.5 text-sm text-amber-700 hover:bg-amber-50"
                        onClick={closeMenu}
                      >
                        <UserCheck size={15} />
                        Push to Agents
                      </Link>}

                      {rights.canDisableDelete && <>
                      <div className="my-2 border-t border-line-soft" />

                      <button
                        type="button"
                        onClick={() => {
                          onSetStatus(pkg.id, pkg.status === "Hidden" ? "Active" : "Hidden");
                          closeMenu();
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-amber-700 hover:bg-amber-50"
                      >
                        {pkg.status === "Hidden" ? <Eye size={15} /> : <EyeOff size={15} />}
                        {pkg.pendingApproval ? "Approve" : pkg.status === "Hidden" ? "Unhide" : "Hide"} Package
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          closeMenu();
                          if (pkg.status === "Disabled") onSetStatus(pkg.id, "Active");
                          else confirmThen(`Disable ${pkg.name}? Nobody can buy or use it until you enable it again.`, "Disable", () => onSetStatus(pkg.id, "Disabled"));
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-sm hover:bg-soft"
                        style={{ color: pkg.status === "Disabled" ? "#15803d" : "#dc2626" }}
                      >
                        {pkg.status === "Disabled" ? <CheckCircle2 size={15} /> : <Ban size={15} />}
                        {pkg.status === "Disabled" ? "Enable" : "Disable"} Package
                      </button>

                      <div className="my-2 border-t border-line-soft" />
                      </>}

                      {owner && <button
                        type="button"
                        onClick={() => {
                          closeMenu();
                          void endVouchers(pkg);
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-sm hover:bg-soft"
                        style={{ color: "#dc2626" }}
                      >
                        <CircleSlash size={15} />
                        End All Its Vouchers
                      </button>}
                      {rights.canDisableDelete && <button
                        type="button"
                        onClick={() => {
                          setPendingDelete([pkg]);
                          closeMenu();
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold hover:bg-soft"
                        style={{ color: "#dc2626" }}
                      >
                        <Trash2 size={15} />
                        Delete Package
                      </button>}
                    </DropdownMenuPortal>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        </>
      )}

      <DeletePackageDialog packages={pendingDelete} vouchers={vouchers} onDelete={confirmDelete} onCancel={() => setPendingDelete(null)} />
    </article>
  );
}
