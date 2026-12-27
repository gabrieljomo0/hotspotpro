"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ExternalLink, LifeBuoy } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import {
  Badge, Card, ContactLinks, Loading, SubscriptionBadge, Table, Td, ago, money, useApi,
  type HelpReason, type Owner, type Subscription, PageInfo } from "../ui";
import { dayText } from "@/lib/dates";
import { ListBar } from "../ListBar";
import { openDashboard } from "../openDashboard";
import { dayMs, sumDays } from "../period";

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

/** Vouchers sold in the chosen dates: how many, how many of them online, and their worth. */
function salesIn(days: TenantRow["voucherSales"], start: number, end: number) {
  const on = Object.entries(days ?? {}).reduce((n, [d, row]) => (dayMs(d) >= start && dayMs(d) < end ? n + row.on : n), 0);
  return { ...sumDays(days, start, end), on };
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
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("month"));
  const [nowMs] = useState(() => Date.now());

  // Straight into a business's own dashboard, to see what they see and help them.
  async function open(tenantId: string) {
    setOpening(tenantId);
    try {
      await openDashboard(tenantId);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Could not open the dashboard.");
    }
    setOpening(null);
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tenants ?? [])
      .filter((t) => matches(t, filter))
      .filter((t) => !q || `${t.name} ${t.tag} ${t.owner?.name ?? ""} ${t.owner?.email ?? ""} ${t.owner?.phone ?? ""} ${t.owner?.whatsapp ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (filter === "help" ? Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)) : 0) || b.createdAt.localeCompare(a.createdAt));
  }, [data, query, filter]);

  if (!data) return <Loading error={error} />;
  const { start, end } = selBounds(period, nowMs, 0);
  const total = rows.reduce((acc, t) => {
    const x = salesIn(t.voucherSales, start, end);
    acc.n += x.n;
    for (const [cur, v] of Object.entries(x.m)) acc.m[cur] = Math.round(((acc.m[cur] ?? 0) + v) * 100) / 100;
    return acc;
  }, { n: 0, m: {} as Record<string, number> });
  const count = (f: Filter) => data.tenants.filter((t) => matches(t, f)).length;
  const FILTERS: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "help", label: "Needs help" },
    { id: "norouter", label: "No router" },
    { id: "free", label: "Free access" },
    { id: "trial", label: "On trial" },
    { id: "paid", label: "Paid" },
    { id: "grace", label: "In grace" },
    { id: "locked", label: "Deactivated" },
    { id: "suspended", label: "Suspended" },
    { id: "testing", label: "Testing" },
  ];

  return (
    <>
      <PageInfo>Everyone who has created an account. Search by name, email or phone; open one to see its details and help them.</PageInfo>

      <ListBar query={query} onQuery={setQuery} placeholder="Search by business, owner, email or phone" pills={FILTERS.map((f) => ({ ...f, count: count(f.id) }))} value={filter} onPick={setFilter}>
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} testId="sales-period" />
      </ListBar>

      <Card title={`${rows.length} business${rows.length === 1 ? "" : "es"}`} action={<p className="text-sm text-muted" data-testid="sales-total">Sales, {selLabel(period, nowMs).split(" · ").pop()}: <b className="text-ink">{money(total.m)}</b> · {total.n} voucher{total.n === 1 ? "" : "s"} sold</p>}>
        <Table head={["Business", "Owner", "Subscription", "Routers", "Sales", "Last seen", ""]} empty={rows.length ? undefined : "No businesses match."}>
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
                {t.owner ? <>{t.owner.name || "—"}<p className="text-xs text-faint [overflow-wrap:anywhere]">{t.owner.email || t.owner.phone}</p><div className="mt-1.5"><ContactLinks owner={t.owner} compact /></div></> : "—"}
              </Td>
              <Td>
                <SubscriptionBadge sub={t.subscription} suspended={t.status === "suspended"} />
                {t.billing.autoRenew && <p className="mt-1 text-xs text-emerald-700">Auto-renew on</p>}
              </Td>
              <Td>
                {t.stats.routers === 0 ? <span className="text-faint">none</span> : <Badge tone={t.stats.routersOnline === 0 ? "red" : "green"}>{t.stats.routersOnline}/{t.stats.routers} online</Badge>}
              </Td>
              <Td className="whitespace-nowrap">
                <span data-testid="business-sales">{(() => {
                  const x = salesIn(t.voucherSales, start, end);
                  return x.n === 0 ? <span className="text-faint">no sales</span> : (
                    <>
                      <span className="font-semibold text-ink">{money(x.m)}</span>
                      <span className="block text-xs text-faint">{x.n} sold{x.on ? ` · ${x.on} online` : ""}</span>
                    </>
                  );
                })()}</span>
              </Td>
              <Td className="whitespace-nowrap">{ago(t.owner?.lastLoginAt)}<p className="text-xs text-faint">Joined {dayText(t.createdAt)}</p></Td>
              <Td>
                <button
                  type="button"
                  data-testid="open-dashboard"
                  disabled={opening !== null}
                  onClick={() => void open(t.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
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
