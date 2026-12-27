"use client";

import Link from "next/link";
import { useState } from "react";

import { PeriodPicker, newPeriod, periodBars, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Badge, Card, ContactLinks, Loading, Stat, Table, Td, day, money, useApi, when, type Owner, PageInfo } from "../ui";

export type Earnings = {
  price: { monthlyFee: number; currency: string };
  totals: { today: Record<string, number>; month: Record<string, number>; last30: Record<string, number>; all: Record<string, number> };
  monthlyRecurring: Record<string, number>;
  counts: { paying: number; trial: number; grace: number; locked: number; autoRenew: number };
  payments: { reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean; tenantId: string; business: string }[];
  dueSoon: { tenantId: string; business: string; mode: string; daysLeft: number; untilMs: number; autoRenew: boolean; owner: Owner }[];
  endings?: { tenantId: string; business: string; untilMs: number; autoRenew: boolean }[];
  failed: { tenantId: string; business: string; at: string | null; result: string | null; owner: Owner }[];
};

const channel = (c: string) => (c === "mobile_money" ? "Mobile Money" : c === "card" ? "Card" : c || "Paystack");

export default function EarningsPage() {
  const { data, error } = useApi<Earnings>("/api/super/earnings", 30000);
  // Income, chart and payments for the chosen period (this year to start).
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("year"));
  const [nowMs] = useState(() => Date.now());
  if (!data) return <Loading error={error} />;
  const c = data.counts;
  const oldest = data.payments.reduce<number | undefined>((min, p) => { const t = Date.parse(p.at); return Number.isFinite(t) && (min === undefined || t < min) ? t : min; }, undefined);
  const range = selBounds(period, nowMs, oldest ?? nowMs);
  const inPeriod = data.payments.filter((p) => { const t = Date.parse(p.at); return t >= range.start && t < range.end; });
  const periodIncome: Record<string, number> = {};
  for (const p of inPeriod) periodIncome[p.currency] = Math.round(((periodIncome[p.currency] ?? 0) + p.amount) * 100) / 100;
  const bars = periodBars(period, nowMs, oldest ?? nowMs).map((b) => ({
    label: b.label,
    total: Math.round(inPeriod.filter((p) => { const t = Date.parse(p.at); return t >= b.start && t < b.end; }).reduce((s, p) => s + p.amount, 0) * 100) / 100,
  }));
  const label = selLabel(period, nowMs);
  return (
    <>
      <PageInfo>What businesses pay you for HotspotPro through Paystack: shares of sales, flat fees, extras and site blocking. Prices are set under Receive payments.</PageInfo>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Today" value={money(data.totals.today)} />
        <Stat label="This month" value={money(data.totals.month)} hint={`Last 30 days: ${money(data.totals.last30)}`} />
        <Stat label="All time" value={money(data.totals.all)} hint={`${data.payments.length} payment${data.payments.length === 1 ? "" : "s"}`} />
        <Stat label="Monthly recurring" value={money(data.monthlyRecurring)} hint={`From ${c.paying} paying business${c.paying === 1 ? "" : "es"}`} />
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/super-admin/businesses?filter=paid"><Stat label="Paying businesses" value={c.paying} hint={`${c.autoRenew} renew automatically`} /></Link>
        <Link href="/super-admin/businesses?filter=trial"><Stat label="On free trial" value={c.trial} hint="Can become paying" /></Link>
        <Link href="/super-admin/businesses?filter=grace"><Stat label="In grace" value={c.grace} hint="Ended, 7 days to renew" /></Link>
        <Link href="/super-admin/businesses?filter=locked"><Stat label="Deactivated" value={c.locked} hint="Did not renew" /></Link>
      </div>

      <Card
        title={`Income · ${label}`}
        subtitle={`${money(periodIncome)} from ${inPeriod.length} subscription payment${inPeriod.length === 1 ? "" : "s"}`}
      >
        <div className="border-b border-line-soft px-5 py-3">
          <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="start" testId="earnings-period" />
        </div>
        <div className="h-60 px-3 pb-4 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars}>
              <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} width={44} />
              <Tooltip formatter={(v) => [money({ [data.price.currency]: Number(v) }), "Received"]} />
              <Bar dataKey="total" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title={`Renewals due (${data.dueSoon.length})`} subtitle="Trials and subscriptions ending within 7 days, and businesses in their grace days. A reminder now often saves the sale.">
        <Table head={["Business", "Status", "Ends", "Auto-renew", "Contact"]} empty={data.dueSoon.length ? undefined : "Nothing due in the next 7 days."}>
          {data.dueSoon.map((d) => (
            <tr key={d.tenantId} className="align-top">
              <Td><Link href={`/super-admin/businesses/${d.tenantId}`} className="font-semibold text-ink hover:underline">{d.business}</Link></Td>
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
                <Td><Link href={`/super-admin/businesses/${f.tenantId}`} className="font-semibold text-ink hover:underline">{f.business}</Link></Td>
                <Td className="whitespace-nowrap">{when(f.at)}</Td>
                <Td>{f.result ?? "—"}</Td>
                <Td><ContactLinks owner={f.owner} compact /></Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Card title={`Subscription payments · ${label}`} subtitle="Newest first">
        <Table head={["When", "Business", "Months", "Amount", "Paid with", "Reference"]} empty={inPeriod.length ? undefined : "No subscription payments in this period."}>
          {inPeriod.map((p) => (
            <tr key={p.reference}>
              <Td className="whitespace-nowrap">{when(p.at)}</Td>
              <Td><Link href={`/super-admin/businesses/${p.tenantId}`} className="font-semibold text-ink hover:underline">{p.business}</Link></Td>
              <Td>{p.months}</Td>
              <Td>{money({ [p.currency]: p.amount })}</Td>
              <Td>{channel(p.channel)}{p.auto ? <span className="text-xs text-faint"> · automatic</span> : null}</Td>
              <Td className="font-mono text-xs">{p.reference}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
