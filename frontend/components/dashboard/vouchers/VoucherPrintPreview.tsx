"use client";

// The ONE way vouchers are printed anywhere on the site (admin batch page, agent batch page, agent
// voucher list, Reprint unsold vouchers). Before anything prints, this preview opens: pick a card
// design, see every voucher exactly as it will print, numbered 1, 2, 3 … in order, then Print (or
// "Save as PDF" in the browser's print window). The printed sheet is the same 4-across grid of
// cards everywhere.

import { packageLimitText } from "../packages/duration";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";

import { PRINT_DESIGNS, SHEET_GAP_MM, VoucherCardPreview, designSpec, normalizeDesign, type PrintDesignId } from "./VoucherCardPreview";
import { useDashboard } from "../context/DashboardContext";

export type PrintVoucher = { code: string; password: string | null; packageName: string; price: string };

const SHEET_ID = "voucher-print-sheet";

/** The printed sheet: small cards, 5 across an A4 page, numbered 1, 2, 3 … (used by the preview and the print). */
export function VoucherSheet({ items, design, businessName }: { items: PrintVoucher[]; design: PrintDesignId; businessName?: string }) {
  const { packages } = useDashboard();
  const validityOf = (name: string) => {
    const pkg = packages.find((p) => p.name === name);
    return pkg ? packageLimitText(pkg) : undefined;
  };
  const spec = designSpec(design);
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${spec.cols}, ${spec.widthMm}mm)`, gap: `${SHEET_GAP_MM}mm`, width: "max-content" }}>
      {items.map((v, index) => (
        <VoucherCardPreview
          key={v.code}
          design={design}
          number={index + 1}
          code={v.code}
          password={v.password}
          packageName={v.packageName}
          price={v.price}
          businessName={businessName}
          validity={validityOf(v.packageName)}
        />
      ))}
    </div>
  );
}

export function VoucherPrintPreview({
  items,
  businessName,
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
  businessName?: string;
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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- portals need the browser's document
    setMounted(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function choose(id: PrintDesignId) {
    setDesign(id);
    onDesignChange?.(id);
  }

  function print() {
    window.print();
    onPrinted?.(items.length);
  }

  // "Print" (without preview): open the print window as soon as the sheet is on the page.
  useEffect(() => {
    if (!printNow || !mounted) return;
    const t = setTimeout(() => {
      print();
      onClose();
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printNow, mounted]);

  if (!mounted) return null;

  return createPortal(
    <>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #${SHEET_ID}, #${SHEET_ID} * { visibility: visible; }
          #${SHEET_ID} { position: absolute; left: 0; top: 0; }
          @page { size: A4; margin: 6mm; }
        }
      `}</style>

      {/* What actually prints. */}
      <div id={SHEET_ID} data-testid="print-area" className="hidden print:block">
        <VoucherSheet items={items} design={design} businessName={businessName} />
      </div>

      {/* The preview window (never printed). */}
      {!printNow && (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 print:hidden md:p-6" role="dialog" aria-modal="true" aria-label={title} data-testid="print-preview">
        <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="text-lg font-black text-ink">{title}</p>
              <p className="text-sm text-muted" data-testid="print-preview-count">
                {items.length} voucher{items.length === 1 ? "" : "s"}, numbered 1 to {items.length}, {designSpec(design).tags[0]} on A4. This is exactly how they will print.
              </p>
            </div>
            <div className="flex items-center gap-2">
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

          <div className="flex-1 overflow-auto bg-soft p-4 md:p-6">
            {items.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No vouchers to print.</p>
            ) : (
              <div className="mx-auto w-max rounded-lg bg-white p-4 shadow-sm" data-testid="print-preview-sheet">
                <VoucherSheet items={items} design={design} businessName={businessName} />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
            <p className="text-xs text-muted">To keep a PDF, choose &quot;Save as PDF&quot; as the printer in the print window.</p>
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
