"use client";

// Clear or delete business accounts: says what goes and what stays, and asks for the name (or a word, for several).

import { useState } from "react";
import { Eraser, RotateCcw, Trash2 } from "lucide-react";

import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";
import { MenuItem } from "@/components/dashboard/shared/ActionMenu";
import { api, dangerButton, inputClass, quietButton } from "../ui";

export type ClearWhat = "history" | "all" | "delete" | "examples";
export type ClearAsk = { what: ClearWhat; rows: { id: string; name: string }[] };

const ACTIONS: Record<ClearWhat, { label: string; icon: typeof Eraser; goes: string; stays: string; done: string }> = {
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

/** The menu entries that open the pop-up. */
export function ClearItems({ onPick }: { onPick: (what: ClearWhat) => void }) {
  return (["history", "all", "delete"] as const).map((what) => (
    <MenuItem key={what} icon={ACTIONS[what].icon} tone={what === "delete" ? "red" : "amber"} testId={`clear-${what}`} onClick={() => onPick(what)}>{ACTIONS[what].label}</MenuItem>
  ));
}

export function ClearDialog({ ask: { what, rows }, onClose, onDone }: { ask: ClearAsk; onClose: () => void; onDone: (note: string, what: ClearWhat) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const word = what === "examples" ? "" : rows.length === 1 ? rows[0].name.trim() : what === "delete" ? "DELETE" : "CLEAR";

  async function go() {
    setBusy(true);
    setProblem(null);
    try {
      const r = await api<{ usageLeft: boolean }>("/api/super/clear", { method: "POST", body: JSON.stringify({ ids: rows.map((t) => t.id), what, confirm: typed.trim() }) });
      onDone(`${ACTIONS[what].done} ${rows.length === 1 ? rows[0].name : `${rows.length} accounts`}.${r.usageLeft ? " The record of sites visited could not be removed; try again later." : ""}`, what);
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <ModalFrame title={ACTIONS[what].label} subtitle={rows.length === 1 ? rows[0].name : `${rows.length} accounts`} onClose={() => { if (!busy) onClose(); }} testId="clear-dialog">
      <form onSubmit={(e) => { e.preventDefault(); if (!busy && typed.trim() === word) void go(); }}>
        {rows.length > 1 && <p className="mb-3 max-h-28 overflow-y-auto text-sm text-ink">{rows.map((t) => t.name).join(", ")}</p>}
        <dl className="space-y-2 text-sm">
          <div><dt className="font-bold text-ink">Goes</dt><dd className="text-ink-2">{ACTIONS[what].goes}</dd></div>
          <div><dt className="font-bold text-ink">Stays</dt><dd className="text-ink-2">{ACTIONS[what].stays}</dd></div>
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
          <button type="button" disabled={busy} onClick={() => onClose()} className={quietButton}>Cancel</button>
          <button type="submit" data-testid="clear-go" disabled={busy || typed.trim() !== word} className={dangerButton}>{busy ? "Working…" : ACTIONS[what].label}</button>
        </div>
      </form>
    </ModalFrame>
  );
}
