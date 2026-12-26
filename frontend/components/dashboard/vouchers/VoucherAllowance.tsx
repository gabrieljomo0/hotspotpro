"use client";

// The time and the data of one voucher: what is left with a bar, and the pop-up that adds more
// (also used for several vouchers at once). Unused vouchers show what they will give.

import { useState } from "react";
import { packageDataBytes } from "@/lib/dataSize";
import { dateTimeText, dayText } from "@/lib/dates";
import { useDashboard } from "../context/DashboardContext";
import type { Package, Voucher } from "../shared/types";
import { changeName } from "./usage/HistoryPanel";
import { LengthFields, NO_LENGTH, lengthOf, minutesOf, type Length } from "../shared/LengthFields";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";
import { isUsedUp, VOUCHER_COLOR } from "./usedUp";
import { formatBytes, formatLeft, voucherLeft, voucherParts } from "./voucherLeft";

const UNIT_MS = { Minutes: 60_000, Hours: 3_600_000, Days: 86_400_000, Weeks: 604_800_000, Months: 2_592_000_000 };
export type Part = "time" | "data";
type Meter = { value: string; note?: string; /** What was last added to it, and when. */ added?: string; /** How much is left, 0 to 1; null: no bar. */ left: number | null };

/** What a voucher gives in time, with what was added to it. */
const givenMs = (v: Voucher, pkg: Package) => (pkg.durationValue || 1) * (UNIT_MS[pkg.durationUnit] ?? UNIT_MS.Days) + (v.extraSeconds ?? 0) * 1000;

export function voucherMeters(v: Voucher, pkg: Package | undefined, now = Date.now()): Record<Part, Meter> {
  const { msLeft, bytesUsed, bytesCap, bytesLeft } = voucherLeft(v, pkg, now);
  const ended = v.status !== "Available" && isUsedUp(v, now);
  const added = (text: string, yes?: number) => (yes ? `${text} added` : undefined);
  let time: Meter;
  if ((v.limitBy ?? pkg?.limitBy) === "data") time = { value: "No time limit", left: null };
  else if (ended) time = { value: "Ended", note: v.expiresAtMs ? dateTimeText(v.expiresAtMs) : undefined, left: 0 };
  else if (msLeft !== null && v.activatedAtMs) time = { value: formatLeft(msLeft), note: `ends ${dateTimeText(v.expiresAtMs)}`, left: msLeft / Math.max(1, v.expiresAtMs! - v.activatedAtMs) };
  // Counted only while online: how much is gone is on its details page.
  else if (pkg) time = { value: formatLeft(givenMs(v, pkg)), note: v.activatedAtMs ? ((v.countFrom ?? pkg.countFrom) === "usage" ? "given, counts while online" : "given") : added(formatLeft((v.extraSeconds ?? 0) * 1000), v.extraSeconds), left: v.activatedAtMs ? null : 1 };
  else time = { value: "—", left: null };
  const data: Meter = bytesCap === null
    ? { value: "No data limit", note: bytesUsed ? `${formatBytes(bytesUsed)} used` : undefined, left: null }
    : { value: formatBytes(bytesLeft), note: bytesUsed ? `of ${formatBytes(bytesCap)}` : added(formatBytes(v.extraBytes), v.extraBytes), left: bytesLeft! / bytesCap };
  // Extended or renewed since it was made: the last time says how much and when, the details page has them all.
  const last = (v.status === "Available" ? [] : v.changes ?? []).filter((c) => c.kind !== "package").at(-1);
  if (last) {
    const amount = last.kind === "renew" ? "" : last.kind === "data" ? ` ${formatBytes(last.bytes)}` : last.seconds ? ` ${formatLeft(last.seconds * 1000)}` : "";
    (last.kind === "data" ? data : time).added = `${changeName(last.kind, last.auto)}${amount}, ${dayText(last.at)}`;
  }
  return { time, data };
}

/** What may be added to this voucher (the server checks it again). */
export function useMayAdd(v: Voucher): { time: boolean; data: boolean; renew: boolean } {
  const { packages, currentAgent } = useDashboard();
  const pkg = packages.find((p) => p.name === v.packageName);
  const unused = v.status === "Available";
  // Only the owner changes one nobody has used; one that expired before anyone used it has nothing to add to.
  const may = !!pkg && (unused ? currentAgent.isDefault : !!v.activatedAtMs || v.status === "Used");
  const parts = voucherParts(v, pkg);
  return { time: may && parts.time, data: may && parts.data, renew: may && !unused && !!v.activatedAtMs && isUsedUp(v) };
}

export function MeterView({ meter, name, large = false }: { meter: Meter; name: string; large?: boolean }) {
  const low = meter.left !== null && meter.left <= 0.15;
  return (
    <div className="min-w-0 flex-1">
      <p className={`whitespace-nowrap font-bold text-ink ${large ? "text-2xl leading-tight" : "text-sm"}`}>{meter.value}</p>
      {meter.left !== null && (
        <div role="img" aria-label={`${name}: ${Math.round(meter.left * 100)}% left`} className={`mt-1 overflow-hidden rounded-full bg-line ${large ? "my-2 h-2.5" : "h-1.5"}`}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, meter.left * 100))}%`, background: low ? VOUCHER_COLOR.finished : VOUCHER_COLOR.available }} />
        </div>
      )}
      {meter.note && <p className={`mt-0.5 text-muted ${large ? "text-sm" : "whitespace-nowrap text-[11px]"}`}>{meter.note}</p>}
      {meter.added && <p className={`mt-0.5 font-semibold text-ink-2 ${large ? "text-sm" : "text-[11px]"}`} data-testid="meter-added">{meter.added}</p>}
    </div>
  );
}

/** In minutes. */
const TIMES: [string, number][] = [["30 minutes", 30], ["1 hour", 60], ["3 hours", 180], ["1 day", 1440], ["7 days", 7 * 1440], ["30 days", 30 * 1440]];
const SIZES: [string, number][] = [["500 MB", 0.5], ["1 GB", 1], ["2 GB", 2], ["5 GB", 5], ["10 GB", 10], ["20 GB", 20]];

/** Extend one voucher or many, or add data: ready amounts, or any other (days, hours and minutes together). For one it says what it comes to. */
export function AddDialog({ part, vouchers, onClose, onDone }: { part: Part; vouchers: Voucher[]; onClose: () => void; onDone?: () => void }) {
  const { vouchersAction, packages } = useDashboard();
  const [amount, setAmount] = useState("1");
  const [length, setLength] = useState<Length>({ ...NO_LENGTH, hours: "1" });
  const [openedAt] = useState(() => Date.now());
  const n = Number(amount);
  const typed = minutesOf(length), minutes = typed ?? 0;
  const ready = part === "data" ? n > 0 && n <= 10_000 : typed !== null;
  const word = part === "data" ? "Add data" : "Extend";
  const one = vouchers.length === 1 ? vouchers[0] : null;

  function outcome(): string | null {
    if (!one || !ready) return null;
    const pkg = packages.find((p) => p.name === one.packageName);
    if (part === "data") {
      const { bytesLeft } = voucherLeft(one, pkg);
      return bytesLeft === null ? null : `${formatBytes(bytesLeft + packageDataBytes(n, "GB"))} left after this`;
    }
    if (one.activatedAtMs && one.expiresAtMs) return `Ends ${dateTimeText(Math.max(openedAt, one.expiresAtMs) + minutes * 60_000)}`;
    return !one.activatedAtMs && pkg ? `${formatLeft(givenMs(one, pkg) + minutes * 60_000)} in total, from the first sign-in` : null;
  }
  const now = one ? voucherMeters(one, packages.find((p) => p.name === one.packageName), openedAt)[part] : null;
  const after = outcome();
  const chip = (on: boolean) => `h-10 rounded-lg border text-sm font-semibold ${on ? "border-focus bg-tint text-ink" : "border-line text-ink-2 hover:bg-soft"}`;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    // Closes at once; the message says when it is done, or why it did not work.
    onClose();
    onDone?.();
    void vouchersAction(vouchers.map((v) => v.code), part === "data" ? "topup" : "extend", part === "data" ? { gb: n } : { minutes });
  }
  return (
    <Dialog title={`${word}${part === "data" ? " to" : ""} ${one ? one.code : `${vouchers.length} vouchers`}`} onClose={onClose}>
      <form onSubmit={save}>
        <div className="grid grid-cols-3 gap-2" data-testid="add-ready">
          {part === "data"
            ? SIZES.map(([label, gb]) => <button key={label} type="button" aria-pressed={n === gb} onClick={() => setAmount(String(gb))} className={chip(n === gb)}>{label}</button>)
            : TIMES.map(([label, value]) => <button key={label} type="button" aria-pressed={minutes === value} onClick={() => setLength(lengthOf(value))} className={chip(minutes === value)}>{label}</button>)}
        </div>
        {part === "time" ? <div className="mt-3"><LengthFields value={length} onChange={setLength} /></div> : <div className="mt-3 flex items-center gap-2">
          <span className="shrink-0 text-sm text-muted">Or type it</span>
          <input type="number" min={0.1} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="How much" data-testid="add-amount" className={FIELD} />
          <span className="px-2 text-sm font-semibold text-ink-2">GB</span>
        </div>}
        {now && (
          <p className="mt-4 rounded-lg bg-soft px-3 py-2.5 text-sm text-ink-2" data-testid="add-result">
            Now: {now.value}{now.value === "Ended" || !one?.activatedAtMs || now.left === null ? "" : " left"}{after && <b className="block text-ink">{after}</b>}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={!ready} data-testid="add-save" className={MAIN}>{word}</button>
        </div>
      </form>
    </Dialog>
  );
}
