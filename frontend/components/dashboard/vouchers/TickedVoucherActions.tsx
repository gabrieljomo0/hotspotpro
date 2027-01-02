"use client";

// What can be done with the vouchers ticked in the list: one menu with everything that fits them.
// Unused vouchers and ones customers are on take different actions; each line works on those it fits,
// and shows how many that is when it is not all of them.

import { madeByAgent } from "../agents/agentOwns";
import { useHolderName } from "./voucherSide";
import { useCallback, useState } from "react";
import { Ban, CalendarX, ChevronDown, Clock, Copy, Database, Download, Gift, Pause, Play, Printer, Repeat, RotateCcw, Send, Tag, Trash2, Undo2, Unlock, UserCheck, type LucideIcon } from "lucide-react";
import { useDashboard } from "../context/DashboardContext";
import { MenuGroup, MenuItem, type Tone } from "../shared/ActionMenu";
import { askConfirm, askWithTick, makeConfirmCode } from "../shared/askConfirm";
import { localizeAmountString } from "../shared/currency";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import type { Voucher } from "../shared/types";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";
import { askFree, canBeFree, canCountAgain } from "./freeVoucher";
import { useCodeText, useVoucherRights } from "./voucherRights";
import { isUsedUp } from "./usedUp";
import { isPaidFor } from "./VoucherMenu";
import { AddDialog } from "./VoucherAllowance";
import { voucherPrice } from "./voucherFile";
import { voucherParts } from "./voucherLeft";
import { VoucherPrintPreview } from "./VoucherPrintPreview";

type Ask = "time" | "data" | "package" | "agent" | "print";
const codes = (list: Voucher[]) => list.map((v) => v.code);
const many = (n: number) => `${n} voucher${n === 1 ? "" : "s"}`;

export function TickedVoucherActions({ ticked, onDone, onDelete, onDownload }: {
  ticked: Voucher[];
  /** Something was done with them: untick. */
  onDone: () => void;
  onDelete: (codes: string[]) => void;
  onDownload: () => void;
}) {
  const { packages, voucherBatches, voucherAction, vouchersAction, expireVouchers, sendVoucherSms, showToast } = useDashboard();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [open, setOpen] = useState<{ ask: Ask; list: Voucher[] } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const rights = useVoucherRights();
  const { shown } = useCodeText();
  const owner = rights.owner;

  const pkgOf = (v: Voucher) => packages.find((p) => p.name === v.packageName);
  const { holders } = useHolderName();
  const madeByAnAgent = (v: Voucher) => madeByAgent(v, v.agentId) && !batchOf(v)?.givenAtMs;
  const batchOf = (v: Voucher) => voucherBatches.find((b) => b.id === v.batchId);
  const unused = ticked.filter((v) => v.status === "Available");
  // One that expired before anyone used it has nothing to add to.
  const customers = ticked.filter((v) => v.status !== "Available" && (!!v.activatedAtMs || v.status === "Used") && pkgOf(v));
  const running = customers.filter((v) => !isUsedUp(v));
  // Only the owner changes vouchers nobody has used yet.
  const changeable = [...(owner ? unused : []), ...customers];
  const fits = {
    print: !rights.print ? [] : ticked.filter((v) => !v.activatedAtMs && !v.hold && !isUsedUp(v)),
    sms: !rights.send ? [] : ticked.filter((v) => v.redeemerPhone && !v.hold && !isUsedUp(v)),
    time: !rights.edit ? [] : changeable.filter((v) => voucherParts(v, pkgOf(v)).time),
    data: !rights.edit ? [] : changeable.filter((v) => voucherParts(v, pkgOf(v)).data),
    renew: !rights.edit ? [] : customers.filter((v) => isUsedUp(v) && v.activatedAtMs),
    package: !rights.edit ? [] : [...(owner ? unused : []), ...running],
    sold: rights.sell ? unused.filter((v) => !v.hold && v.saleType !== "Giveaway" && v.saleType !== "Free Trial") : [],
    unsold: rights.sell ? ticked.filter((v) => v.soldByHandMs && !v.activatedAtMs && v.status === "Used") : [],
    free: owner ? ticked.filter(canBeFree) : [],
    paid: owner ? ticked.filter(canCountAgain) : [],
    // What an agent made is theirs for good; what was given can go to another agent, or back.
    agent: rights.give ? unused.filter((v) => !v.hold && !madeByAnAgent(v)) : [],
    back: rights.give ? unused.filter((v) => !madeByAnAgent(v) && holders(v).length > 0) : [],
    pause: !rights.pause ? [] : running.filter((v) => !v.hold),
    resume: !rights.pause ? [] : running.filter((v) => v.hold === "paused"),
    block: [...(rights.block ? unused : []), ...(rights.blockUsers ? running : [])].filter((v) => v.hold !== "blocked" && !(v.hold && v.status === "Available")),
    unblock: [...(rights.block ? unused : []), ...(rights.blockUsers ? running : [])].filter((v) => v.hold === "blocked" || (v.hold && v.status === "Available")),
  };

  // Several at once needs the "bulk" permission; without it an agent changes them one at a time.
  if (!rights.bulk && ticked.length > 1) for (const key of Object.keys(fits) as (keyof typeof fits)[]) if (key !== "print") fits[key] = [];
  const does = (act: () => void) => () => { setRect(null); act(); };
  const opens = (ask: Ask, list: Voucher[]) => does(() => setOpen({ ask, list }));
  const asks = (question: string, label: string, act: () => unknown, how: "warn" | "code" | "calm" = "warn") =>
    does(() => void askConfirm(question, label, { code: how === "code" ? makeConfirmCode() : undefined, calm: how === "calm" }).then((ok) => { if (ok) { onDone(); void act(); } }));

  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(codes(ticked).join("\n"));
      showToast(`${many(ticked.length)} copied.`);
    } catch {
      showToast("Could not copy.");
    }
  }
  async function sendAgain(list: Voucher[]) {
    showToast(`Sending ${list.length} SMS…`);
    let sent = 0;
    let why = "";
    for (const v of list) {
      const r = await sendVoucherSms(v.code, v.redeemerPhone!);
      if (r.ok) sent += 1;
      else why = r.message;
    }
    showToast(`${sent} of ${list.length} SMS sent.${why ? ` ${why}` : ""}`);
  }

  const line = (icon: LucideIcon, tone: Tone, id: string, list: Voucher[], label: string, onClick: () => void) =>
    list.length > 0 && (
      <MenuItem key={id} icon={icon} tone={tone} testId={`ticked-${id}`} onClick={onClick}>
        <span className="flex-1">{label}</span>
        {list.length < ticked.length && <span className="text-xs font-normal text-muted">{list.length} of {ticked.length}</span>}
      </MenuItem>
    );

  return (
    <>
      <button
        type="button"
        data-testid="ticked-actions"
        disabled={!ticked.length}
        aria-expanded={!!rect}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setRect((now) => (now ? null : r)); }}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
      >
        {ticked.length ? `Actions for ${ticked.length}` : "Actions"} <ChevronDown size={15} />
      </button>

      {rect && ticked.length > 0 && (
        <DropdownMenuPortal anchorRect={rect} onClose={() => setRect(null)} width={250} minSpace={460}>
          <div data-testid="ticked-menu">
            <MenuGroup>
              {line(Printer, "plain", "print", fits.print, "Print", opens("print", fits.print))}
              {shown && <MenuItem icon={Copy} testId="ticked-copy" onClick={does(() => void copyCodes())}>Copy codes</MenuItem>}
              {shown && rights.print && <MenuItem icon={Download} testId="ticked-pdf" onClick={does(onDownload)}>Download codes (PDF)</MenuItem>}
              {line(Send, "plain", "sms", fits.sms, "Send the SMS again", asks(`Send ${fits.sms.length} SMS, each customer's voucher again?`, "Send", () => sendAgain(fits.sms), "calm"))}
            </MenuGroup>
            <MenuGroup>
              {line(Clock, "green", "time", fits.time, "Extend vouchers", opens("time", fits.time))}
              {line(Database, "green", "data", fits.data, "Add data", opens("data", fits.data))}
              {line(RotateCcw, "green", "renew", fits.renew, "Renew", does(() => void askWithTick(`Renew ${many(fits.renew.length)}? Each customer gets the package again, starting now.`, "Renew", { label: "Count them in the revenue", on: fits.renew.some(isPaidFor) }).then((count) => { if (count !== null) { onDone(); void vouchersAction(codes(fits.renew), "renew", { count }); } })))}
              {line(Repeat, "plain", "package", fits.package, "Change package", opens("package", fits.package))}
            </MenuGroup>
            <MenuGroup>
              {line(Tag, "green", "sold", fits.sold, "Mark as sold", asks(`Mark ${many(fits.sold.length)} as sold? They count in your revenue from now. They can still be used.`, "Mark as sold", () => voucherAction(codes(fits.sold), "sold"), "calm"))}
              {line(Undo2, "plain", "unsold", fits.unsold, "Not sold after all", does(() => { onDone(); void voucherAction(codes(fits.unsold), "unsold"); }))}
              {line(Gift, "amber", "free", fits.free, "Given for free, not sold", does(() => void askFree(fits.free).then((ok) => { if (ok) { onDone(); void voucherAction(codes(fits.free), "free"); } })))}
              {line(Undo2, "plain", "paid", fits.paid, "Not free, count again", does(() => { onDone(); void voucherAction(codes(fits.paid), "paid"); }))}
              {line(UserCheck, "plain", "agent", fits.agent, "Give to an agent", opens("agent", fits.agent))}
              {line(Undo2, "plain", "take-back", fits.back, "Take back from the agent", asks(`Take back ${many(fits.back.length)}? The agent can no longer sell them.`, "Take back", () => voucherAction(codes(fits.back), "agent", { agentId: "business" }), "calm"))}
            </MenuGroup>
            <MenuGroup>
              {line(Play, "green", "resume", fits.resume, "Resume", does(() => { onDone(); void vouchersAction(codes(fits.resume), "resume"); }))}
              {line(Pause, "amber", "pause", fits.pause, "Pause", asks(`Pause ${many(fits.pause.length)}? Those customers cannot sign in until you resume them.`, "Pause", () => vouchersAction(codes(fits.pause), "pause")))}
              {line(Unlock, "green", "unblock", fits.unblock, "Unblock", does(() => { onDone(); void vouchersAction(codes(fits.unblock), "unblock"); }))}
              {line(Ban, "red", "block", fits.block, "Block", asks(`Block ${many(fits.block.length)}? Nobody can sign in with them until you unblock them.`, "Block", () => vouchersAction(codes(fits.block), "block")))}
              {owner && line(CalendarX, "red", "expire", ticked, "Mark as expired", asks(`Mark ${many(ticked.length)} as expired? They stop working and go to the Trash.`, "Mark as expired", () => expireVouchers(codes(ticked)), "code"))}
              {rights.remove && (rights.bulk || ticked.length === 1) && line(Trash2, "red", "delete", ticked, "Delete", asks(`Delete ${many(ticked.length)}? They stop working and go to the Trash.`, "Delete", () => onDelete(codes(ticked)), "code"))}
            </MenuGroup>
          </div>
        </DropdownMenuPortal>
      )}

      {(open?.ask === "time" || open?.ask === "data") && <AddDialog part={open.ask} vouchers={open.list} onClose={close} onDone={onDone} />}
      {open?.ask === "package" && <ChangePackage list={open.list} onClose={close} onDone={onDone} />}
      {open?.ask === "agent" && <GiveToAgent list={open.list} onClose={close} onDone={onDone} />}
      {open?.ask === "print" && (
        <VoucherPrintPreview
          title={`Print ${many(open.list.length)}`}
          items={open.list.map((v) => ({ code: v.code, password: v.password, packageName: v.packageName, price: localizeAmountString(voucherPrice(v, batchOf(v), pkgOf(v))) }))}
          initialDesign={(open.list[0] && batchOf(open.list[0]))?.printDesign}
          onClose={close}
        />
      )}
    </>
  );
}

type Pop = { list: Voucher[]; onClose: () => void; onDone: () => void };

function Buttons({ onClose, ready, word }: { onClose: () => void; ready: boolean; word: string }) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
      <button type="submit" disabled={!ready} data-testid="ticked-apply" className={MAIN}>{word}</button>
    </div>
  );
}

function ChangePackage({ list, onClose, onDone }: Pop) {
  const { packages, vouchersAction } = useDashboard();
  const [name, setName] = useState("");
  const now = new Set(list.map((v) => v.packageName));
  const choices = packages.filter((p) => (p.status === "Active" || p.status === "Hidden") && !(now.size === 1 && now.has(p.name)));
  return (
    <Dialog title={`Change package of ${many(list.length)}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!name) return; onClose(); onDone(); void vouchersAction(codes(list.filter((v) => v.packageName !== name)), "package", { packageName: name }); }}>
        <select value={name} onChange={(e) => setName(e.target.value)} aria-label="New package" data-testid="ticked-package-name" className={FIELD}>
          <option value="">Choose the new package</option>
          {choices.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
        <Buttons onClose={onClose} ready={!!name} word="Change package" />
      </form>
    </Dialog>
  );
}

function GiveToAgent({ list, onClose, onDone }: Pop) {
  const { agents, voucherAction } = useDashboard();
  const [agentId, setAgentId] = useState("");
  const choices = agents.filter((a) => a.isDefault || a.status === "Active");
  return (
    <Dialog title={`Give ${many(list.length)} to an agent`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!agentId) return; onClose(); onDone(); void voucherAction(codes(list), "agent", { agentId }); }}>
        <select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent" data-testid="ticked-agent-name" className={FIELD}>
          <option value="">Choose an agent</option>
          {choices.map((a) => <option key={a.id} value={a.id}>{a.name}{a.isDefault ? ", agent portal" : ""}</option>)}
        </select>
        <Buttons onClose={onClose} ready={!!agentId} word="Give vouchers" />
      </form>
    </Dialog>
  );
}
