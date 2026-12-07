"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Badge, Card, ContactLinks, Loading, Stat, Table, Td, day, money, useApi, when, type Owner } from "../ui";

export type Earnings = {
  price: { monthlyFee: number; currency: string };
  totals: { today: Record<string, number>; month: Record<string, number>; last30: Record<string, number>; all: Record<string, number> };
  monthlyRecurring: Record<string, number>;
  counts: { paying: number; trial: number; grace: number; locked: number; autoRenew: number };
  payments: { reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean; tenantId: string; business: string }[];
  dueSoon: { tenantId: string; business: string; mode: string; daysLeft: number; untilMs: number; autoRenew: boolean; owner: Owner }[];
  failed: { tenantId: string; business: string; at: string | null; result: string | null; owner: Owner }[];
};

const channel = (c: string) => (c === "mobile_money" ? "Mobile Money" : c === "card" ? "Card" : c || "Paystack");

/** Subscription income per month for the last 12 months. */
function byMonth(payments: Earnings["payments"]) {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const total = payments.filter((p) => Date.parse(p.at) >= d.getTime() && Date.parse(p.at) < next).reduce((s, p) => s + p.amount, 0);
    return { label: d.toLocaleDateString("en-GB", { month: "short" }), total: Math.round(total * 100) / 100 };
  });
}

export default function EarningsPage() {
  const { data, error } = useApi<Earnings>("/api/super/earnings", 30000);
  if (!data) return <Loading error={error} />;
  const c = data.counts;
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">My earnings</h1>
      <p className="mb-6 text-sm text-[#737373]">
        What businesses pay you for HotspotPro (subscriptions through Paystack). Price: {money({ [data.price.currency]: data.price.monthlyFee })} a month.
      </p>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Today" value={money(data.totals.today)} />
        <Stat label="This month" value={money(data.totals.month)} hint={`Last 30 days: ${money(data.totals.last30)}`} />
        <Stat label="All time" value={money(data.totals.all)} hint={`${data.payments.length} payment${data.payments.length === 1 ? "" : "s"}`} />
        <Stat label="Monthly recurring" value={money(data.monthlyRecurring)} hint={`${c.paying} paying × the monthly price`} />
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/super-admin/businesses?filter=paid"><Stat label="Paying businesses" value={c.paying} hint={`${c.autoRenew} renew automatically`} /></Link>
        <Link href="/super-admin/businesses?filter=trial"><Stat label="On free trial" value={c.trial} hint="Can become paying" /></Link>
        <Link href="/super-admin/businesses?filter=grace"><Stat label="In grace" value={c.grace} hint="Ended, 7 days to renew" /></Link>
        <Link href="/super-admin/businesses?filter=locked"><Stat label="Deactivated" value={c.locked} hint="Did not renew" /></Link>
      </div>

      <Card title="Income by month" subtitle="Subscription payments received, last 12 months">
        <div className="h-60 px-3 pb-4 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={byMonth(data.payments)}>
              <CartesianGrid vertical={false} stroke="#e6e6e6" strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} width={44} />
              <Tooltip formatter={(v) => [money({ [data.price.currency]: Number(v) }), "Received"]} />
              <Bar dataKey="total" fill="#1a1a1a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title={`Renewals due (${data.dueSoon.length})`} subtitle="Trials and subscriptions ending within 7 days, and businesses in their grace days. A reminder now often saves the sale.">
        <Table head={["Business", "Status", "Ends", "Auto-renew", "Contact"]} empty={data.dueSoon.length ? undefined : "Nothing due in the next 7 days."}>
          {data.dueSoon.map((d) => (
            <tr key={d.tenantId} className="align-top">
              <Td><Link href={`/super-admin/businesses/${d.tenantId}`} className="font-semibold text-[#1a1a1a] hover:underline">{d.business}</Link></Td>
              <Td>
                {d.mode === "grace"
                  ? <Badge tone="red">Grace: {-d.daysLeft} day{d.daysLeft === -1 ? "" : "s"} left</Badge>
                  : <Badge tone="amber">{d.mode === "trial" ? "Trial" : "Paid"}: {d.daysLeft} day{d.daysLeft === 1 ? "" : "s"} left</Badge>}
              </Td>
              <Td className="whitespace-nowrap">{day(d.untilMs)}</Td>
              <Td>{d.autoRenew ? <Badge tone="green">On</Badge> : <Badge tone="grey">Off</Badge>}</Td>
              <Td><ContactLinks owner={d.owner} compact /></Td>
            </tr>
          ))}
        </Table>
      </Card>

      {data.failed.length > 0 && (
        <Card title={`Automatic renewals that failed (${data.failed.length})`} subtitle="The saved card or wallet was charged and it did not go through.">
          <Table head={["Business", "When", "Why", "Contact"]}>
            {data.failed.map((f) => (
              <tr key={f.tenantId} className="align-top">
                <Td><Link href={`/super-admin/businesses/${f.tenantId}`} className="font-semibold text-[#1a1a1a] hover:underline">{f.business}</Link></Td>
                <Td className="whitespace-nowrap">{when(f.at)}</Td>
                <Td>{f.result ?? "—"}</Td>
                <Td><ContactLinks owner={f.owner} compact /></Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Card title="Subscription payments" subtitle="Newest first">
        <Table head={["When", "Business", "Months", "Amount", "Paid with", "Reference"]} empty={data.payments.length ? undefined : "No subscription payments yet."}>
          {data.payments.map((p) => (
            <tr key={p.reference}>
              <Td className="whitespace-nowrap">{when(p.at)}</Td>
              <Td><Link href={`/super-admin/businesses/${p.tenantId}`} className="font-semibold text-[#1a1a1a] hover:underline">{p.business}</Link></Td>
              <Td>{p.months}</Td>
              <Td>{money({ [p.currency]: p.amount })}</Td>
              <Td>{channel(p.channel)}{p.auto ? <span className="text-xs text-[#a3a3a3]"> · automatic</span> : null}</Td>
              <Td className="font-mono text-xs">{p.reference}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
