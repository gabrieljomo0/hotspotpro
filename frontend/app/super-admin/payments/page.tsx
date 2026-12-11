"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

import { PeriodPicker, newPeriod, parseWhen, selBounds, selLabel, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";

import { Badge, Card, Loading, Table, Td, inputClass, money, useApi, when } from "../ui";

type Payment = { id: string; tenantId: string; business: string; status: string; amount: number; currency: string; phone: string; network: string; packageName: string; gateway: string; createdAt: string; failureReason?: string };

export default function PaymentsPage() {
  const { data, error } = useApi<{ payments: Payment[] }>("/api/super/payments?limit=1000");
  const [status, setStatus] = useState("all");
  // Which period to show (this month to start).
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("month"));
  const [nowMs] = useState(() => Date.now());
  const rows = useMemo(() => {
    const r = selBounds(period, nowMs, 0);
    return (data?.payments ?? []).filter((p) => (status === "all" || p.status === status) && within(parseWhen(p.createdAt), r.start, r.end, period.id === "all"));
  }, [data, status, period, nowMs]);
  const total = useMemo(() => {
    const sums: Record<string, number> = {};
    for (const p of rows) if (p.status === "paid") sums[p.currency || "GHS"] = (sums[p.currency || "GHS"] ?? 0) + p.amount;
    return sums;
  }, [rows]);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Payments</h1>
      <p className="mb-6 text-sm text-muted">Every voucher purchase on the platform, newest first (the latest 1,000 are kept here). Paid in this view: <strong>{money(total)}</strong></p>
      <div className="mb-4 flex flex-col gap-3">
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="start" testId="super-payments-period" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputClass} w-fit`}>
          <option value="all">All statuses</option><option value="paid">Paid</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="expired">Expired</option>
        </select>
      </div>
      <Card title={`${selLabel(period, nowMs)} · ${rows.length} payment${rows.length === 1 ? "" : "s"}`}>
        <Table head={["When", "Business", "Customer", "Package", "Amount", "Gateway", "Status"]} empty={rows.length ? undefined : "No payments in this period."}>
          {rows.map((p) => (
            <tr key={p.id}>
              <Td className="whitespace-nowrap">{when(p.createdAt)}</Td>
              <Td><Link href={`/super-admin/businesses/${p.tenantId}`} className="font-semibold text-ink hover:text-ink">{p.business}</Link></Td>
              <Td>{p.phone}{p.network ? <span className="text-xs text-faint"> · {p.network}</span> : null}</Td>
              <Td>{p.packageName}</Td><Td>{money({ [p.currency || "GHS"]: p.amount })}</Td><Td>{p.gateway}</Td>
              <Td><Badge tone={p.status === "paid" ? "green" : p.status === "pending" ? "amber" : "red"}>{p.status}</Badge>{p.failureReason ? <p className="mt-1 text-xs text-faint">{p.failureReason}</p> : null}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
