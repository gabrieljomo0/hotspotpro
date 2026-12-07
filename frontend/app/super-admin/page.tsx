"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { LifeBuoy } from "lucide-react";

import { Badge, Card, ContactLinks, Loading, Stat, SubscriptionBadge, Table, Td, ago, bytes, money, useApi } from "./ui";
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
};

export default function SuperAdminOverview() {
  const { data, error } = useApi<Overview>("/api/super/overview");
  const tenants = useApi<{ tenants: TenantRow[] }>("/api/super/tenants").data?.tenants ?? [];
  const earnings = useApi<Earnings>("/api/super/earnings", 60000).data;
  const requests = useApi<Requests>("/api/super/requests", 60000).data;
  if (!data) return <Loading error={error} />;
  const t = data.totals;
  const waiting = requests ? requests.gateways.filter((g) => !g.handled).length + requests.withdrawals.filter((w) => w.status === "pending").length : 0;
  const live = tenants.filter((b) => b.status === "active");
  const subCount = (mode: string) => live.filter((b) => b.subscription.mode === mode).length;
  const needHelp = tenants
    .filter((b) => b.help.length > 0)
    .sort((a, b) => Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)));
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Platform overview</h1>
      <p className="mb-6 text-sm text-[#737373]">Everything happening across every business on this site. Updates every few seconds.</p>

      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#a3a3a3]">Your business</p>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="my-earnings">
        <Link href="/super-admin/earnings"><Stat label="My earnings this month" value={earnings ? money(earnings.totals.month) : "…"} hint={earnings ? `All time: ${money(earnings.totals.all)}` : undefined} /></Link>
        <Link href="/super-admin/earnings"><Stat label="Monthly recurring" value={earnings ? money(earnings.monthlyRecurring) : "…"} hint={earnings ? `${earnings.counts.paying} paying businesses` : undefined} /></Link>
        <Link href="/super-admin/earnings"><Stat label="Renewals due (7 days)" value={earnings ? earnings.dueSoon.length : "…"} hint={earnings && earnings.failed.length ? `${earnings.failed.length} automatic renewal${earnings.failed.length === 1 ? "" : "s"} failed` : "Trials and subscriptions ending"} /></Link>
        <Link href="/super-admin/requests"><Stat label="Requests waiting" value={requests ? waiting : "…"} hint="Withdrawals and gateway requests" /></Link>
      </div>

      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#a3a3a3]">Across all businesses</p>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Businesses" value={t.businesses} hint={`${t.active} active · ${t.suspended} suspended`} />
        <Stat label="Routers" value={t.routers} hint={`${t.routersOnline} online`} />
        <Stat label="Customers online now" value={t.liveSessions} hint={`${t.activeUsers} on the Active Users lists`} />
        <Stat label="Accounts" value={t.accounts} hint={`${t.agents} agents · ${t.installers} installers`} />
        <Stat label="Customer sales today" value={money(t.revenueToday)} hint="Paid by WiFi customers to businesses" />
        <Stat label="Customer sales, last 30 days" value={money(t.revenue30d)} />
        <Stat label="Customer sales, all time" value={money(t.revenue)} hint={`${t.paymentsPaid} paid · ${t.paymentsPending} pending`} />
        <Stat label="Data used (all routers)" value={bytes(t.dataBytes)} hint={`${t.vouchers} vouchers issued`} />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/super-admin/businesses?filter=trial"><Stat label="On free trial" value={subCount("trial")} hint="90 days from sign-up" /></Link>
        <Link href="/super-admin/businesses?filter=paid"><Stat label="Paying" value={subCount("paid")} hint={`${live.filter((b) => b.billing.autoRenew).length} renew automatically`} /></Link>
        <Link href="/super-admin/businesses?filter=grace"><Stat label="In grace (must renew)" value={subCount("grace")} hint="7 days after the end" /></Link>
        <Link href="/super-admin/businesses?filter=locked"><Stat label="Deactivated" value={subCount("locked")} hint="Captive portal switched off" /></Link>
      </div>

      <Card
        title={`Needs help (${needHelp.length})`}
        subtitle="Businesses that are stuck or about to lose service. Contact them straight from here."
        action={<Link href="/super-admin/businesses?filter=help" className="text-sm font-semibold text-[#1a1a1a]">See all</Link>}
      >
        <div data-testid="needs-help">
          <Table head={["Business", "Why", "Subscription", "Contact"]} empty={needHelp.length ? undefined : "Everyone is fine right now."}>
            {needHelp.slice(0, 8).map((b) => (
              <tr key={b.id} className="align-top">
                <Td>
                  <Link href={`/super-admin/businesses/${b.id}`} className="font-semibold text-[#1a1a1a] hover:underline">{b.name}</Link>
                  <p className="text-xs text-[#a3a3a3]">{b.owner?.name || b.owner?.email || ""}</p>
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
                <CartesianGrid vertical={false} stroke="#e6e6e6" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                <Tooltip formatter={(v) => [String(v), "Sign-ups"]} />
                <Bar dataKey="count" fill="#1a1a1a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Top businesses (30-day revenue)" action={<Link href="/super-admin/businesses" className="text-sm font-semibold text-[#1a1a1a]">All businesses</Link>}>
          <Table head={["Business", "Routers", "Revenue"]} empty={data.topBusinesses.length ? undefined : "No businesses yet."}>
            {data.topBusinesses.map((b) => (
              <tr key={b.id}>
                <Td><Link href={`/super-admin/businesses/${b.id}`} className="font-semibold text-[#1a1a1a] hover:text-[#1a1a1a]">{b.name}</Link></Td>
                <Td>{b.routers}</Td>
                <Td>{money(b.revenue30d)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card title="Latest activity" action={<Link href="/super-admin/activity" className="text-sm font-semibold text-[#1a1a1a]">Full log</Link>}>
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
