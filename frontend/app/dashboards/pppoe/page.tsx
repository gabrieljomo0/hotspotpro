"use client";

// PPPoE → Customers: everyone on a fixed line, one per line like the Routers list, with whether they
// are online, paid up or cut off. Record a payment straight from the list.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banknote, ChevronRight, Plus, Search, UserRound } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PppoeTabs, RecordPaymentModal, StatePill } from "@/components/dashboard/pppoe/PppoeParts";
import { CONNECT_BY_LABEL, customerState, dateText, dueSoon, dueText, type PppoeCustomer, type PppoeState } from "@/components/dashboard/pppoe/pppoe";

type Filter = "all" | PppoeState | "due-soon";
const TEMPLATE = "lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_110px_minmax(0,1.1fr)_auto]";

export default function PppoeCustomersPage() {
  const { pppoeCustomers, packages, routers, storeReady } = useDashboard();
  const navigate = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [paying, setPaying] = useState<PppoeCustomer | null>(null);
  // eslint-disable-next-line react-hooks/purity -- paid-up states are read against the time of this render
  const now = Date.now();

  const onlineOn = new Map(routers.map((r) => [r.ip, new Set((r.pppOnline ?? []).map((u) => u.toLowerCase()))]));
  const rows = pppoeCustomers.map((c) => {
    const online = onlineOn.get(c.routerIp)?.has(c.username.toLowerCase()) ?? false;
    return { c, state: customerState(c, online, now), pkg: packages.find((p) => p.id === c.packageId), router: routers.find((r) => r.ip === c.routerIp) };
  });

  const count = (f: Filter) => rows.filter((r) => (f === "all" ? true : f === "due-soon" ? dueSoon(r.c, now) : r.state === f)).length;
  const tiles: { key: Filter; label: string }[] = [
    { key: "all", label: "All customers" },
    { key: "online", label: "Online now" },
    { key: "due-soon", label: "Due in 3 days" },
    { key: "cut-off", label: "Not paid" },
    { key: "suspended", label: "Suspended" },
  ];

  const q = query.trim().toLowerCase();
  const visible = rows
    .filter((r) => (filter === "all" ? true : filter === "due-soon" ? dueSoon(r.c, now) : r.state === filter))
    .filter((r) => !q || [r.c.name, r.c.phone, r.c.username, r.c.location, r.pkg?.name].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) => a.c.dueAtMs - b.c.dueAtMs);

  return (
    <section className="w-full" data-testid="pppoe-customers-page">
      <BackLink />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          PPPoE
          <InfoTip label="About PPPoE customers">
            Fixed-line customers (fibre, cable or their own router). Each gets a username and password and a plan. When their
            paid-up date passes, the router switches their line off by itself; record a payment and it comes back on at the next
            check-in. A customer can also be allowed to sign in on the hotspot login page with a code.
          </InfoTip>
        </h1>
        <Link
          href="/dashboards/pppoe/new"
          data-testid="pppoe-add"
          className="ml-auto inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <Plus size={16} />
          Add customer
        </Link>
      </div>
      <PppoeTabs />

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <button
            key={t.key}
            type="button"
            data-testid={`pppoe-tile-${t.key}`}
            onClick={() => setFilter(t.key)}
            aria-pressed={filter === t.key}
            className={`rounded-xl border px-4 py-3 text-left transition ${
              filter === t.key ? "border-ink bg-surface shadow-sm" : "border-line bg-surface hover:border-line-strong"
            }`}
          >
            <span className="block text-2xl font-black tabular-nums text-ink">{count(t.key)}</span>
            <span className="text-xs font-semibold text-muted">{t.label}</span>
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="pppoe-list">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <span className="text-sm text-muted">
            <b className="text-ink">{visible.length}</b> customer{visible.length === 1 ? "" : "s"}
          </span>
          <div className="relative ml-auto w-full sm:w-72">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, username…"
              aria-label="Search customers"
              className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="px-5 py-14 text-center" data-testid="pppoe-empty">
            <UserRound size={28} className="mx-auto text-faint" />
            <p className="mt-2 text-sm font-semibold text-ink">
              {!storeReady ? "Loading…" : pppoeCustomers.length === 0 ? "No PPPoE customers yet" : "Nothing matches"}
            </p>
            {storeReady && pppoeCustomers.length === 0 && (
              <Link href="/dashboards/pppoe/new" className="mt-1 inline-block text-xs font-semibold text-ink underline">
                Add your first customer
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className={`hidden gap-4 border-b border-line-soft bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint lg:grid ${TEMPLATE}`}>
              <span>Customer</span>
              <span>Username</span>
              <span>Plan</span>
              <span>Status</span>
              <span>Paid until</span>
              <span className="w-[190px]">
                <span className="sr-only">Actions</span>
              </span>
            </div>
            <ul className="divide-y divide-line-soft">
              {visible.map(({ c, state, pkg, router }) => {
                const href = `/dashboards/pppoe/${c.id}`;
                const label = (text: string) => <span className="mr-1.5 text-[11px] font-semibold text-faint lg:hidden">{text}:</span>;
                return (
                  <li
                    key={c.id}
                    data-testid="pppoe-row"
                    onClick={() => navigate.push(href)}
                    className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 text-sm transition hover:bg-soft/50 ${TEMPLATE}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{c.name}</p>
                      <p className="truncate text-xs text-muted">
                        {[c.phone, router?.name.split(" (")[0] ?? "No router"].filter(Boolean).join(" · ")}
                      </p>
                    </div>

                    <div className="col-start-2 row-start-1 flex items-center justify-end gap-1.5 lg:col-start-6 lg:w-[190px]" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        data-testid="pppoe-pay"
                        onClick={() => setPaying(c)}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover"
                      >
                        <Banknote size={13} /> Payment
                      </button>
                      <Link
                        href={href}
                        className="hidden items-center gap-1 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft sm:inline-flex"
                      >
                        Open <ChevronRight size={13} />
                      </Link>
                    </div>

                    <div className="min-w-0 lg:col-start-2 lg:row-start-1">
                      {label("Username")}
                      <span className="font-mono text-xs text-ink-2">{c.username}</span>
                      <span className="block text-[11px] text-faint">{CONNECT_BY_LABEL[c.connectBy]}</span>
                    </div>

                    <div className="min-w-0 lg:col-start-3 lg:row-start-1">
                      {label("Plan")}
                      <span className="text-xs font-semibold text-ink">{pkg?.name ?? "Plan deleted"}</span>
                      {pkg && (
                        <span className="block text-[11px] text-faint">
                          {pkg.downloadMbps}/{pkg.uploadMbps} Mbps
                        </span>
                      )}
                    </div>

                    <div className="lg:col-start-4 lg:row-start-1">
                      <StatePill state={state} />
                    </div>

                    <div className="min-w-0 lg:col-start-5 lg:row-start-1">
                      {label("Paid until")}
                      <span className="text-xs font-semibold text-ink">{dateText(c.dueAtMs)}</span>
                      <span className={`block text-[11px] ${c.dueAtMs <= now ? "text-red-600" : dueSoon(c, now) ? "text-amber-700" : "text-faint"}`}>
                        {dueText(c.dueAtMs, now)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {paying && <RecordPaymentModal customer={paying} onClose={() => setPaying(null)} />}
    </section>
  );
}
