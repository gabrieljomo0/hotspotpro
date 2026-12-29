"use client";

// Agent vouchers: what every agent has, sold and brought in. Pick an agent to see it per package, and only their
// batches and vouchers below.

import { Fragment } from "react";
import { dateTimeText } from "@/lib/dates";
import { useDashboard } from "../context/DashboardContext";
import { madeByAgent } from "../agents/agentOwns";
import { money } from "../shared/currency";
import { InfoTip } from "../shared/InfoTip";
import type { Voucher, VoucherBatch } from "../shared/types";
import { computeOverallSales, saleMs } from "./batchSales";
import { wasUsed } from "./usedUp";
import { useHolderName } from "./voucherSide";

const SHARED = "shared";

export function AgentSales({ vouchers, batches, agentId, onPick, onSold }: {
  /** All the agents' vouchers and batches. */
  vouchers: Voucher[];
  batches: VoucherBatch[];
  agentId: string;
  onPick: (agentId: string) => void;
  /** Show the sold ones of this agent. */
  onSold: (agentId: string) => void;
}) {
  const { packages } = useDashboard();
  const { nameOf, holders } = useHolderName();

  const groups = new Map<string, Voucher[]>();
  for (const v of vouchers) {
    const of = holders(v);
    // Given to several agents at once (older batches): nobody can tell which of them sold it.
    const key = of.length === 1 ? of[0] : SHARED;
    const list = groups.get(key);
    if (list) list.push(v);
    else groups.set(key, [v]);
  }
  const sum = (list: Voucher[]) => {
    const sales = computeOverallSales(list, batches, packages);
    const used = list.filter(wasUsed);
    return { all: list.length, sold: sales.sold, left: list.filter((v) => v.status === "Available").length, revenue: sales.revenue, last: used.length ? Math.max(...used.map(saleMs)) : null };
  };
  const rows = [...groups]
    .map(([id, list]) => ({ id, list, made: list.filter((v) => madeByAgent(v, id)).length, ...sum(list) }))
    .sort((a, b) => b.revenue - a.revenue || b.all - a.all);

  if (!rows.length) {
    return <p className="mb-4 rounded-2xl border border-line bg-surface px-5 py-8 text-center text-sm text-muted" data-testid="agent-sales-none">No agent has vouchers yet. The ones agents make, and the ones you give them, show here.</p>;
  }
  const cell = "px-3 py-2.5 tabular-nums text-ink-2";
  return (
    <article className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="agent-sales">
      <h2 className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-bold text-ink">
        Sales by agent
        <InfoTip label="About sales by agent">
          Vouchers an agent made, and vouchers you gave them. All of their sales count for that agent, whoever handed the voucher over.
          Deleted vouchers are not in this list; their sales stay under Revenue.
        </InfoTip>
        {agentId && <button type="button" data-testid="agent-sales-all" onClick={() => onPick("")} className="ml-auto text-sm font-semibold text-muted hover:text-ink hover:underline">Show all agents</button>}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-soft/50 text-xs text-muted">
            <tr>{["Agent", "Made", "Given", "Sold", "Left", "Sales", "Last sale"].map((h) => <th key={h} className="px-3 py-2.5 font-semibold first:pl-4">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.filter((r) => !agentId || r.id === agentId).map((r) => (
              <Fragment key={r.id}>
                <tr data-testid={`agent-sales-${r.id}`}>
                  <td className="py-2.5 pl-4 pr-3 font-semibold text-ink">
                    {r.id === SHARED ? "Shared by several agents" : agentId ? nameOf(r.id) : <button type="button" onClick={() => onPick(r.id)} className="text-left underline-offset-2 hover:underline">{nameOf(r.id)}</button>}
                  </td>
                  <td className={cell}>{r.made}</td>
                  <td className={cell}>{r.all - r.made}</td>
                  <td className={cell}>{r.sold && r.id !== SHARED ? <button type="button" title="Show the sold ones" onClick={() => onSold(r.id)} className="font-semibold text-ink underline underline-offset-2">{r.sold}</button> : r.sold}</td>
                  <td className={cell}>{r.left}</td>
                  <td className={`${cell} font-bold text-ink`}>{money(r.revenue)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{r.last ? dateTimeText(r.last) : "No sales yet"}</td>
                </tr>
                {agentId && [...new Set(r.list.map((v) => v.packageName))].map((name) => {
                  const list = r.list.filter((v) => v.packageName === name);
                  const p = sum(list);
                  const made = list.filter((v) => madeByAgent(v, r.id)).length;
                  return (
                    <tr key={name} className="bg-soft-2" data-testid="agent-sales-package">
                      <td className="py-2 pl-8 pr-3 text-ink-2">{name}</td>
                      <td className={cell}>{made}</td><td className={cell}>{p.all - made}</td><td className={cell}>{p.sold}</td><td className={cell}>{p.left}</td><td className={cell}>{money(p.revenue)}</td>
                      <td className="whitespace-nowrap px-3 text-xs text-muted">{p.last ? dateTimeText(p.last) : "No sales yet"}</td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
