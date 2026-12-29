"use client";

// The ONE way vouchers are printed anywhere on the site (admin batch page, agent batch page, agent
// voucher list, Reprint unsold vouchers). Before anything prints, this preview opens: pick a card
// design, see every voucher exactly as it will print, numbered 1, 2, 3 … in order, then Print (or
// "Save as PDF" in the browser's print window). The paper is chosen too: an A4 sheet (normal size,
// or smaller cards so more fit on a page), or a small receipt printer (Xprinter and the like, 80 mm
// or 58 mm rolls) where every voucher prints on its own slip, one under the other.

import { packageLimitText } from "../packages/duration";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Printer, X } from "lucide-react";

import { PRINT_DESIGNS, SHEET_GAP_MM, VoucherCardPreview, designSpec, normalizeDesign, type PrintDesignId } from "./VoucherCardPreview";
import { usePrintInfo, type PrintMark } from "./usePrintInfo";
import { useDashboard } from "../context/DashboardContext";
import { money } from "../shared/currency";
import { dayText } from "@/lib/dates";
import { madeByAgent } from "../agents/agentOwns";
import { RenameBatch } from "./RenameBatch";

/** The price on a voucher ("GH₵ 10", "10.00") as a number. */
const priceNumber = (price: string) => {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
/** Small line under each printed page: "Page 1 of 3 · 60 vouchers · GH₵ 600.00". */
const FOOTER_MM = 5;

/** Above the vouchers, one line a batch: its name, how many, the price of one, the total and the day it was made. */
const HEAD_LINE_MM = 5;
const HEAD_LINES = 4;
type BatchLine = { id: string | null; name: string; count: string; each: string; total: string; made: string };

function useBatchLines(items: PrintVoucher[]): BatchLine[] {
  const { vouchers, voucherBatches } = useDashboard();
  const batchOf = new Map(vouchers.map((v) => [v.code, v.batchId]));
  const groups = new Map<string | null, PrintVoucher[]>();
  for (const v of items) {
    const id = batchOf.get(v.code) ?? null;
    const list = groups.get(id);
    if (list) list.push(v);
    else groups.set(id, [v]);
  }
  return [...groups].map(([id, list]) => {
    const batch = id ? voucherBatches.find((b) => b.id === id) : undefined;
    const all = batch ? vouchers.filter((v) => v.batchId === id).length : 0;
    const prices = [...new Set(list.map((v) => priceNumber(v.price)))];
    const words = `voucher${(all || list.length) === 1 ? "" : "s"}`;
    return {
      id: batch?.id ?? null,
      name: batch?.reference || "No batch",
      count: all > list.length ? `${list.length} of ${all} ${words}` : `${list.length} ${words}`,
      each: prices.length === 1 ? `${money(prices[0])} each` : "Different prices",
      total: `Total ${money(list.reduce((sum, v) => sum + priceNumber(v.price), 0))}`,
      made: batch?.createdAtMs ? `Created ${dayText(batch.createdAtMs)}` : "",
    };
  });
}
/** More batches than fit: the rest on one line. */
const headLines = (lines: BatchLine[]) => Math.min(lines.length, HEAD_LINES);

function BatchHead({ lines }: { lines: BatchLine[] }) {
  const shown = lines.length > HEAD_LINES ? lines.slice(0, HEAD_LINES - 1) : lines;
  const line = { height: `${HEAD_LINE_MM}mm`, lineHeight: `${HEAD_LINE_MM}mm`, whiteSpace: "nowrap", overflow: "hidden", fontSize: "11px", color: "#111" } as const;
  return (
    <div data-testid="print-batch-head" style={{ width: `${A4_W}mm`, overflow: "hidden" }}>
      {shown.map((b) => <p key={b.id ?? "none"} style={{ ...line, margin: 0 }}><b>Batch: {b.name}</b> · {[b.count, b.each, b.total, b.made].filter(Boolean).join(" · ")}</p>)}
      {shown.length < lines.length && <p style={{ ...line, margin: 0 }}>and {lines.length - shown.length} more batches</p>}
    </div>
  );
}

export type PrintVoucher = { code: string; password: string | null; packageName: string; price: string };

const SHEET_ID = "voucher-print-sheet";

/** What the vouchers are printed on. */
export type PrintPaper = "a4" | "a4-more" | "roll80" | "roll58";
export const PRINT_PAPERS: { id: PrintPaper; label: string; hint: string }[] = [
  { id: "a4", label: "A4 sheet", hint: "Normal size" },
  { id: "a4-more", label: "A4, more per sheet", hint: "Smaller cards" },
  { id: "roll80", label: "Receipt printer 80 mm", hint: "One voucher per slip" },
  { id: "roll58", label: "Receipt printer 58 mm", hint: "One voucher per slip" },
];
const PAPER_KEY = "hotspotpro:print-paper";
const isPaper = (v: string | null): v is PrintPaper => v === "a4" || v === "a4-more" || v === "roll80" || v === "roll58";

/** A4 with 6 mm margins: 198 × 285 mm to print on. */
const A4_W = 198;
const A4_H = 285;
const MORE_SCALE = 0.75;
/** Receipt rolls: paper width and the width the printer head actually reaches. */
const ROLLS = { roll80: { paper: 80, print: 72 }, roll58: { paper: 58, print: 48 } } as const;
const ROLL_MARGIN_MM = 2;

/** How a design lays out on a paper: card scale, cards across, how many fit on one A4 page. */
export function paperLayout(design: PrintDesignId, paper: PrintPaper, lines = 1) {
  const spec = designSpec(design);
  if (paper === "roll80" || paper === "roll58") {
    const roll = ROLLS[paper];
    // Fill the printable width (a bigger code is easier to type), but never blow a small card up past 1.6×.
    const scale = Math.min(1.6, roll.print / spec.widthMm);
    return { scale, cols: 1, perPage: 1, roll, slipMm: Math.ceil(spec.heightMm * scale + ROLL_MARGIN_MM * 2 + 1) };
  }
  const scale = paper === "a4-more" ? MORE_SCALE : 1;
  const cols = paper === "a4-more" ? Math.max(1, Math.floor((A4_W / scale + SHEET_GAP_MM) / (spec.widthMm + SHEET_GAP_MM))) : spec.cols;
  // Room is kept at the bottom of each page for the small total line.
  const rows = Math.max(1, Math.floor(((A4_H - FOOTER_MM - lines * HEAD_LINE_MM) / scale + SHEET_GAP_MM) / (spec.heightMm + SHEET_GAP_MM)));
  return { scale, cols, perPage: cols * rows, roll: null, slipMm: 0 };
}

/** The paper picked last time in this browser (A4 until one is chosen). */
function savedPaper(): PrintPaper {
  try {
    const v = localStorage.getItem(PAPER_KEY);
    return isPaper(v) ? v : "a4";
  } catch {
    return "a4";
  }
}

/** The printed sheet: small cards, 5 across an A4 page, numbered 1, 2, 3 … (used by the preview and the print). */
export function VoucherSheet({ items, design, markOf, paper = "a4" }: { items: PrintVoucher[]; design: PrintDesignId; /** The business name and address of each voucher. */ markOf: (code: string) => PrintMark; paper?: PrintPaper }) {
  const { packages } = useDashboard();
  const validityOf = (name: string) => {
    const pkg = packages.find((p) => p.name === name);
    return pkg ? packageLimitText(pkg) : undefined;
  };
  const spec = designSpec(design);
  const batches = useBatchLines(items);
  const layout = paperLayout(design, paper, headLines(batches));
  const card = (v: PrintVoucher, index: number) => (
    <VoucherCardPreview
      key={v.code}
      design={design}
      number={index + 1}
      code={v.code}
      password={v.password}
      packageName={v.packageName}
      price={v.price}
      {...markOf(v.code)}
      validity={validityOf(v.packageName)}
    />
  );
  if (layout.roll) {
    // Receipt printer: one voucher per slip, each its own little page, so the printer feeds (or cuts) between them.
    return (
      <div style={{ width: `${layout.roll.print}mm` }} data-testid="print-roll">
        {/* First slip: the batches. */}
        <div className="voucher-slip" data-testid="print-batch-head" style={{ breakAfter: "page", breakInside: "avoid", padding: "0.5mm 0", fontSize: "11px", lineHeight: "14px", color: "#111" }}>
          {batches.length === 1 ? (
            <>
              <b style={{ display: "block", overflowWrap: "anywhere" }}>Batch: {batches[0].name}</b>
              {[batches[0].count, batches[0].each, batches[0].total, batches[0].made].filter(Boolean).map((t) => <span key={t} style={{ display: "block" }}>{t}</span>)}
            </>
          ) : (
            <>
              <b style={{ display: "block" }}>{batches.length} batches · {items.length} vouchers</b>
              <span style={{ display: "block" }}>Total {money(items.reduce((sum, v) => sum + priceNumber(v.price), 0))}</span>
            </>
          )}
        </div>
        {items.map((v, index) => (
          <div
            key={v.code}
            className="voucher-slip"
            style={{ display: "flex", justifyContent: "center", breakAfter: index < items.length - 1 ? "page" : "auto", breakInside: "avoid", padding: "0.5mm 0" }}
          >
            <div style={{ zoom: layout.scale }}>{card(v, index)}</div>
          </div>
        ))}
      </div>
    );
  }
  // A4: one block per page, each with its count and total amount in small print at the foot.
  const per = Math.max(1, layout.perPage);
  const pages = Array.from({ length: Math.ceil(items.length / per) }, (_, i) => items.slice(i * per, (i + 1) * per));
  return (
    <div style={{ width: "max-content" }}>
      {pages.map((page, p) => (
        <div key={p} className="voucher-page" style={{ breakAfter: p < pages.length - 1 ? "page" : "auto", breakInside: "avoid", marginBottom: p < pages.length - 1 ? "6mm" : 0 }}>
          <BatchHead lines={batches} />
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${layout.cols}, ${spec.widthMm}mm)`, gap: `${SHEET_GAP_MM}mm`, width: "max-content", zoom: layout.scale }}>
            {page.map((v, i) => card(v, p * per + i))}
          </div>
          <p data-testid="print-page-total" style={{ margin: "1.5mm 0 0", fontSize: "7px", lineHeight: "9px", color: "#555", textAlign: "right" }}>
            Page {p + 1} of {pages.length} · {page.length} voucher{page.length === 1 ? "" : "s"} · Total {money(page.reduce((sum, v) => sum + priceNumber(v.price), 0))}
          </p>
        </div>
      ))}
    </div>
  );
}


export function VoucherPrintPreview({
  items,
  initialDesign = "minimal-frame",
  title = "Print vouchers",
  onDesignChange,
  onPrinted,
  onClose,
  printNow = false,
}: {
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
  const [design, setDesign] = useState<PrintDesignId>(normalizeDesign(initialDesign));
  const [mounted, setMounted] = useState(false);
  const [paper, setPaper] = useState<PrintPaper>("a4");
  const markOf = usePrintInfo();
  const known = !!markOf;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- portals need the browser's document
    setMounted(true);
    setPaper(savedPaper());
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function choose(id: PrintDesignId) {
    setDesign(id);
    onDesignChange?.(id);
  }

  function choosePaper(id: PrintPaper) {
    setPaper(id);
    try {
      localStorage.setItem(PAPER_KEY, id);
    } catch {
      // private window: the choice just isn't remembered
    }
  }

  const { voucherBatches, currentAgent } = useDashboard();
  const batches = useBatchLines(items);
  const [naming, setNaming] = useState(false);
  // One batch: its name can still be changed before it is printed.
  const only = batches.length === 1 ? voucherBatches.find((b) => b.id === batches[0].id) : undefined;
  const mayName = !!only && (currentAgent.isDefault || madeByAgent(only, currentAgent.id));
  const layout = paperLayout(design, paper, headLines(batches));
  const pageCss = layout.roll
    ? `@page { size: ${layout.roll.paper}mm ${layout.slipMm}mm; margin: ${ROLL_MARGIN_MM}mm ${(layout.roll.paper - layout.roll.print) / 2}mm; }`
    : "@page { size: A4; margin: 6mm; }";

  function print() {
    window.print();
    onPrinted?.(items.length);
  }

  // "Print" (without preview): open the print window as soon as the sheet is on the page.
  useEffect(() => {
    if (!printNow || !mounted || !known) return;
    const t = setTimeout(() => {
      print();
      onClose();
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printNow, mounted, known]);

  if (!mounted || !markOf) return null;
  const noAddress = items.length > 0 && items.some((v) => !markOf(v.code).address);

  return createPortal(
    <>
      <style>{`
        @media screen { .voucher-slip + .voucher-slip { border-top: 1px dashed #bbb; } }
        @media print {
          body * { visibility: hidden; }
          #${SHEET_ID}, #${SHEET_ID} * { visibility: visible; }
          #${SHEET_ID} { position: absolute; left: 0; top: 0; }
          ${pageCss}
        }
      `}</style>

      {/* What actually prints. */}
      <div id={SHEET_ID} data-testid="print-area" className="hidden print:block">
        <VoucherSheet items={items} design={design} markOf={markOf} paper={paper} />
      </div>

      {naming && only && <RenameBatch batch={only} onClose={() => setNaming(false)} />}

      {/* The preview window (never printed). */}
      {!printNow && (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 print:hidden md:p-6" role="dialog" aria-modal="true" aria-label={title} data-testid="print-preview">
        <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="text-lg font-black text-ink">{title}</p>
              <p className="text-sm text-muted" data-testid="print-preview-count">
                {items.length} voucher{items.length === 1 ? "" : "s"}, numbered 1 to {items.length},{" "}
                {layout.roll
                  ? `one per slip on ${layout.roll.paper} mm receipt paper`
                  : `${layout.perPage} per A4 page (${Math.ceil(items.length / Math.max(1, layout.perPage))} page${Math.ceil(items.length / Math.max(1, layout.perPage)) === 1 ? "" : "s"})`}
                . This is exactly how they will print.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {mayName && (
                <button type="button" onClick={() => setNaming(true)} data-testid="print-rename" className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
                  <Pencil size={15} /> Edit batch name
                </button>
              )}
              <button
                type="button"
                onClick={print}
                disabled={items.length === 0}
                data-testid="print-preview-go-top"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
              >
                <Printer size={15} /> Print
              </button>
              <button type="button" onClick={onClose} aria-label="Close preview" className="rounded-lg p-2 text-muted hover:bg-soft">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-5 py-3">
            <span className="text-sm font-semibold text-ink">Card design:</span>
            {PRINT_DESIGNS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => choose(d.id)}
                data-testid={`print-design-${d.id}`}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${design === d.id ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink hover:bg-soft"}`}
              >
                {d.name} <span className="font-normal opacity-75">· {d.tags[1]}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-5 py-3" data-testid="print-paper">
            <span className="text-sm font-semibold text-ink">Paper:</span>
            {PRINT_PAPERS.map((pp) => (
              <button
                key={pp.id}
                type="button"
                onClick={() => choosePaper(pp.id)}
                data-testid={`print-paper-${pp.id}`}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${paper === pp.id ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink hover:bg-soft"}`}
              >
                {pp.label} <span className="font-normal opacity-75">· {pp.hint}</span>
              </button>
            ))}
            {layout.roll && (
              <span className="text-xs text-muted">In the print window pick the receipt printer and set its paper to the {layout.roll.paper} mm roll.</span>
            )}
          </div>

          <div className="flex-1 overflow-auto bg-soft p-4 md:p-6">
            {items.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No vouchers to print.</p>
            ) : (
              <div className="mx-auto w-max rounded-lg bg-white p-4 shadow-sm" data-testid="print-preview-sheet">
                <VoucherSheet items={items} design={design} markOf={markOf} paper={paper} />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
            <p className="text-xs text-muted">
              To keep a PDF, choose &quot;Save as PDF&quot; as the printer in the print window.
              {noAddress && <span data-testid="print-no-address"> Some vouchers carry no login address, because their routers have different ones or none.</span>}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft">
                Cancel
              </button>
              <button
                type="button"
                onClick={print}
                disabled={items.length === 0}
                data-testid="print-preview-go"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
              >
                <Printer size={16} /> Print {items.length} voucher{items.length === 1 ? "" : "s"}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
    </>,
    document.body,
  );
}
