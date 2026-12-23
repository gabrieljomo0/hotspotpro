"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useState } from "react";
import { LifeBuoy } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { firstDay, sumDays, type SalesDays } from "./period";

import { Badge, Card, ContactLinks, Loading, Stat, SubscriptionBadge, Table, Td, ago, bytes, money, useApi, PageInfo } from "./ui";
import type { TenantRow } from "./businesses/page";
import type { Earnings } from "./earnings/page";
import type { Requests } from "./requests/page";

type Overview = {
  totals: {
    businesses: number; active: number; suspended: number; accounts: number; routers: number; routersOnline: number;
    vouchers: number; agents: number; installers: number; activeUsers: number; liveSessions: number;
    paymentsPaid: number; paymentsPending: number; dataBytes: number;
    revenue: Record<string, number>; revenueToday: Record<string, number>; revenue30d: Record<string, number>;
  };
  signups: { day: string; count: number }[];
  topBusinesses: { id: string; name: string; revenue30d: Record<string, number>; routers: number }[];
  recentActivity: { id: string; at: string; type: string; text: string; tenantId?: string | null }[];
  salesByBusiness?: { id: string; name: string; routers: number; days: SalesDays }[];
};

const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);

export default function SuperAdminOverview() {
  const { data, error } = useApi<Overview>("/api/super/overview");
  // Customer sales for the chosen period (this month to start).
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("month"));
  const [nowMs] = useState(() => Date.now());
  const tenants = useApi<{ tenants: TenantRow[] }>("/api/super/tenants").data?.tenants ?? [];
  const earnings = useApi<Earnings>("/api/super/earnings", 60000).data;
  const requests = useApi<Requests>("/api/super/requests", 60000).data;
  if (!data) return <Loading error={error} />;
  const t = data.totals;
  const byBusiness = data.salesByBusiness ?? [];
  const oldest = byBusiness.reduce<number | undefined>((min, b) => { const f = firstDay(b.days); return f !== undefined && (min === undefined || f < min) ? f : min; }, undefined);
  const range = selBounds(period, nowMs, oldest ?? nowMs);
  const inPeriod = byBusiness.map((b) => ({ ...b, sales: sumDays(b.days, range.start, range.end) }));
  const periodMoney: Record<string, number> = {};
  for (const b of inPeriod) for (const [cur, v] of Object.entries(b.sales.m)) periodMoney[cur] = (periodMoney[cur] ?? 0) + v;
  const periodCount = inPeriod.reduce((n, b) => n + b.sales.n, 0);
  const topInPeriod = inPeriod.filter((b) => b.sales.n > 0).sort((a, b) => total(b.sales.m) - total(a.sales.m)).slice(0, 5);
  const startOfToday = new Date(nowMs).setHours(0, 0, 0, 0);
  const salesFrom = (start: number) => {
    const out = { n: 0, m: {} as Record<string, number> };
    for (const b of byBusiness) {
      const s = sumDays(b.days, start, nowMs + 86400000);
      out.n += s.n;
      for (const [cur, v] of Object.entries(s.m)) out.m[cur] = Math.round(((out.m[cur] ?? 0) + v) * 100) / 100;
    }
    return out;
  };
  const salesToday = salesFrom(startOfToday);
  const salesAll = salesFrom(0);
  const waiting = requests ? requests.gateways.filter((g) => !g.handled).length + requests.withdrawals.filter((w) => w.status === "pending").length : 0;
  const live = tenants.filter((b) => b.status === "active");
  const subCount = (mode: string) => live.filter((b) => b.subscription.mode === mode).length;
  const needHelp = tenants
    .filter((b) => b.help.length > 0)
    .sort((a, b) => Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)));
  return (
    <>
      <PageInfo>Everything happening across every business on this site. Updates every few seconds.</PageInfo>

      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-faint">Your business</p>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="my-earnings">
        <Link href="/super-admin/earnings"><Stat label="My earnings this month" value={earnings ? money(earnings.totals.month) : "…"} hint={earnings ? `All time: ${money(earnings.totals.all)}` : undefined} /></Link>
        <Link href="/super-admin/earnings"><Stat label="Monthly recurring" value={earnings ? money(earnings.monthlyRecurring) : "…"} hint={earnings ? `${earnings.counts.paying} paying businesses` : undefined} /></Link>
        <Link href="/super-admin/earnings"><Stat label="Renewals due (7 days)" value={earnings ? earnings.dueSoon.length : "…"} hint={earnings && earnings.failed.length ? `${earnings.failed.length} automatic renewal${earnings.failed.length === 1 ? "" : "s"} failed` : "Trials and subscriptions ending"} /></Link>
        <Link href="/super-admin/requests"><Stat label="Requests waiting" value={requests ? waiting : "…"} hint="Withdrawals and gateway requests" /></Link>
      </div>

      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-faint">Across all businesses</p>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/super-admin/businesses?filter=norouter"><Stat label="Businesses" value={t.businesses} hint={`${t.active} active · ${t.suspended} suspended · ${tenants.filter((b) => b.stats.routers === 0).length} with no router yet`} /></Link>
        <Stat label="Routers" value={t.routers} hint={`${t.routersOnline} online`} />
        <Stat label="Customers online now" value={t.liveSessions} hint={`${t.activeUsers} on the Active Users lists`} />
        <Stat label="Accounts" value={t.accounts} hint={`${t.agents} agent${t.agents === 1 ? "" : "s"} · ${t.installers} installer${t.installers === 1 ? "" : "s"}`} />
        <Stat label={`Voucher sales · ${selLabel(period, nowMs)}`} value={money(periodMoney)} hint={`${periodCount} sold, cash and online (pick the period below)`} />
        <Stat label="Voucher sales today" value={money(salesToday.m)} hint={`${salesToday.n} sold · ${money(t.revenueToday)} paid online`} />
        <Stat label="Voucher sales, all time" value={money(salesAll.m)} hint={`${salesAll.n} sold · ${money(t.revenue)} paid online`} />
        <Stat label="Data used (all routers)" value={bytes(t.dataBytes)} hint={`${t.vouchers} vouchers issued`} />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/super-admin/businesses?filter=trial"><Stat label="On free trial" value={subCount("trial")} hint="The free months for new businesses" /></Link>
        <Link href="/super-admin/businesses?filter=paid"><Stat label="Paying" value={subCount("paid")} hint={`${live.filter((b) => b.billing.autoRenew).length} renew automatically`} /></Link>
        <Link href="/super-admin/businesses?filter=grace"><Stat label="In grace (must renew)" value={subCount("grace")} hint="7 days after the end" /></Link>
        <Link href="/super-admin/businesses?filter=locked"><Stat label="Deactivated" value={live.filter((b) => b.subscription.mode === "locked" || (b.subscription.routers ?? []).some((r) => r.locked)).length} hint="Not paid: all or some routers off" /></Link>
      </div>

      <Card
        title={`Needs help (${needHelp.length})`}
        subtitle="Businesses that are stuck or about to lose service. Contact them straight from here."
        action={<Link href="/super-admin/businesses?filter=help" className="text-sm font-semibold text-ink">See all</Link>}
      >
        <div data-testid="needs-help">
          <Table head={["Business", "Why", "Subscription", "Contact"]} empty={needHelp.length ? undefined : "Everyone is fine right now."}>
            {needHelp.slice(0, 8).map((b) => (
              <tr key={b.id} className="align-top">
                <Td>
                  <Link href={`/super-admin/businesses/${b.id}`} className="font-semibold text-ink hover:underline">{b.name}</Link>
                  <p className="text-xs text-faint">{b.owner?.name || b.owner?.email || ""}</p>
                </Td>
                <Td>
                  <ul className="space-y-0.5">
                    {b.help.map((h) => (
                      <li key={h.code} className={`flex items-center gap-1 text-xs font-semibold ${h.urgent ? "text-red-600" : "text-amber-700"}`}>
                        <LifeBuoy size={12} /> {h.text}
                      </li>
                    ))}
                  </ul>
                </Td>
                <Td><SubscriptionBadge sub={b.subscription} suspended={b.status === "suspended"} /></Td>
                <Td><ContactLinks owner={b.owner} compact /></Td>
              </tr>
            ))}
          </Table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="New businesses, last 14 days">
          <div className="h-56 px-3 pb-4 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.signups.map((s) => ({ ...s, label: s.day.slice(5) }))}>
                <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                <Tooltip formatter={(v) => [String(v), "Sign-ups"]} />
                <Bar dataKey="count" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Top businesses by voucher sales"
          subtitle={`${selLabel(period, nowMs)} · ${money(periodMoney)} from ${periodCount} voucher${periodCount === 1 ? "" : "s"}`}
          action={<Link href="/super-admin/businesses" className="text-sm font-semibold text-ink">All businesses</Link>}
        >
          <div className="border-b border-line-soft px-5 py-3">
            <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="start" testId="overview-sales-period" />
          </div>
          <Table head={["Business", "Routers", "Vouchers sold", "Sales"]} empty={topInPeriod.length ? undefined : "No voucher sales in this period."}>
            {topInPeriod.map((b) => (
              <tr key={b.id}>
                <Td><Link href={`/super-admin/businesses/${b.id}`} className="font-semibold text-ink hover:text-ink">{b.name}</Link></Td>
                <Td>{b.routers}</Td>
                <Td>{b.sales.n}</Td>
                <Td>{money(b.sales.m)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card title="Latest activity" action={<Link href="/super-admin/activity" className="text-sm font-semibold text-ink">Full log</Link>}>
        <Table head={["When", "What happened"]} empty={data.recentActivity.length ? undefined : "Nothing yet."}>
          {data.recentActivity.map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap">{ago(e.at)}</Td>
              <Td><Badge tone={e.type.includes("suspend") || e.type === "deleted" ? "red" : e.type === "signup" ? "green" : "blue"}>{e.type}</Badge> <span className="ml-2">{e.text}</span></Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
