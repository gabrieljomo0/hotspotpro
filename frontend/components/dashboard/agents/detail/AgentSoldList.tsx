"use client";

// Admin → Agent → Sales: every voucher this agent sold, whatever way they got it (made, bought
// from their wallet, or sent by the admin). Filter by source, package or search; export CSV.

import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";

import { sym } from "@/components/dashboard/shared/currency";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import type { AgentSale, VoucherSource } from "@/components/agent-portal/salesData";
import { SOURCE_INFO } from "@/components/agent-portal/SalesAccount";

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AgentSoldList({ agentId, sales, rate }: { agentId: string; sales: AgentSale[]; rate: number }) {
  const [source, setSource] = useState<"All" | VoucherSource>("All");
  const [pkg, setPkg] = useState("All");
  const [query, setQuery] = useState("");

  const all = useMemo(
    () => sales.map((s) => ({ ...s, when: saleTimeMs(s.voucher) })).sort((a, b) => b.when - a.when),
    [sales],
  );
  const packages = Array.from(new Set(all.map((s) => s.voucher.packageName)));
  const q = query.trim().toLowerCase();
  const shown = all.filter(
    (s) =>
      (source === "All" || s.source === source) &&
      (pkg === "All" || s.voucher.packageName === pkg) &&
      (!q || s.voucher.code.toLowerCase().includes(q) || (s.voucher.redeemerPhone ?? "").includes(q)),
  );
  const total = shown.reduce((sum, s) => sum + s.amount, 0);

  function exportCsv() {
    const rows = [
      ["Voucher Code", "Package", "Source", "Sale Type", `Amount (${sym()})`, `Commission (${sym()})`, "Sold To", "Date"],
      ...shown.map((s) => [
        s.voucher.code,
        s.voucher.packageName,
        SOURCE_INFO[s.source].label,
        s.voucher.saleType,
        money(s.amount),
        money((s.amount * rate) / 100),
        s.voucher.redeemerPhone ?? "",
        when(s.when),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-${agentId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectClass = "h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus";

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="agent-sold-list">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-4">
        <div>
          <h3 className="text-base font-bold text-ink">Vouchers sold ({all.length})</h3>
          <p className="text-xs text-muted">Every sale, with where the voucher came from: made, bought or sent by you.</p>
        </div>
        <button type="button" onClick={exportCsv} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
          <Download size={14} /> Export CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-5 py-3">
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Code or phone" className={`${selectClass} pl-8`} />
        </label>
        <select data-testid="sold-source" value={source} onChange={(e) => setSource(e.target.value as "All" | VoucherSource)} className={selectClass}>
          <option value="All">All sources</option>
          {(Object.keys(SOURCE_INFO) as VoucherSource[]).map((k) => (
            <option key={k} value={k}>{SOURCE_INFO[k].label}</option>
          ))}
        </select>
        <select value={pkg} onChange={(e) => setPkg(e.target.value)} className={selectClass}>
          <option value="All">All packages</option>
          {packages.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <span className="ml-auto text-xs text-faint" data-testid="sold-count">
          {shown.length} of {all.length} sales · {sym()} {money(total)}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-xs text-muted">
            <tr>
              {["Code", "Package", "Source", "Sale Type", "Amount", `Commission (${rate}%)`, "Sold To", "Date"].map((h) => (
                <th key={h} className="whitespace-nowrap px-5 py-3 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody data-testid="sold-rows">
            {shown.length === 0 && (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-faint">No sales to show.</td>
              </tr>
            )}
            {shown.map((s) => (
              <tr key={s.voucher.code} className="border-t border-line-soft">
                <td className="px-5 py-3 font-mono text-ink">{s.voucher.code}</td>
                <td className="px-5 py-3 text-ink-2">{s.voucher.packageName}</td>
                <td className="px-5 py-3">
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${SOURCE_INFO[s.source].chip}`}>{SOURCE_INFO[s.source].short}</span>
                </td>
                <td className="px-5 py-3 text-ink-2">{s.voucher.saleType}</td>
                <td className="px-5 py-3 font-semibold text-ink">{sym()} {money(s.amount)}</td>
                <td className="px-5 py-3 text-ink-2">{sym()} {money((s.amount * rate) / 100)}</td>
                <td className="px-5 py-3 text-muted">{s.voucher.redeemerPhone ?? "—"}</td>
                <td className="whitespace-nowrap px-5 py-3 text-muted">{when(s.when)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
