"use client";

// Everything that can be done to a whole batch, in one menu, with the pop-ups it opens.

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarX, ChevronDown, Clock, Database, Download, Plus, Trash2, Unlock, UserCheck } from "lucide-react";
import { useDashboard } from "../context/DashboardContext";
import { MenuGroup, MenuItem } from "../shared/ActionMenu";
import { askConfirm, makeConfirmCode } from "../shared/askConfirm";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import type { Voucher, VoucherBatch } from "../shared/types";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";

const UNIT = { Minutes: 1, Hours: 60, Days: 1440 } as const;
type Open = "extend" | "topup" | "agents" | "delete" | null;

export function BatchActions({ batch, vouchers, onCreateMore, onDownload }: { batch: VoucherBatch; vouchers: Voucher[]; onCreateMore: () => void; onDownload: () => void }) {
  const { voucherAction, expireVouchers, deleteVoucher, currentAgent } = useDashboard();
  const router = useRouter();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const close = useCallback(() => setOpen(null), []);

  const owner = currentAgent.isDefault;
  const unused = vouchers.filter((v) => v.status === "Available");
  const blocked = unused.filter((v) => v.hold);
  const free = unused.filter((v) => !v.hold);
  const codes = (list: Voucher[]) => list.map((v) => v.code);
  const many = (n: number) => `${n} unused voucher${n === 1 ? "" : "s"}`;
  const does = (act: () => void) => () => { setRect(null); act(); };
  const ask = (question: string, label: string, act: () => unknown, code = false) =>
    does(() => void askConfirm(question, label, code ? { code: makeConfirmCode() } : undefined).then((ok) => { if (ok) act(); }));
  const leave = () => { if (unused.length === vouchers.length) router.push("/dashboards/vouchers"); };

  return (
    <>
      <button
        type="button"
        data-testid="batch-actions"
        aria-expanded={!!rect}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setRect((now) => (now ? null : r)); }}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-soft"
      >
        Batch actions <ChevronDown size={15} />
      </button>

      {rect && (
        <DropdownMenuPortal anchorRect={rect} onClose={() => setRect(null)} width={250} minSpace={360}>
          <div data-testid="batch-menu">
            <MenuGroup>
              <MenuItem icon={Plus} testId="batch-more" onClick={does(onCreateMore)}>Create more vouchers</MenuItem>
              <MenuItem icon={Download} testId="download-csv" onClick={does(onDownload)}>Download list (CSV)</MenuItem>
              {owner && <MenuItem icon={UserCheck} testId="batch-agents" onClick={does(() => setOpen("agents"))}>Give to agents</MenuItem>}
            </MenuGroup>
            {owner && unused.length > 0 && (
              <MenuGroup>
                <p className="px-3 pb-1 pt-0.5 text-xs font-semibold text-muted">The {many(unused.length)}</p>
                <MenuItem icon={Clock} tone="green" testId="unused-extend" onClick={does(() => setOpen("extend"))}>Add time</MenuItem>
                <MenuItem icon={Database} tone="green" testId="unused-topup" onClick={does(() => setOpen("topup"))}>Add data</MenuItem>
                {blocked.length > 0 && <MenuItem icon={Unlock} tone="green" testId="unused-unblock" onClick={ask(`Unblock ${many(blocked.length)}? They work again.`, "Unblock them", () => voucherAction(codes(blocked), "unblock"))}>Unblock {blocked.length}</MenuItem>}
                {free.length > 0 && <MenuItem icon={Ban} tone="red" testId="unused-block" onClick={ask(`Block ${many(free.length)}? Nobody can sign in with them until you unblock them.`, "Block them", () => voucherAction(codes(free), "block"))}>Block</MenuItem>}
                <MenuItem icon={CalendarX} tone="red" testId="unused-expire" onClick={ask(`Mark ${many(unused.length)} as expired? They stop working and go to the Trash.`, "Mark as expired", () => { expireVouchers(codes(unused)); leave(); }, true)}>Mark as expired</MenuItem>
                <MenuItem icon={Trash2} tone="red" testId="unused-delete" onClick={ask(`Delete ${many(unused.length)}? Sold ones stay. The deleted ones go to the Trash.`, "Delete them", () => { deleteVoucher(codes(unused)); leave(); }, true)}>Delete unused</MenuItem>
              </MenuGroup>
            )}
            {owner && (
              <MenuGroup>
                <MenuItem icon={Trash2} tone="red" testId="batch-delete" onClick={does(() => setOpen("delete"))}>Delete batch</MenuItem>
              </MenuGroup>
            )}
          </div>
        </DropdownMenuPortal>
      )}

      {(open === "extend" || open === "topup") && <AddToUnused kind={open} codes={codes(unused)} onClose={close} />}
      {open === "agents" && <GiveBatchToAgents batch={batch} onClose={close} />}
      {open === "delete" && <DeleteBatch batch={batch} count={vouchers.length} onClose={close} />}
    </>
  );
}

function AddToUnused({ kind, codes, onClose }: { kind: "extend" | "topup"; codes: string[]; onClose: () => void }) {
  const { voucherAction } = useDashboard();
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<keyof typeof UNIT>("Hours");
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const right = n > 0 && (kind === "topup" ? n <= 10_000 : n * UNIT[unit] <= 366 * 1440);
  const word = kind === "topup" ? "Add data" : "Add time";
  return (
    <Dialog title={`${word} to ${codes.length} unused voucher${codes.length === 1 ? "" : "s"}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!right || busy) return;
          setBusy(true);
          void voucherAction(codes, kind, kind === "topup" ? { gb: n } : { minutes: n * UNIT[unit] }).then((ok) => { setBusy(false); if (ok) onClose(); });
        }}
      >
        <div className="flex items-center gap-2">
          <input autoFocus type="number" min={0.1} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="How much" data-testid="unused-amount" className={FIELD} />
          {kind === "topup" ? <span className="px-2 text-sm font-semibold text-ink-2">GB</span> : (
            <select value={unit} onChange={(e) => setUnit(e.target.value as keyof typeof UNIT)} aria-label="Unit" className={FIELD}>{Object.keys(UNIT).map((u) => <option key={u}>{u}</option>)}</select>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={!right || busy} data-testid="unused-apply" className={MAIN}>{busy ? "Saving…" : word}</button>
        </div>
      </form>
    </Dialog>
  );
}

function GiveBatchToAgents({ batch, onClose }: { batch: VoucherBatch; onClose: () => void }) {
  const { agents, bulkAssignVouchersToAgents } = useDashboard();
  const [picked, setPicked] = useState<string[]>([]);
  const choices = agents.filter((a) => a.routerIp && batch.routerIps.includes(a.routerIp) && !a.isDefault);
  return (
    <Dialog title="Give this batch to agents" onClose={onClose}>
      {choices.length === 0 ? <p className="text-sm text-muted">No agent is on this batch&apos;s router yet.</p> : (
        <>
          <div className="max-h-72 divide-y divide-line-soft overflow-y-auto">
            {choices.map((agent) => (
              <label key={agent.id} className="flex cursor-pointer items-center gap-3 py-2.5 text-sm text-ink">
                <input type="checkbox" checked={picked.includes(agent.id)} onChange={() => setPicked((now) => (now.includes(agent.id) ? now.filter((id) => id !== agent.id) : [...now, agent.id]))} className="h-4 w-4 accent-focus" />
                <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                {batch.assignedAgentIds.includes(agent.id) && <span className="text-xs text-muted">Has it already</span>}
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
            <button type="button" disabled={!picked.length} data-testid="batch-agents-save" onClick={() => { bulkAssignVouchersToAgents(batch.codes ?? [], picked); onClose(); }} className={MAIN}>Give batch</button>
          </div>
        </>
      )}
    </Dialog>
  );
}

type DeleteMode = "full" | "keep" | "preserve";

function DeleteBatch({ batch, count, onClose }: { batch: VoucherBatch; count: number; onClose: () => void }) {
  const { deleteVoucherBatch } = useDashboard();
  const router = useRouter();
  const [mode, setMode] = useState<DeleteMode>("full");
  // Typed again before anything is deleted, so a stray click cannot do it.
  const [code] = useState(makeConfirmCode);
  const [typed, setTyped] = useState("");
  const given = batch.assignedAgentIds.length;
  const choices: { id: DeleteMode; label: string; note: string }[] = [
    { id: "full", label: "The batch and its vouchers", note: `All ${count} vouchers stop working. Kept in the Trash for 7 days.` },
    { id: "keep", label: "Only the batch", note: "The vouchers keep working, without a batch. Kept in the Trash for 7 days." },
    ...(given ? [{ id: "preserve" as const, label: "Only from my list", note: `The ${given === 1 ? "agent" : `${given} agents`} you gave it to still see it and sell from it. This can't be undone.` }] : []),
  ];
  return (
    <Dialog title={`Delete batch ${batch.reference}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (typed !== code) return;
          deleteVoucherBatch(batch.id, mode !== "full", mode === "preserve");
          router.push("/dashboards/vouchers");
        }}
      >
        <div role="radiogroup" aria-label="What to delete" className="space-y-1">
          {choices.map((c) => (
            <label key={c.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${mode === c.id ? "border-focus" : "border-line"}`}>
              <input type="radio" name="delete-mode" checked={mode === c.id} onChange={() => setMode(c.id)} className="mt-1 accent-focus" />
              <span><b className="block text-sm text-ink">{c.label}</b><span className="text-xs text-muted">{c.note}</span></span>
            </label>
          ))}
        </div>
        <label className="mt-4 block text-sm text-ink-2">
          Type <b className="font-mono text-base tracking-widest text-ink">{code}</b> to delete it
          <input value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="off" data-testid="batch-delete-code" className={`${FIELD} mt-1.5 font-mono tracking-widest`} />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={typed !== code} data-testid="batch-delete-yes" className="h-10 rounded-lg bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-40">Delete</button>
        </div>
      </form>
    </Dialog>
  );
}
