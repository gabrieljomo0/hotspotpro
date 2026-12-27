"use client";

// Clear or delete business accounts: tick them, then choose how much goes. Lists make the usual ones easy to
// find: no router added yet, not used for a month, or still holding the old example agents.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Eraser, RotateCcw, Search, Trash2 } from "lucide-react";

import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";
import { dayText } from "@/lib/dates";
import type { TenantRow } from "../businesses/page";
import { Badge, Card, Loading, PageInfo, Table, Td, ago, api, dangerButton, inputClass, money, quietButton, useApi } from "../ui";

type Row = TenantRow & { examples: number; own: boolean; stats: TenantRow["stats"] & { packages: number; revenue: Record<string, number> } };
type What = "history" | "all" | "delete" | "examples";
type Filter = "all" | "norouter" | "quiet" | "examples";

const MONTH_MS = 30 * 86400000;
/** The last time anyone signed in, changed something, paid or went online here (at first: the day it was created). */
const lastUsed = (t: Row) => [t.createdAt, t.owner?.lastLoginAt ?? "", t.stats.lastActivityAt ?? ""].sort().at(-1)!;
const matches = (t: Row, f: Filter, now: number) =>
  f === "all" ||
  (f === "norouter" && t.stats.routers === 0) ||
  (f === "quiet" && now - Date.parse(lastUsed(t)) > MONTH_MS) ||
  (f === "examples" && t.examples > 0);

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "norouter", label: "No router yet" },
  { id: "quiet", label: "Not used for a month" },
  { id: "examples", label: "Has examples" },
];

const ACTIONS: Record<What, { label: string; icon: typeof Eraser; goes: string; stays: string; done: string }> = {
  history: {
    label: "Clear history", icon: Eraser, done: "Cleared",
    goes: "All vouchers (unsold ones stop working), sales, payments, messages and logs.",
    stays: "The sign-in, routers, packages, agents and settings.",
  },
  all: {
    label: "Clear everything", icon: RotateCcw, done: "Cleared",
    goes: "Routers, packages, vouchers, sales, payments, agents, messages and settings. Routers must be added again.",
    stays: "The sign-in, business name and subscription. The account is as empty as on the day it was created.",
  },
  delete: {
    label: "Delete account", icon: Trash2, done: "Deleted",
    goes: "The business, its sign-in and everything in it.",
    stays: "Nothing. The owner has to sign up again to come back.",
  },
  examples: {
    label: "Remove examples", icon: Eraser, done: "Examples removed from",
    goes: "The example agents and their applications, with any collections, messages and texts recorded for them.",
    stays: "Real agents, vouchers, sales and settings.",
  },
};

/** What the account holds, in a few words. */
function holds(t: Row) {
  const s = t.stats;
  const parts = ([[s.routers, "router"], [s.packages, "package"], [s.vouchers, "voucher"], [s.agents, "agent"]] as const).filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

export default function ClearAccountsPage() {
  const { data, error, reload } = useApi<{ tenants: Row[] }>("/api/super/tenants");
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const [asking, setAsking] = useState<{ what: What; rows: Row[] } | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tenants ?? [])
      .filter((t) => matches(t, filter, now))
      .filter((t) => !q || `${t.name} ${t.owner?.name ?? ""} ${t.owner?.email ?? ""} ${t.owner?.phone ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data, filter, query, now]);

  if (!data) return <Loading error={error} />;
  // Only accounts on screen count as chosen, so nothing hidden by a list or search is ever cleared.
  const chosen = rows.filter((t) => !t.own && ticked.includes(t.id));
  const canTick = rows.filter((t) => !t.own);

  function ask(what: What, list: Row[]) {
    setTyped("");
    setProblem(null);
    setNote(null);
    setAsking({ what, rows: list });
  }

  const word = !asking || asking.what === "examples" ? "" : asking.rows.length === 1 ? asking.rows[0].name.trim() : asking.what === "delete" ? "DELETE" : "CLEAR";

  async function go() {
    if (!asking) return;
    setBusy(true);
    setProblem(null);
    try {
      const r = await api<{ usageLeft: boolean }>("/api/super/clear", { method: "POST", body: JSON.stringify({ ids: asking.rows.map((t) => t.id), what: asking.what, confirm: typed.trim() }) });
      setNote(`${ACTIONS[asking.what].done} ${asking.rows.length === 1 ? asking.rows[0].name : `${asking.rows.length} accounts`}.${r.usageLeft ? " The record of sites visited could not be removed; try again later." : ""}`);
      setTicked([]);
      setAsking(null);
      await reload();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageInfo>Tick the accounts, then clear their history, empty them completely, or delete them. Your own business cannot be cleared here.</PageInfo>

      <div className="mb-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            data-testid={`clear-filter-${f.id}`}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${filter === f.id ? "bg-primary text-on-primary" : "border border-line-strong bg-surface text-ink-2 hover:bg-soft"}`}
          >
            {f.label} <span className={filter === f.id ? "text-white/70" : "text-faint"}>{data.tenants.filter((t) => matches(t, f.id, now)).length}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by business, owner, email or phone" className={`${inputClass} pl-9`} />
        </div>
        {(["history", "all", "delete"] as const).map((what) => {
          const { label, icon: Icon } = ACTIONS[what];
          return (
            <button key={what} type="button" data-testid={`clear-${what}`} disabled={!chosen.length} onClick={() => ask(what, chosen)} className={what === "delete" ? dangerButton : quietButton}>
              <span className="inline-flex items-center gap-2"><Icon size={15} /> {label}{chosen.length ? ` (${chosen.length})` : ""}</span>
            </button>
          );
        })}
      </div>

      {note && <p role="status" className="mb-4 rounded-lg bg-soft-2 px-4 py-2.5 text-sm font-semibold text-ink">{note}</p>}

      {canTick.length > 1 && (
        <label className="mb-3 ml-1 inline-flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" data-testid="tick-all" checked={chosen.length === canTick.length} onChange={(e) => setTicked(e.target.checked ? canTick.map((t) => t.id) : [])} className="h-4 w-4" />
          Choose all shown
        </label>
      )}

      <Card>
        <Table head={["Choose", "Business", "Owner", "Holds", "Online sales", "Last used"]} empty={rows.length ? undefined : "No accounts here."}>
          {rows.map((t) => (
            <tr key={t.id} data-testid="clear-row" className="align-top">
              <Td>
                {t.own ? <Badge tone="grey">Yours</Badge> : (
                  <input type="checkbox" aria-label={`Choose ${t.name}`} checked={ticked.includes(t.id)} onChange={(e) => setTicked((c) => (e.target.checked ? [...c, t.id] : c.filter((id) => id !== t.id)))} className="h-4 w-4" />
                )}
              </Td>
              <Td>
                <Link href={`/super-admin/businesses/${t.id}`} className="font-semibold text-ink hover:underline">{t.name}</Link>
                {t.status === "suspended" && <p className="text-xs text-red-600">Suspended</p>}
              </Td>
              <Td>{t.owner ? <>{t.owner.name || "—"}<p className="text-xs text-faint">{t.owner.email || t.owner.phone}</p></> : "—"}</Td>
              <Td>
                {t.stats.routers === 0 && <Badge tone="amber">No router yet</Badge>}
                <p>{holds(t)}</p>
                {t.examples > 0 && (
                  <button type="button" data-testid="remove-examples" onClick={() => ask("examples", [t])} className="mt-0.5 block whitespace-nowrap text-left text-xs font-semibold text-ink underline">
                    Remove examples ({t.examples})
                  </button>
                )}
              </Td>
              <Td className="whitespace-nowrap">{money(t.stats.revenue)}</Td>
              <Td className="whitespace-nowrap">{ago(lastUsed(t))}<p className="text-xs text-faint">Joined {dayText(t.createdAt)}</p></Td>
            </tr>
          ))}
        </Table>
      </Card>

      {asking && (
        <ModalFrame title={ACTIONS[asking.what].label} subtitle={asking.rows.length === 1 ? asking.rows[0].name : `${asking.rows.length} accounts`} onClose={() => { if (!busy) setAsking(null); }} testId="clear-dialog">
          <form onSubmit={(e) => { e.preventDefault(); if (!busy && typed.trim() === word) void go(); }}>
            {asking.rows.length > 1 && <p className="mb-3 max-h-28 overflow-y-auto text-sm text-ink">{asking.rows.map((t) => t.name).join(", ")}</p>}
            <dl className="space-y-2 text-sm">
              <div><dt className="font-bold text-ink">Goes</dt><dd className="text-ink-2">{ACTIONS[asking.what].goes}</dd></div>
              <div><dt className="font-bold text-ink">Stays</dt><dd className="text-ink-2">{ACTIONS[asking.what].stays}</dd></div>
            </dl>
            <p className="mt-3 text-sm font-semibold text-red-700">This cannot be undone.</p>
            {word && (
              <label className="mt-3 block text-sm text-ink-2">
                Type <strong className="text-ink">{word}</strong> to confirm
                <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="clear-confirm" className={`${inputClass} mt-1`} />
              </label>
            )}
            {problem && <p role="alert" className="mt-3 text-sm text-red-700">{problem}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setAsking(null)} className={quietButton}>Cancel</button>
              <button type="submit" data-testid="clear-go" disabled={busy || typed.trim() !== word} className={dangerButton}>{busy ? "Working…" : ACTIONS[asking.what].label}</button>
            </div>
          </form>
        </ModalFrame>
      )}
    </>
  );
}
