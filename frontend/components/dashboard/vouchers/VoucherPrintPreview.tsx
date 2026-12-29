"use client";

// The ONE way vouchers are printed anywhere on the site (admin batch page, agent batch page, agent
// voucher list, Reprint unsold vouchers). Before anything prints, this preview opens: pick a card
// design, see every voucher exactly as it will print, numbered 1, 2, 3 … in order, then Print (or
// "Save as PDF" in the browser's print window). The paper is chosen too: an A4 sheet (as many as fit,
// or bigger cards), or a small receipt printer (Xprinter and the like, 80 mm
// or 58 mm rolls). How many columns and rows go on each sheet or slip can be picked for every paper.

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Download, Pencil, Printer, X } from "lucide-react";

import { PRINT_DESIGNS, VoucherCardPreview, normalizeDesign, type PrintDesignId } from "./VoucherCardPreview";
import { usePrintInfo } from "./usePrintInfo";
import { VOUCHER_NAMES } from "./voucherNames";
import { useDashboard } from "../context/DashboardContext";
import type { VoucherName } from "../shared/types";
import { madeByAgent } from "../agents/agentOwns";
import { A4_CSS, A4_PAGE, PrintArea, savePrintArea, type PageSize } from "./printArea";
import { pageCount, ROLL_MARGIN_MM, sheetLayout, useBatchLines, VoucherSheet, type PrintGrid, type PrintPaper, type PrintVoucher, type SheetDesign } from "./printSheets";
import { RenameBatch } from "./RenameBatch";

export type { PrintVoucher } from "./printSheets";

const PRINT_PAPERS: { id: PrintPaper; label: string }[] = [
  { id: "a4", label: "A4, most vouchers" },
  { id: "a4-big", label: "A4, bigger vouchers" },
  { id: "roll80", label: "Receipt printer 80 mm" },
  { id: "roll58", label: "Receipt printer 58 mm" },
];
const PAPER_KEY = "hotspotpro:print-paper";
const GRID_KEY = "hotspotpro:print-grid-2";
/** The custom name typed last in this browser, for each business. */
const OWN_KEY = "hotspotpro:print-own-name:";
/** Smaller than this, a printed code is hard to read. */
const SMALL_PT = 6;
/** The columns and rows picked before in this browser, for each paper and design. */
function savedGrids(): Record<string, PrintGrid> {
  try {
    const all = JSON.parse(localStorage.getItem(GRID_KEY) ?? "{}") as Record<string, PrintGrid> | null;
    const whole = (n: unknown, most: number) => (Number.isInteger(n) && (n as number) > 0 && (n as number) <= most ? (n as number) : undefined);
    return Object.fromEntries(Object.entries(all ?? {}).map(([k, g]) => [k, { cols: whole(g?.cols, 10), rows: whole(g?.rows, 60) }]));
  } catch {
    return {};
  }
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const isPaper = (v: string | null): v is PrintPaper => v === "a4" || v === "a4-big" || v === "roll80" || v === "roll58";

/** The paper picked last time in this browser (A4 until one is chosen). */
function savedPaper(): PrintPaper {
  try {
    const v = localStorage.getItem(PAPER_KEY);
    return isPaper(v) ? v : "a4";
  } catch {
    return "a4";
  }
}

const CONTROL = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink";

/** One choice: what it is in small letters, and the box to pick it in below. */
function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block min-w-0 ${wide ? "col-span-2 md:flex-1" : "md:w-36"}`}>
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

/** Columns or rows: worked out by itself, or a number. */
function Count({ label, value, most, auto, onChange, testId }: { label: string; value?: number; most: number; /** What it comes to by itself. */ auto: number; onChange: (n?: number) => void; testId: string }) {
  return (
    <Field label={label}>
      <select data-testid={testId} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)} className={CONTROL}>
        <option value="">Automatic ({auto})</option>
        {upTo(most).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </Field>
  );
}

const PX = 96 / 25.4;
/** A design as a small picture of the voucher itself. */
function DesignTile({ id, name, hint, on, onClick, sample }: { id: SheetDesign; name: string; hint: string; on: boolean; onClick: () => void; sample: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} data-testid={`print-design-${id}`} className={`w-36 shrink-0 rounded-xl border-2 p-1.5 text-left ${on ? "border-focus bg-soft" : "border-line bg-surface hover:bg-soft"}`}>
      <span aria-hidden="true" className="pointer-events-none flex h-16 items-center justify-center overflow-hidden rounded-lg bg-white">{sample}</span>
      <span className="mt-1.5 flex items-center justify-between gap-1 px-1 text-sm font-bold text-ink">{name}{on && <Check size={15} />}</span>
      <span className="block truncate px-1 text-xs text-muted">{hint}</span>
    </button>
  );
}

const LINED_SAMPLE = (
  <span className="grid w-28 grid-cols-[1rem_1fr_1fr] border-l border-t border-neutral-400 text-[7px] leading-[11px] text-neutral-800">
    {["No.", "Code", "Price", "1", "", "", "2", "", "", "3", "", ""].map((t, i) => <span key={i} className={`h-[12px] border-b border-r border-neutral-400 px-0.5 ${i < 3 ? "bg-neutral-200 font-bold" : ""}`}>{t}</span>)}
  </span>
);

export function VoucherPrintPreview({
  items: given,
  initialDesign = "minimal-frame",
  title = "Print vouchers",
  onDesignChange,
  onPrinted,
  onClose,
  printNow = false,
  downloadNow = false,
  wholeBatches = false,
}: {
  /** Whole batches: they print one after the other, not mixed (this can be changed). */
  wholeBatches?: boolean;
  /** Skip the preview window: save the PDF straight away, then close. */
  downloadNow?: boolean;
  /** Skip the preview window: print straight away, then close. */
  printNow?: boolean;
  items: PrintVoucher[];
  initialDesign?: PrintDesignId | string;
  title?: string;
  /** Called when the design is changed (e.g. to remember it on the batch). */
  onDesignChange?: (design: PrintDesignId) => void;
  /** Called after the print window was opened. */
  onPrinted?: (count: number) => void;
  onClose: () => void;
}) {
  const [design, setDesign] = useState<SheetDesign>(normalizeDesign(initialDesign));
  const [apart, setApart] = useState(wholeBatches);
  const [summary, setSummary] = useState(given.length > 1);
  const [saving, setSaving] = useState("");
  const [mounted, setMounted] = useState(false);
  const [paper, setPaper] = useState<PrintPaper>("a4");
  const [grids, setGrids] = useState<Record<string, PrintGrid>>({});
  const info = usePrintInfo();
  const known = !!info;
  // What the login page asks for is what is printed: one code, or a username and password.
  const items = info ? given.map((v) => ({ ...v, password: info.passwordOf(v.code, v.password) })) : given;
  // Which name is on them: what the owner set, or another one for this print.
  const [picked, setPicked] = useState<VoucherName | null>(null);
  const [typed, setTyped] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- portals need the browser's document
    setMounted(true);
    setGrids(savedGrids());
    const last = savedPaper();
    setPaper(downloadNow && last !== "a4-big" ? "a4" : last);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, downloadNow]);

  function choose(id: SheetDesign) {
    setDesign(id);
    if (id !== "lined") onDesignChange?.(id);
  }

  function choosePaper(id: PrintPaper) {
    setPaper(id);
    try {
      localStorage.setItem(PAPER_KEY, id);
    } catch {
      // private window: the choice just isn't remembered
    }
  }

  const { voucherBatches, currentAgent, showToast } = useDashboard();
  const batches = useBatchLines(items);
  const [naming, setNaming] = useState(false);
  // One batch: its name can still be changed before it is printed.
  const only = batches.length === 1 ? voucherBatches.find((b) => b.id === batches[0].id) : undefined;
  const mayName = !!only && (currentAgent.isDefault || madeByAgent(only, currentAgent.id));
  // The ruled sheet is for A4.
  const onPaper: PrintPaper = design === "lined" && paper !== "a4-big" ? "a4" : paper;
  const several = batches.length > 1;
  const gridKey = `${onPaper}:${design}`;
  const grid = grids[gridKey] ?? {};
  const layoutOf = (g: PrintGrid) => sheetLayout(items, batches, design, onPaper, apart && several, g);
  const layout = layoutOf(grid);
  const roll = layout.roll;
  function chooseGrid(next: PrintGrid) {
    const all = { ...grids, [gridKey]: next };
    setGrids(all);
    try {
      localStorage.setItem(GRID_KEY, JSON.stringify(all));
    } catch {
      // private window: the choice just isn't remembered
    }
  }
  const page: PageSize = roll ? { width: roll.paper, height: layout.slipMm, marginX: (roll.paper - roll.print) / 2, marginY: ROLL_MARGIN_MM } : A4_PAGE;
  const pageCss = roll ? `@page { size: ${page.width}mm ${page.height}mm; margin: ${page.marginY}mm ${page.marginX}mm; }` : A4_CSS;
  const pages = pageCount(batches, design, onPaper, apart && several, summary, grid);

  async function download() {
    setSaving("Making the PDF…");
    const name = only ? `Vouchers ${only.reference}` : several ? `Vouchers ${batches.length} batches` : "Vouchers";
    const ok = await savePrintArea(name, page, (n, of) => setSaving(`Page ${n} of ${of}…`));
    setSaving("");
    if (ok) return true;
    showToast("This browser cannot make the file by itself. In the print window, choose Save as PDF.");
    window.print();
    return false;
  }

  function print() {
    window.print();
    onPrinted?.(items.length);
  }

  // "Print" (without preview): open the print window as soon as the sheet is on the page.
  useEffect(() => {
    if (!(printNow || downloadNow) || !mounted || !known) return;
    const t = setTimeout(() => {
      if (downloadNow) { void download().then(onClose); return; }
      print();
      onClose();
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printNow, downloadNow, mounted, known]);

  if (!mounted || !info) return null;
  const nameOn = picked ?? info.use;
  // The custom name: typed here, else typed here before, else the one in Settings.
  let before = "";
  try { before = localStorage.getItem(OWN_KEY + info.id) ?? ""; } catch { /* private window */ }
  const ownName = typed ?? (before || info.own);
  function typeOwn(name: string) {
    setTyped(name);
    try { localStorage.setItem(OWN_KEY + info!.id, name.trim()); } catch { /* private window: just not remembered */ }
  }
  const markOf = (code: string) => info.markOf(code, nameOn, ownName);
  const said = (use: VoucherName) => { const names = new Set(items.map((v) => info.markOf(v.code, use, ownName).businessName)); return names.size === 1 ? [...names][0] : names.size ? "Each its own" : ""; };
  const noAddress = items.length > 0 && items.some((v) => !markOf(v.code).address);

  return createPortal(
    <>
      <PrintArea pageCss={pageCss}>
        <VoucherSheet items={items} design={design} markOf={markOf} paper={onPaper} apart={apart && several} summary={summary} grid={grid} />
      </PrintArea>

      {downloadNow && (
        <div role="status" data-testid="print-saving" className="fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary shadow-lg print:hidden">{saving || "Making the PDF…"}</div>
      )}

      {naming && only && <RenameBatch batch={only} onClose={() => setNaming(false)} />}

      {/* The preview window (never printed). */}
      {!printNow && !downloadNow && (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 print:hidden md:p-6" role="dialog" aria-modal="true" aria-label={title} data-testid="print-preview">
        <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="text-lg font-black text-ink">{title}</p>
              <p className="text-sm text-muted" data-testid="print-preview-count">
                {items.length} voucher{items.length === 1 ? "" : "s"}{several ? ` in ${batches.length} batches` : ""},{" "}
                {roll ? `${layout.perPage === 1 ? "one" : layout.perPage} on each slip of ${roll.paper} mm receipt paper` : `${pages} A4 page${pages === 1 ? "" : "s"}, ${layout.perPage} on a full one`}. This is exactly how they will print.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mayName && (
                <button type="button" onClick={() => setNaming(true)} data-testid="print-rename" className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
                  <Pencil size={15} /> Edit batch name
                </button>
              )}
              <button type="button" onClick={() => void download()} disabled={items.length === 0 || !!saving} data-testid="print-download" className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-50">
                <Download size={15} /> {saving || "Download PDF"}
              </button>
              <button
                type="button"
                onClick={print}
                disabled={items.length === 0}
                data-testid="print-preview-go"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
              >
                <Printer size={15} /> Print
              </button>
              <button type="button" onClick={onClose} aria-label="Close preview" className="rounded-lg p-2 text-muted hover:bg-soft">
                <X size={18} />
              </button>
            </div>
          </div>

          {/* On a phone the choices scroll away with the sheet; on a wide screen they stay on top. */}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:overflow-hidden">
          <div className="flex shrink-0 gap-2 overflow-x-auto px-5 pt-4" role="group" aria-label="Design" data-testid="print-designs">
            {PRINT_DESIGNS.map((d) => (
              <DesignTile key={d.id} id={d.id} name={d.name} hint={d.tag} on={design === d.id} onClick={() => choose(d.id)}
                sample={items[0] && <span style={{ zoom: Math.min(124 / (d.widthMm * PX), 58 / (d.heightMm * PX)) }}><VoucherCardPreview design={d.id} code={items[0].code} password={items[0].password} packageName={items[0].packageName} price={items[0].price} {...markOf(items[0].code)} watermark={false} /></span>} />
            ))}
            <DesignTile id="lined" name="Exercise book" hint="Lines and columns" on={design === "lined"} onClick={() => choose("lined")} sample={LINED_SAMPLE} />
          </div>

          <div className="grid shrink-0 grid-cols-2 items-end gap-3 border-b border-line px-5 py-4 md:flex" data-testid="print-options">
            <Field label="Name on them" wide>
              <select data-testid="print-name" value={nameOn} onChange={(e) => setPicked(e.target.value as VoucherName)} className={CONTROL}>
                {VOUCHER_NAMES.filter((n) => n.id !== "site" || info.sites || nameOn === "site").map((n) => <option key={n.id} value={n.id}>{n.label}{(n.id !== "own" || ownName.trim()) && said(n.id) ? `: ${said(n.id)}` : ""}</option>)}
              </select>
            </Field>
            {nameOn === "own" && (
              <Field label="Your custom name" wide>
                <input data-testid="print-own-name" value={ownName} onChange={(e) => typeOwn(e.target.value)} maxLength={48} placeholder="Type the name to print" autoFocus={!ownName} className={CONTROL} />
              </Field>
            )}
            <Field label="Paper" wide>
              <select data-testid="print-paper" value={onPaper} onChange={(e) => choosePaper(e.target.value as PrintPaper)} className={CONTROL}>
                {PRINT_PAPERS.filter((pp) => design !== "lined" || pp.id.startsWith("a4")).map((pp) => <option key={pp.id} value={pp.id}>{pp.label}</option>)}
              </select>
            </Field>
            <Count label="Columns" testId="print-cols" value={grid.cols} most={onPaper === "roll80" ? 4 : onPaper === "roll58" ? 3 : 8} auto={layoutOf({ rows: grid.rows }).cols} onChange={(cols) => chooseGrid({ ...grid, cols })} />
            <Count label="Rows" testId="print-rows" value={grid.rows} most={roll ? 10 : design === "lined" ? 60 : 30} auto={layoutOf({ cols: grid.cols }).rows} onChange={(rows) => chooseGrid({ ...grid, rows })} />
            {several && (
              <Field label="Batches" wide>
                <select data-testid="print-batches" value={apart ? "apart" : "together"} onChange={(e) => setApart(e.target.value === "apart")} className={CONTROL}>
                  <option value="apart">One after the other</option>
                  <option value="together">All together</option>
                </select>
              </Field>
            )}
            {items.length > 1 && (
              <label className="col-span-2 inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-line px-3 text-sm font-semibold text-ink">
                <input type="checkbox" data-testid="print-summary-on" checked={summary} onChange={(e) => setSummary(e.target.checked)} className="h-4 w-4" /> Summary page
              </label>
            )}
          </div>

          {(roll || layout.codePt < SMALL_PT || noAddress) && (
            <div className="shrink-0 space-y-1 border-b border-line px-5 py-2.5 text-xs text-muted">
              {layout.codePt < SMALL_PT && <p className="font-semibold text-red-600" data-testid="print-small">The codes will be very small and hard to read{design === "qr-code" ? " or scan" : ""}. Pick fewer columns or rows{design === "wide-ticket" || design === "receipt" ? ", or the Minimal design" : ""}.</p>}
              {roll && <p>In the print window pick the receipt printer and set its paper to the {roll.paper} mm roll.</p>}
              {noAddress && <p data-testid="print-no-address">Some vouchers carry no login address, because their routers have different ones or none.</p>}
            </div>
          )}

          <div className="min-h-[60vh] flex-none overflow-x-auto bg-soft p-4 md:min-h-0 md:flex-1 md:overflow-auto md:p-6">
            {items.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No vouchers to print.</p>
            ) : (
              <div className={`mx-auto w-max ${roll ? "rounded-lg bg-white p-4 shadow-sm" : "paper-sheets"}`} data-testid="print-preview-sheet">
                <VoucherSheet items={items} design={design} markOf={markOf} paper={onPaper} apart={apart && several} summary={summary} grid={grid} />
              </div>
            )}
          </div>

          </div>
        </div>
      </div>
      )}
    </>,
    document.body,
  );
}
