"use client";

// Everything that can be done to a whole batch, or to the batches ticked in the list, in one menu with its pop-ups.

import { useCallback, useState } from "react";
import { Ban, CalendarX, ChevronDown, Clock, Database, Download, Pencil, Plus, Printer, Trash2, Unlock, UserCheck } from "lucide-react";
import { useDashboard, type BatchDeleteMode } from "../context/DashboardContext";
import { MenuGroup, MenuItem } from "../shared/ActionMenu";
import { askConfirm, makeConfirmCode } from "../shared/askConfirm";
import { localizeAmountString } from "../shared/currency";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import type { Voucher, VoucherBatch } from "../shared/types";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";
import { BATCH_NAME_MAX, batchNameTaken } from "./batchName";
import { AddDialog } from "./VoucherAllowance";
import { saveVoucherFile } from "./voucherFile";
import { voucherParts } from "./voucherLeft";
import { VoucherPrintPreview } from "./VoucherPrintPreview";

type Open = "rename" | "extend" | "topup" | "agents" | "delete" | "print" | null;

export function BatchActions({ batches, onCreateMore, onDone }: {
  batches: VoucherBatch[];
  /** The batch page: it has its own Print button, and can make more vouchers. */
  onCreateMore?: () => void;
  /** The batch, or all its vouchers, went away; `deleted`: the batch itself. */
  onDone: (deleted: boolean) => void;
}) {
  const { vouchers: all, packages, voucherAction, expireVouchers, deleteVoucher, currentAgent } = useDashboard();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const close = useCallback(() => setOpen(null), []);

  const owner = currentAgent.isDefault;
  const ids = new Set(batches.map((b) => b.id));
  const vouchers = all.filter((v) => v.batchId && ids.has(v.batchId));
  const unused = vouchers.filter((v) => v.status === "Available");
  const partsOf = (v: Voucher) => voucherParts(v, packages.find((p) => p.name === v.packageName));
  const withTime = unused.filter((v) => partsOf(v).time);
  const withData = unused.filter((v) => partsOf(v).data);
  const blocked = unused.filter((v) => v.hold);
  const free = unused.filter((v) => !v.hold);
  const codes = (list: Voucher[]) => list.map((v) => v.code);
  const many = (n: number) => `${n} unused voucher${n === 1 ? "" : "s"}`;
  const several = batches.length > 1;
  const does = (act: () => void) => () => { setRect(null); act(); };
  const ask = (question: string, label: string, act: () => unknown, how: "warn" | "code" | "calm" = "warn") =>
    does(() => void askConfirm(question, label, { code: how === "code" ? makeConfirmCode() : undefined, calm: how === "calm" }).then((ok) => { if (ok) act(); }));
  const leave = () => { if (unused.length === vouchers.length) onDone(false); };

  return (
    <>
      <button
        type="button"
        data-testid="batch-actions"
        aria-expanded={!!rect}
        disabled={!batches.length}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setRect((now) => (now ? null : r)); }}
        className={onCreateMore ? "inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-soft" : "inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"}
      >
        {onCreateMore ? "Batch actions" : batches.length ? `Actions for ${batches.length} batch${several ? "es" : ""}` : "Actions"} <ChevronDown size={15} />
      </button>

      {rect && batches.length > 0 && (
        <DropdownMenuPortal anchorRect={rect} onClose={() => setRect(null)} width={250} minSpace={400}>
          <div data-testid="batch-menu">
            <MenuGroup>
              {onCreateMore ? <MenuItem icon={Plus} testId="batch-more" onClick={does(onCreateMore)}>Create more vouchers</MenuItem> : vouchers.length > 0 && <MenuItem icon={Printer} testId="batch-menu-print" onClick={does(() => setOpen("print"))}>Print or PDF</MenuItem>}
              {vouchers.length > 0 && <MenuItem icon={Download} testId="download-pdf" onClick={does(() => saveVoucherFile(several ? "vouchers" : batches[0].reference || "vouchers", vouchers, batches, packages))}>Download codes (PDF)</MenuItem>}
              {owner && !several && <MenuItem icon={Pencil} testId="batch-rename" onClick={does(() => setOpen("rename"))}>Edit batch name</MenuItem>}
              {owner && vouchers.length > 0 && <MenuItem icon={UserCheck} testId="batch-agents" onClick={does(() => setOpen("agents"))}>Give to agents</MenuItem>}
            </MenuGroup>
            {owner && unused.length > 0 && (
              <MenuGroup>
                <p className="px-3 pb-1 pt-0.5 text-xs font-semibold text-muted">The {many(unused.length)}</p>
                {withTime.length > 0 && <MenuItem icon={Clock} tone="green" testId="unused-extend" onClick={does(() => setOpen("extend"))}>Extend vouchers</MenuItem>}
                {withData.length > 0 && <MenuItem icon={Database} tone="green" testId="unused-topup" onClick={does(() => setOpen("topup"))}>Add data</MenuItem>}
                {blocked.length > 0 && <MenuItem icon={Unlock} tone="green" testId="unused-unblock" onClick={ask(`Unblock ${many(blocked.length)}? They work again.`, "Unblock them", () => voucherAction(codes(blocked), "unblock"), "calm")}>Unblock {blocked.length}</MenuItem>}
                {free.length > 0 && <MenuItem icon={Ban} tone="red" testId="unused-block" onClick={ask(`Block ${many(free.length)}? Nobody can sign in with them until you unblock them.`, "Block them", () => voucherAction(codes(free), "block"))}>Block</MenuItem>}
                <MenuItem icon={CalendarX} tone="red" testId="unused-expire" onClick={ask(`Mark ${many(unused.length)} as expired? They stop working and go to the Trash.`, "Mark as expired", () => { expireVouchers(codes(unused)); leave(); }, "code")}>Mark as expired</MenuItem>
                <MenuItem icon={Trash2} tone="red" testId="unused-delete" onClick={ask(`Delete ${many(unused.length)}? Sold ones stay. The deleted ones go to the Trash.`, "Delete them", () => { deleteVoucher(codes(unused)); leave(); }, "code")}>Delete unused</MenuItem>
              </MenuGroup>
            )}
            {owner && (
              <MenuGroup>
                <MenuItem icon={Trash2} tone="red" testId="batch-delete" onClick={does(() => setOpen("delete"))}>{several ? `Delete ${batches.length} batches` : "Delete batch"}</MenuItem>
              </MenuGroup>
            )}
          </div>
        </DropdownMenuPortal>
      )}

      {(open === "extend" || open === "topup") && <AddDialog part={open === "topup" ? "data" : "time"} vouchers={open === "topup" ? withData : withTime} onClose={close} />}
      {open === "rename" && <RenameBatch batch={batches[0]} onClose={close} />}
      {open === "agents" && <GiveBatchToAgents batches={batches} vouchers={vouchers} onClose={close} />}
      {open === "delete" && <DeleteBatch batches={batches} count={vouchers.length} onClose={close} onDone={() => onDone(true)} />}
      {open === "print" && (
        <VoucherPrintPreview
          title={several ? `Print ${batches.length} batches` : `Print ${batches[0].reference}`}
          items={batches.flatMap((b) => vouchers.filter((v) => v.batchId === b.id).map((v) => ({ code: v.code, password: v.password, packageName: v.packageName, price: localizeAmountString(b.price) })))}
          initialDesign={batches[0].printDesign}
          onClose={close}
        />
      )}
    </>
  );
}

export function RenameBatch({ batch, onClose }: { batch: VoucherBatch; onClose: () => void }) {
  const { voucherBatches, renameBatch } = useDashboard();
  const [name, setName] = useState(batch.reference ?? "");
  const taken = batchNameTaken(voucherBatches, name, batch.id);
  return (
    <Dialog title="Edit batch name" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!name.trim() || taken) return; renameBatch(batch.id, name); onClose(); }}>
        <input autoFocus aria-label="Batch name" data-testid="batch-name" value={name} maxLength={BATCH_NAME_MAX} onChange={(e) => setName(e.target.value)} className={FIELD} />
        {taken && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">Another batch has this name already.</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={!name.trim() || taken} data-testid="batch-name-save" className={MAIN}>Save name</button>
        </div>
      </form>
    </Dialog>
  );
}

function GiveBatchToAgents({ batches, vouchers, onClose }: { batches: VoucherBatch[]; vouchers: Voucher[]; onClose: () => void }) {
  const { agents, bulkAssignVouchersToAgents } = useDashboard();
  const [picked, setPicked] = useState<string[]>([]);
  const choices = agents.filter((a) => !a.isDefault && batches.some((b) => [a.routerIp, ...(a.routerIps ?? [])].some((ip) => !!ip && b.routerIps.includes(ip))));
  return (
    <Dialog title={batches.length > 1 ? `Give ${batches.length} batches to agents` : "Give this batch to agents"} onClose={onClose}>
      {choices.length === 0 ? <p className="text-sm text-muted">No agent is on the router of {batches.length > 1 ? "these batches" : "this batch"} yet.</p> : (
        <>
          <div className="max-h-72 divide-y divide-line-soft overflow-y-auto">
            {choices.map((agent) => (
              <label key={agent.id} className="flex cursor-pointer items-center gap-3 py-2.5 text-sm text-ink">
                <input type="checkbox" checked={picked.includes(agent.id)} onChange={() => setPicked((now) => (now.includes(agent.id) ? now.filter((id) => id !== agent.id) : [...now, agent.id]))} className="h-4 w-4 accent-focus" />
                <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                {batches.every((b) => b.assignedAgentIds.includes(agent.id)) && <span className="text-xs text-muted">Has it already</span>}
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
            <button type="button" disabled={!picked.length} data-testid="batch-agents-save" onClick={() => { bulkAssignVouchersToAgents(vouchers.map((v) => v.code), picked); onClose(); }} className={MAIN}>{batches.length > 1 ? "Give batches" : "Give batch"}</button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function DeleteBatch({ batches, count, onClose, onDone }: { batches: VoucherBatch[]; count: number; onClose: () => void; onDone: () => void }) {
  const { deleteVoucherBatches } = useDashboard();
  const [mode, setMode] = useState<BatchDeleteMode>("full");
  // Typed again before anything is deleted, so a stray click cannot do it.
  const [code] = useState(makeConfirmCode);
  const [typed, setTyped] = useState("");
  const several = batches.length > 1;
  const given = new Set(batches.flatMap((b) => b.assignedAgentIds)).size;
  const withAgents = batches.filter((b) => b.assignedAgentIds.length > 0).length;
  const choices: { id: BatchDeleteMode; label: string; note: string }[] = [
    { id: "full", label: several ? "The batches and their vouchers" : "The batch and its vouchers", note: `${count === 1 ? "The voucher stops" : `All ${count} vouchers stop`} working. Kept in the Trash for 7 days.` },
    { id: "keep", label: several ? "Only the batches" : "Only the batch", note: "The vouchers keep working, without a batch. Kept in the Trash for 7 days." },
    ...(given ? [{ id: "preserve" as const, label: "Only from my list", note: `The ${given === 1 ? "agent" : `${given} agents`} you gave ${several ? "them" : "it"} to still see ${several ? "them" : "it"} and sell from ${several ? "them" : "it"}.${withAgents < batches.length ? ` Only ${withAgents} of the ${batches.length} batches ${withAgents === 1 ? "is" : "are"} with an agent; the others stay as they are.` : ""} This can't be undone.` }] : []),
  ];
  return (
    <Dialog title={several ? `Delete ${batches.length} batches` : `Delete batch ${batches[0].reference}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (typed !== code) return;
          deleteVoucherBatches(batches.map((b) => b.id), mode);
          onClose();
          onDone();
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
          Type <b className="font-mono text-base tracking-widest text-ink">{code}</b> to delete {several ? "them" : "it"}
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
