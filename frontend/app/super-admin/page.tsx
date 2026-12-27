"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useEffect, useState } from "react";
import { LifeBuoy } from "lucide-react";

import { PeriodPicker, newPeriod, parseWhen, periodBars, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { dayMs, firstDay, sumDays, type SalesDays } from "./period";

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
  salesByBusiness?: { id: string; name: string; routers: number; days: Record<string, { n: number; on?: number; m: Record<string, number> }>; online?: SalesDays }[];
  dataDays?: Record<string, number>;
};

type Entry = Overview["recentActivity"][number];

const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
const addMoney = (into: Record<string, number>, from: Record<string, number>) => {
  for (const [cur, v] of Object.entries(from)) into[cur] = Math.round(((into[cur] ?? 0) + v) * 100) / 100;
};
const grid = "mb-6 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4";
const heading = "mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-faint";

export default function SuperAdminOverview() {
  const { data, error } = useApi<Overview>("/api/super/overview");
  // One period for the whole page (this month to start). What can't have a date is under "Right now".
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("month"));
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const tenants = useApi<{ tenants: TenantRow[] }>("/api/super/tenants").data?.tenants ?? [];
  const earnings = useApi<Earnings>("/api/super/earnings", 60000).data;
  const requests = useApi<Requests>("/api/super/requests", 60000).data;
  const activity = useApi<{ entries: Entry[] }>("/api/super/activity?limit=1000", 30000).data;
  if (!data) return <Loading error={error} />;
  const t = data.totals;
  const byBusiness = data.salesByBusiness ?? [];
  const joined = tenants.map((b) => Date.parse(b.createdAt)).filter(Number.isFinite);
  // Where "All time" starts: the first sale, sign-up or payment to you.
  const oldest = Math.min(nowMs, ...joined, ...byBusiness.flatMap((b) => firstDay(b.days) ?? []), ...(earnings?.payments ?? []).map((p) => Date.parse(p.at)).filter(Number.isFinite));
  const range = selBounds(period, nowMs, oldest);
  const inRange = (ms: number) => ms >= range.start && ms < range.end;
  const label = selLabel(period, nowMs);
  const future = range.start > nowMs;

  const inPeriod = byBusiness.map((b) => ({ ...b, sales: sumDays(b.days, range.start, range.end) }));
  const sold = inPeriod.filter((b) => b.sales.n > 0).sort((a, b) => total(b.sales.m) - total(a.sales.m));
  const periodMoney: Record<string, number> = {};
  const onlineMoney: Record<string, number> = {};
  let periodCount = 0, onlineCount = 0;
  for (const b of inPeriod) {
    periodCount += b.sales.n;
    addMoney(periodMoney, b.sales.m);
    addMoney(onlineMoney, sumDays(b.online, range.start, range.end).m);
    for (const [d, row] of Object.entries(b.days)) if (inRange(dayMs(d))) onlineCount += row.on ?? 0;
  }
  const dataUsed = Object.entries(data.dataDays ?? {}).reduce((n, [d, v]) => (inRange(dayMs(d)) ? n + v : n), 0);
  const myPayments = (earnings?.payments ?? []).filter((p) => inRange(Date.parse(p.at)));
  const myMoney: Record<string, number> = {};
  for (const p of myPayments) addMoney(myMoney, { [p.currency]: p.amount });
  const newOnes = joined.filter(inRange).length;
  const signupBars = periodBars(period, nowMs, oldest).map((b) => ({ label: b.label, count: joined.filter((ms) => ms >= b.start && ms < b.end).length }));
  const ending = (earnings?.endings ?? []).filter((s) => inRange(s.untilMs));
  const asked = requests ? [...requests.gateways.map((g) => g.requestedAt), ...requests.withdrawals.map((w) => w.at)].filter((at) => inRange(parseWhen(at))).length : 0;
  const entries = (activity?.entries ?? []).filter((e) => inRange(Date.parse(e.at)));

  const waiting = requests ? requests.gateways.filter((g) => !g.handled).length + requests.withdrawals.filter((w) => w.status === "pending").length : 0;
  const live = tenants.filter((b) => b.status === "active");
  const subCount = (mode: string) => live.filter((b) => b.subscription.mode === mode).length;
  const needHelp = tenants
    .filter((b) => b.help.length > 0)
    .sort((a, b) => Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)));
  return (
    <>
      <PageInfo>Everything happening across every business on this site. Pick a day, week, month, year or your own dates at the top: the first cards, the chart, the top businesses and the activity follow it. &quot;Right now&quot; is always the present. Updates every few seconds.</PageInfo>

      <div className="mb-5" data-testid="overview-period-bar">
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="start" allowFuture testId="overview-period" />
        {future && <p className="mt-2 text-sm text-muted" data-testid="overview-future">This date has not come yet, so there are no sales. You can see which subscriptions end then.</p>}
      </div>

      <div className={grid} data-testid="overview-period-cards">
        <Link href="/super-admin/earnings"><Stat label="My earnings" value={earnings ? money(myMoney) : "…"} hint={`${myPayments.length} payment${myPayments.length === 1 ? "" : "s"} from businesses`} /></Link>
        <Stat label="Voucher sales" value={money(periodMoney)} hint={`${money(onlineMoney)} paid online`} />
        <Stat label="Vouchers sold" value={periodCount} hint={`${onlineCount} online · ${periodCount - onlineCount} walk-in`} />
        <Stat label="Data used" value={bytes(dataUsed)} hint="All routers together" />
        <Stat label="New businesses" value={newOnes} hint="Signed up" />
        <Stat label="Businesses that sold" value={sold.length} hint={`Out of ${byBusiness.length}`} />
        <Link href="/super-admin/earnings"><Stat label="Subscriptions ending" value={earnings ? ending.length : "…"} hint={ending.length ? `${ending.filter((s) => s.autoRenew).length} renew automatically` : "Trials and paid"} /></Link>
        <Link href="/super-admin/requests"><Stat label="Requests received" value={requests ? asked : "…"} hint="Withdrawals and gateways" /></Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="New businesses" subtitle={label}>
          <div className="h-56 px-3 pb-4 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={signupBars}>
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
          subtitle={`${label} · ${money(periodMoney)} from ${periodCount} voucher${periodCount === 1 ? "" : "s"}`}
          action={<Link href="/super-admin/businesses" className="text-sm font-semibold text-ink">All businesses</Link>}
        >
          <Table head={["Business", "Routers", "Vouchers sold", "Sales"]} empty={sold.length ? undefined : "No voucher sales in this period."}>
            {sold.slice(0, 5).map((b) => (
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

      <Card title="Activity" subtitle={label} action={<Link href="/super-admin/activity" className="text-sm font-semibold text-ink">Full log</Link>}>
        <Table head={["When", "What happened"]} empty={entries.length || !activity ? undefined : "Nothing happened in this period."}>
          {entries.slice(0, 12).map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap">{ago(e.at)}</Td>
              <Td><Badge tone={e.type.includes("suspend") || e.type === "deleted" ? "red" : e.type === "signup" ? "green" : "blue"}>{e.type}</Badge> <span className="ml-2">{e.text}</span></Td>
            </tr>
          ))}
        </Table>
      </Card>

      <p className={heading}>Right now</p>
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-5" data-testid="overview-now-cards">
        <Link href="/super-admin/requests"><Stat label="Requests waiting" value={requests ? waiting : "…"} hint="For you to answer" /></Link>
        <Link href="/super-admin/earnings"><Stat label="Monthly recurring" value={earnings ? money(earnings.monthlyRecurring) : "…"} hint={earnings?.failed.length ? `${earnings.failed.length} automatic renewal${earnings.failed.length === 1 ? "" : "s"} failed` : "From paying businesses"} /></Link>
        <Link href="/super-admin/businesses?filter=norouter"><Stat label="Businesses" value={t.businesses} hint={`${t.active} active · ${t.suspended} suspended · ${tenants.filter((b) => b.stats.routers === 0).length} with no router yet`} /></Link>
        <Stat label="Routers" value={t.routers} hint={`${t.routersOnline} online`} />
        <Stat label="Customers online" value={t.liveSessions} hint={`${t.activeUsers} on the Active Users lists`} />
        <Stat label="Accounts" value={t.accounts} hint={`${t.agents} agent${t.agents === 1 ? "" : "s"} · ${t.installers} installer${t.installers === 1 ? "" : "s"}`} />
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
    </>
  );
}
