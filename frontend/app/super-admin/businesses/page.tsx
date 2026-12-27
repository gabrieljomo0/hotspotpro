"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ExternalLink, LifeBuoy, Search } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import {
  Badge, Card, ContactLinks, Loading, SubscriptionBadge, Table, Td, ago, api, inputClass, money, useApi,
  type HelpReason, type Owner, type Subscription, PageInfo } from "../ui";
import { dayText } from "@/lib/dates";

export type TenantRow = {
  id: string; tag: string; name: string; status: "active" | "suspended"; createdAt: string;
  owner: Owner;
  stats: {
    routers: number; routersOnline: number; vouchers: number; agents: number; installers: number; activeUsers: number;
    paymentsPaid: number; paymentsPending: number; revenue30d: Record<string, number>; lastActivityAt: string | null;
  };
  subscription: Subscription;
  testing?: { at: string } | null;
  billing: { autoRenew: boolean; method: string | null; lastRenewalFailed: boolean; lastResult: string | null };
  referredBy: { id: string; name: string } | null;
  /** Vouchers used and paid for, per day: how many, how many online, and their worth. */
  voucherSales?: Record<string, { n: number; on: number; m: Record<string, number> }>;
  help: HelpReason[];
};

type SalesWindow = "today" | "7d" | "30d" | "all";
const WINDOWS: { id: SalesWindow; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "all", label: "All time" },
];

/** Sales in the chosen window (days are "YYYY-MM-DD"; today counts as one of the 7 / 30). */
function salesIn(days: TenantRow["voucherSales"], w: SalesWindow) {
  const out = { n: 0, on: 0, m: {} as Record<string, number> };
  if (!days) return out;
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  if (w === "7d") from.setDate(from.getDate() - 6);
  if (w === "30d") from.setDate(from.getDate() - 29);
  const pad = (x: number) => String(x).padStart(2, "0");
  const fromKey = w === "all" ? "" : `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
  for (const [d, row] of Object.entries(days)) {
    if (d < fromKey) continue;
    out.n += row.n;
    out.on += row.on;
    for (const [cur, v] of Object.entries(row.m)) out.m[cur] = Math.round(((out.m[cur] ?? 0) + v) * 100) / 100;
  }
  return out;
}

type Filter = "all" | "help" | "norouter" | "trial" | "paid" | "grace" | "locked" | "free" | "testing" | "suspended";

function matches(t: TenantRow, f: Filter) {
  if (f === "all") return true;
  if (f === "help") return t.help.length > 0;
  if (f === "norouter") return t.stats.routers === 0;
  if (f === "testing") return !!t.testing;
  if (f === "suspended") return t.status === "suspended";
  if (t.status === "suspended") return false;
  if (f === "free") return t.subscription.given === true;
  if (f === "locked" && (t.subscription.routers ?? []).some((r) => r.locked)) return true;
  return t.subscription.mode === f;
}

function BusinessesList() {
  const { data, error } = useApi<{ tenants: TenantRow[] }>("/api/super/tenants");
  const initial = (useSearchParams().get("filter") as Filter | null) ?? "all";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(initial);
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const [salesWindow, setSalesWindow] = useState<SalesWindow>("30d");

  // Straight into a business's own dashboard, to see what they see and help them.
  async function openDashboard(tenantId: string) {
    setOpening(tenantId);
    try {
      await api("/api/super/view", { method: "POST", body: JSON.stringify({ tenantId }) });
      purgeLocalCache(); // never mix this business's data with another's cached copy
      window.location.assign("/dashboards");
    } catch (e) {
      setOpening(null);
      window.alert(e instanceof Error ? e.message : "Could not open the dashboard.");
    }
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tenants ?? [])
      .filter((t) => matches(t, filter))
      .filter((t) => !q || `${t.name} ${t.tag} ${t.owner?.name ?? ""} ${t.owner?.email ?? ""} ${t.owner?.phone ?? ""} ${t.owner?.whatsapp ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (filter === "help" ? Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)) : 0) || b.createdAt.localeCompare(a.createdAt));
  }, [data, query, filter]);

  if (!data) return <Loading error={error} />;
  const count = (f: Filter) => data.tenants.filter((t) => matches(t, f)).length;
  const FILTERS: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "help", label: "Needs help" },
    { id: "norouter", label: "No router yet" },
    { id: "free", label: "Free access" },
    { id: "trial", label: "On trial" },
    { id: "paid", label: "Paid" },
    { id: "grace", label: "In grace" },
    { id: "locked", label: "Deactivated" },
    { id: "suspended", label: "Suspended" },
    { id: "testing", label: "Testing accounts" },
  ];

  return (
    <>
      <PageInfo>Everyone who has created an account. Search by name, email or phone; open one to see its details and help them.</PageInfo>

      <div className="mb-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            data-testid={`filter-${f.id}`}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${filter === f.id ? "bg-primary text-on-primary" : "border border-line-strong bg-surface text-ink-2 hover:bg-soft"}`}
          >
            {f.label} <span className={filter === f.id ? "opacity-70" : "text-faint"}>{count(f.id)}</span>
          </button>
        ))}
      </div>
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-3 text-faint" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by business, owner, email or phone" className={`${inputClass} pl-9`} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2" data-testid="sales-window">
        <span className="text-xs font-bold uppercase tracking-wide text-faint">Sales for</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-line-strong bg-surface">
          {WINDOWS.map((w) => (
            <button
              key={w.id}
              type="button"
              data-testid={`sales-window-${w.id}`}
              onClick={() => setSalesWindow(w.id)}
              className={`px-3 py-1.5 text-xs font-semibold ${salesWindow === w.id ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"}`}
            >
              {w.label}
            </button>
          ))}
        </div>
        {(() => {
          const all = rows.reduce((acc, t) => {
            const x = salesIn(t.voucherSales, salesWindow);
            acc.n += x.n;
            for (const [cur, v] of Object.entries(x.m)) acc.m[cur] = Math.round(((acc.m[cur] ?? 0) + v) * 100) / 100;
            return acc;
          }, { n: 0, m: {} as Record<string, number> });
          return <span className="text-sm text-muted" data-testid="sales-window-total">All shown: <b className="text-ink">{money(all.m)}</b> · {all.n} voucher{all.n === 1 ? "" : "s"} sold</span>;
        })()}
      </div>

      <Card>
        <Table head={["Business", "Owner", "Contact", "Subscription", "Routers", `Sales (${WINDOWS.find((w) => w.id === salesWindow)?.label.toLowerCase()})`, "Last seen", "Joined", ""]} empty={rows.length ? undefined : "No businesses match."}>
          {rows.map((t) => (
            <tr
              key={t.id}
              data-testid="business-row"
              onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button")) router.push(`/super-admin/businesses/${t.id}`); }}
              className="cursor-pointer align-top hover:bg-soft-2"
            >
              <Td className="md:min-w-[160px]">
                <Link href={`/super-admin/businesses/${t.id}`} className="font-semibold text-ink hover:underline">{t.name}</Link>
                {t.testing && <span className="ml-2"><Badge tone="amber">Testing account</Badge></span>}
                {t.referredBy && (
                  <p className="mt-0.5 text-xs text-muted" data-testid="referred-by">
                    Referred by <Link href={`/super-admin/businesses/${t.referredBy.id}`} className="font-semibold text-ink-2 hover:underline">{t.referredBy.name}</Link>
                  </p>
                )}
                {t.help.length > 0 && (
                  <p className={`mt-1 flex items-center gap-1 text-xs font-semibold ${t.help.some((h) => h.urgent) ? "text-red-600" : "text-amber-700"}`}>
                    <LifeBuoy size={12} /> {t.help[0].text}{t.help.length > 1 ? ` +${t.help.length - 1}` : ""}
                  </p>
                )}
              </Td>
              <Td>
                {t.owner ? <>{t.owner.name || "—"}<p className="text-xs text-faint">{t.owner.email || t.owner.phone}</p></> : "—"}
              </Td>
              <Td><ContactLinks owner={t.owner} compact /></Td>
              <Td>
                <SubscriptionBadge sub={t.subscription} suspended={t.status === "suspended"} />
                {t.billing.autoRenew && <p className="mt-1 text-xs text-emerald-700">Auto-renew on</p>}
              </Td>
              <Td>
                {t.stats.routers === 0 ? <span className="text-faint">none</span> : <Badge tone={t.stats.routersOnline === 0 ? "red" : "green"}>{t.stats.routersOnline}/{t.stats.routers} online</Badge>}
              </Td>
              <Td className="whitespace-nowrap">
                <span data-testid="business-sales">{(() => {
                  const x = salesIn(t.voucherSales, salesWindow);
                  return x.n === 0 ? <span className="text-faint">no sales</span> : (
                    <>
                      <span className="font-semibold text-ink">{money(x.m)}</span>
                      <span className="block text-xs text-faint">{x.n} sold{x.on ? ` · ${x.on} online` : ""}</span>
                    </>
                  );
                })()}</span>
              </Td>
              <Td className="whitespace-nowrap">{ago(t.owner?.lastLoginAt)}</Td>
              <Td className="whitespace-nowrap">{dayText(t.createdAt)}</Td>
              <Td>
                <button
                  type="button"
                  data-testid="open-dashboard"
                  disabled={opening !== null}
                  onClick={() => openDashboard(t.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-[#333] disabled:opacity-50"
                >
                  <ExternalLink size={13} /> {opening === t.id ? "Opening…" : "Open dashboard"}
                </button>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

/** Starts afresh when the filter in the address changes (a menu search result opened from this same page). */
function BusinessesByAddress() {
  return <BusinessesList key={useSearchParams().get("filter") ?? "all"} />;
}

export default function BusinessesPage() {
  return (
    <Suspense fallback={<Loading error={null} />}>
      <BusinessesByAddress />
    </Suspense>
  );
}
