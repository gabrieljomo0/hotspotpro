"use client";

// A batch's details on one sheet: what it is, how much of it is sold, the money, and the time and data used.
// Several batches give one sheet each.

import { useEffect, useState } from "react";
import { dataText } from "@/lib/dataSize";
import { dateTimeText } from "@/lib/dates";
import { useDashboard } from "../context/DashboardContext";
import { packageGives } from "../packages/duration";
import { localizeAmountString, money } from "../shared/currency";
import type { Voucher, VoucherBatch } from "../shared/types";
import { hoursText, type BatchBalanceRow } from "./BatchBalance";
import { batchGroupOf } from "./BatchOverview";
import { computeBatchSales } from "./batchSales";
import { OneSheets, SheetFigures, SheetPart, SheetShare, SheetTable, SheetTop } from "./OneSheet";
import { FactTable } from "./printSheets";
import { useHolderName } from "./voucherSide";

const USED = "#16a34a", LOST = "#ef4444", UNKNOWN = "#eab308";

export function BatchDetailsPrint({ batches, vouchers, onClose }: { batches: VoucherBatch[]; vouchers: Voucher[]; onClose: () => void }) {
  const { packages, routers, agents, branding } = useDashboard();
  const { holderOf } = useHolderName();
  const [balances, setBalances] = useState<BatchBalanceRow[] | null>(null);
  const [now] = useState(() => Date.now());
  const ids = batches.map((b) => b.id).join("\n");
  useEffect(() => {
    let alive = true;
    void Promise.all(ids.split("\n").map((id) => fetch(`/api/reports/batch-balance?batch=${encodeURIComponent(id)}`, { cache: "no-store", credentials: "same-origin" })
      .then(async (r) => (r.ok ? ((await r.json()) as { batches: BatchBalanceRow[] }).batches : []))
      .catch(() => [] as BatchBalanceRow[])))
      .then((all) => { if (alive) setBalances(all.flat()); });
    return () => { alive = false; };
  }, [ids]);

  const sheets = balances === null ? undefined : batches.map((batch) => {
    const mine = vouchers.filter((v) => v.batchId === batch.id);
    const s = computeBatchSales(batch, mine, now);
    const pkg = packages.find((p) => p.name === batch.packageName);
    const count = (g: string) => mine.filter((v) => batchGroupOf(v) === g).length;
    const blocked = mine.filter((v) => v.status === "Available" && v.hold).length;
    const row = balances.find((r) => r.id === batch.id);
    const maker = agents.find((a) => a.id === batch.agentId)?.name;
    const data = mine.reduce((n, v) => n + (v.bytesUsed ?? 0), 0);
    const facts: [string, string][] = [
      ["Package", batch.packageName],
      ["Time on each voucher", pkg ? packageGives(pkg).time : ""],
      ["Data on each voucher", pkg ? packageGives(pkg).data : ""],
      ["Speed", pkg && pkg.downloadMbps > 0 ? `${pkg.downloadMbps} Mbps` : ""],
      ["Phones on one voucher", pkg && pkg.devices > 0 ? String(pkg.devices) : ""],
      ["Price of one", batch.isGiveaway ? "Free" : localizeAmountString(batch.price)],
      ["All of it sold brings", batch.isGiveaway ? "" : money(s.unitPrice * mine.length)],
      ["Routers", batch.routerIps.map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0]).filter(Boolean).join(", ")],
      ["Agent", holderOf(mine[0])],
      ["Made", `${batch.createdAtMs ? dateTimeText(batch.createdAtMs) : batch.createdAt}${maker ? ` by ${maker}` : ""}`],
      ["Given to the agent", batch.givenAtMs ? dateTimeText(batch.givenAtMs) : ""],
      ["Last sale", s.lastSaleMs ? dateTimeText(s.lastSaleMs) : "None yet"],
      ["Note", batch.note],
    ];
    const share = (name: string, a: BatchBalanceRow["time"], text: (n: number) => string) => (
      <SheetShare name={name} given={a.given} text={text} parts={[{ label: "Used", value: a.used, color: USED }, { label: "Lost", value: a.lost, color: LOST }, ...(a.unknown > 0 ? [{ label: "Not recorded", value: a.unknown, color: UNKNOWN }] : []), { label: "Left", value: a.left, color: "#ddd" }]} />
    );
    return {
      key: batch.id,
      body: (
        <>
          <SheetTop over={branding.businessName} title={/^batch/i.test(batch.reference) ? batch.reference : `Batch ${batch.reference}`} right={<>Batch details<br />Printed {dateTimeText(now)}</>} />
          <SheetFigures items={[
            { label: "Vouchers", value: mine.length.toLocaleString("en-GB") },
            { label: "Available", value: count("available"), note: blocked ? `${blocked} blocked` : undefined },
            { label: "Used", value: count("used") },
            { label: "Finished", value: count("finished") },
            { label: "Revenue", value: money(s.revenue), note: `${s.paidSold} sold` },
            { label: "Still to sell", value: money(s.unsoldValue) },
            { label: "Data used", value: dataText(data) },
            { label: "Used so far", value: `${mine.length ? Math.round((s.sold / mine.length) * 100) : 0}%`, note: `${s.sold} of ${mine.length}` },
          ]} />
          <SheetPart title="About this batch"><FactTable size={11} rows={facts.filter(([, v]) => v)} /></SheetPart>
          {row && row.skipped < row.vouchers && (row.time.vouchers > 0 || row.data.vouchers > 0) && (
            <SheetPart title="Used, lost and left" note="all vouchers together; lost is time that ran while customers were offline, or what was not used before the voucher ended">
              <div style={{ display: "flex", gap: "8mm" }}>
                {row.time.vouchers > 0 && share("Time", row.time, hoursText)}
                {row.data.vouchers > 0 && share("Data", row.data, dataText)}
              </div>
            </SheetPart>
          )}
          {s.byType.length > 0 && <SheetPart title="How they were sold"><SheetTable heads={["How", "Vouchers", "Money"]} right={[1, 2]} rows={s.byType.map((t) => [t.type, t.count, money(t.revenue)])} /></SheetPart>}
          {s.sold > 0 && <SheetPart title="Last 7 days"><SheetTable heads={s.last7Days.map((d) => d.label)} rows={[s.last7Days.map((d) => `${money(d.revenue)} (${d.count})`)]} /></SheetPart>}
        </>
      ),
    };
  });
  const one = batches.length === 1 ? batches[0].reference : `${batches.length} batches`;
  return <OneSheets title={`Details of ${one}`} name={`Batch details ${one}`} sheets={sheets} onClose={onClose} />;
}
