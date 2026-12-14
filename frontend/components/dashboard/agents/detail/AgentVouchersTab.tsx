"use client";

// Agent page -> Vouchers: every voucher this agent has had (created by them or pushed to them),
// how many their customers used, what is still unused, and the same for each package.

import { originPlaces, originText, type Origin } from "@/components/dashboard/agents/voucherOrigin";
import { useState } from "react";
import { inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { Search } from "lucide-react";

import type { Voucher } from "../../shared/types";
import { sym } from "../../shared/currency";

// Unused: not sold yet. In use: a customer has started it and its time hasn't run out.
// Used: sold and finished (or sold and not started yet). Expired: ran out before it was sold.
type State = "Unused" | "In use" | "Used" | "Expired";
type Status = "all" | State;
const STATES: State[] = ["Unused", "In use", "Used", "Expired"];
const BADGE: Record<State, string> = {
  Unused: "bg-amber-100 text-amber-800",
  "In use": "bg-blue-100 text-blue-700",
  Used: "bg-emerald-100 text-emerald-700",
  Expired: "bg-soft text-muted",
};
const DOT: Record<State, string> = { Unused: "#f59e0b", "In use": "#3b82f6", Used: "#10b981", Expired: "#a3a3a3" };
function stateOf(v: Voucher, now: number): State {
  if (v.status === "Available") return "Unused";
  if (v.status === "Expired") return "Expired";
  return v.activatedAtMs && (!v.expiresAtMs || v.expiresAtMs > now) ? "In use" : "Used";
}

function Card({ label, value, note, testId, badge }: { label: string; value: string; note?: string; testId?: string; badge?: State }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4" style={badge ? { borderLeft: `4px solid ${DOT[badge]}` } : undefined} data-testid={testId}>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {badge && <span className="h-2 w-2 rounded-full" style={{ background: DOT[badge] }} />}
        {label}
      </p>
      <p className="text-2xl font-black text-ink">{value}</p>
      {note && <p className="text-xs text-muted">{note}</p>}
    </div>
  );
}

export function AgentVouchersTab({
  generated,
  given,
  sharedCount,
  priceByPackage,
  agentName,
  originOf,
  period,
  summaryOnly = false,
}: {
  generated: Voucher[];
  given: Voucher[];
  sharedCount: number;
  priceByPackage: Record<string, number>;
  agentName: string;
  originOf?: (v: Voucher) => Origin | undefined;
  /** Only vouchers they got in this period (Overview's date picker). */
  period?: RevenuePeriod;
  /** Just the counts: Overview already has the voucher table and the package breakdown. */
  summaryOnly?: boolean;
}) {
  const [status, setStatus] = useState<Status>("Unused");
  const [now] = useState(() => Date.now());
  const [pkg, setPkg] = useState("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(50);

  const givenCodes = new Set(given.map((v) => v.code));
  // A voucher always shows under a package name, even an old one saved without it.
  const all = [...generated, ...given]
    .filter((v) => !period || inPeriod(v.generatedAtMs, period))
    .map((v) => (v.packageName ? v : { ...v, packageName: "No package" }));
  const madeCount = period ? generated.filter((v) => inPeriod(v.generatedAtMs, period)).length : generated.length;
  const givenCount = all.length - madeCount;
  const count = (s: State, list = all) => list.filter((v) => stateOf(v, now) === s).length;
  const price = (v: Voucher) => priceByPackage[v.packageName] ?? 0;
  const unused = all.filter((v) => v.status === "Available");
  const sold = all.filter((v) => v.status === "Used");
  const unusedValue = unused.reduce((sum, v) => sum + price(v), 0);
  const usedValue = sold.reduce((sum, v) => sum + price(v), 0);

  const packages = [...new Set(all.map((v) => v.packageName))].sort();
  const rows = packages.map((name) => {
    const list = all.filter((v) => v.packageName === name);
    return { name, price: priceByPackage[name] ?? 0, total: list.length, inUse: count("In use", list), used: count("Used", list), unused: count("Unused", list), expired: count("Expired", list) };
  });

  const q = query.trim().toLowerCase();
  const list = all
    .filter((v) => (status === "all" || stateOf(v, now) === status) && (pkg === "all" || v.packageName === pkg) && (!q || v.code.toLowerCase().includes(q) || (v.redeemerPhone ?? "").includes(q)))
    .sort((a, b) => (b.usedAtMs ?? b.generatedAtMs) - (a.usedAtMs ?? a.generatedAtMs));

  return (
    <div className="space-y-6" data-testid="agent-vouchers">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card testId="v-total" label={period ? `Vouchers they got · ${periodLabel(period)}` : "Vouchers they've had"} value={all.length.toLocaleString()} note={`${madeCount} created by ${agentName} · ${givenCount} pushed to them`} />
        <Card testId="v-unused" label="Unused" badge="Unused" value={unused.length.toLocaleString()} note={`${sym()} ${unusedValue.toLocaleString()} worth still to sell`} />
        <Card testId="v-inuse" label="In use now" badge="In use" value={count("In use").toLocaleString()} note="Customers online on them" />
        <Card testId="v-used" label="Used" badge="Used" value={count("Used").toLocaleString()} note={`${sold.length} sold · ${sym()} ${usedValue.toLocaleString()} worth`} />
        <Card testId="v-expired" label="Expired" badge="Expired" value={count("Expired").toLocaleString()} note="Ran out before being sold" />
      </div>
      {sharedCount > 0 && <p className="text-xs text-muted">Not counted: {sharedCount} vouchers in batches pushed to several agents together.</p>}
      {!summaryOnly && (<>

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <p className="border-b border-line-soft px-5 py-3 text-sm font-bold text-ink">By package</p>
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-faint">No vouchers yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm" data-testid="v-by-package">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line-soft">
                  <th className="px-5 py-2.5 font-semibold">Package</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Price</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Had</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unused</th>
                  <th className="px-3 py-2.5 text-right font-semibold">In use</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Used</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Expired</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Unused worth</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-soft" onClick={() => { setPkg(r.name); setStatus("Unused"); }} title="Show this package's unused vouchers">
                    <td className="px-5 py-2.5 font-semibold text-ink">{r.name}</td>
                    <td className="px-3 py-2.5 text-right text-ink-2">{sym()} {r.price.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right text-ink-2">{r.total}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-ink">{r.unused}</td>
                    <td className="px-3 py-2.5 text-right text-ink-2">{r.inUse}</td>
                    <td className="px-3 py-2.5 text-right text-ink-2">{r.used}</td>
                    <td className="px-3 py-2.5 text-right text-ink-2">{r.expired}</td>
                    <td className="px-5 py-2.5 text-right text-ink-2">{sym()} {(r.unused * r.price).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-5 py-3">
          <p className="mr-auto text-sm font-bold text-ink">The vouchers</p>
          <div className="inline-flex rounded-lg bg-soft p-1" role="radiogroup" aria-label="Status">
            {([...STATES, "all"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={status === s} data-testid={`v-status-${s.replace(" ", "")}`} onClick={() => setStatus(s)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${status === s ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                {s === "all" ? "All" : s}
              </button>
            ))}
          </div>
          <select value={pkg} onChange={(e) => setPkg(e.target.value)} aria-label="Package" className="h-9 rounded-lg border border-line bg-surface px-2 text-sm">
            <option value="all">All packages</option>
            {packages.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Code or phone" aria-label="Search vouchers" className="h-9 w-40 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
          </div>
        </div>
        {list.length === 0 ? (
          <p className="px-5 py-6 text-sm text-faint">No vouchers match.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm" data-testid="v-list">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line-soft">
                  <th className="px-5 py-2.5 font-semibold">Code</th>
                  <th className="px-3 py-2.5 font-semibold">Package</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Came from</th>
                  <th className="px-3 py-2.5 font-semibold">Made</th>
                  <th className="px-5 py-2.5 font-semibold">Used</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, shown).map((v) => (
                  <tr key={v.code} className="border-b border-line-soft last:border-0">
                    <td className="px-5 py-2 font-mono font-semibold text-ink">{v.code}</td>
                    <td className="px-3 py-2 text-ink-2">{v.packageName}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[stateOf(v, now)]}`}>{stateOf(v, now)}</span>
                    </td>
                    <td className="px-3 py-2 text-ink-2">
                      {givenCodes.has(v.code) ? originText("sent", agentName, originOf?.(v)) : originText("made", agentName)}
                      {givenCodes.has(v.code) && originPlaces(originOf?.(v)) && <span className="block text-[11px] text-faint">{originPlaces(originOf?.(v))}</span>}
                    </td>
                    <td className="px-3 py-2 text-ink-2">{new Date(v.generatedAtMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td className="px-5 py-2 text-ink-2">
                      {v.status === "Used" ? `${new Date(v.usedAtMs ?? v.activatedAtMs ?? v.generatedAtMs).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${v.redeemerPhone ? ` · ${v.redeemerPhone}` : ""}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + 100)} className="w-full border-t border-line-soft py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft">
            Show more ({list.length - shown} left)
          </button>
        )}
      </section>
      </>)}
    </div>
  );
}
