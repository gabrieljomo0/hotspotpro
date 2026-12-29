"use client";

// A report that is one A4 sheet, whatever is on it: when it is longer than the paper it is made smaller until it fits.
// Shown first as it will print, then printed or saved as a PDF.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Download, Printer, X } from "lucide-react";
import { useDashboard } from "../context/DashboardContext";
import { A4_H, A4_PAGE, A4_W, PrintArea, savePrintArea } from "./printArea";

export type Sheet = { key: string; body: ReactNode };
const INK: CSSProperties = { fontFamily: "Arial, Helvetica, sans-serif", color: "#111", fontSize: "11px", lineHeight: 1.3 };

export function OneSheets({ title, name, sheets, onClose }: { title: string; /** Of the file. */ name: string; /** Undefined while loading. */ sheets: Sheet[] | string | undefined; onClose: () => void }) {
  const { showToast } = useDashboard();
  const [saving, setSaving] = useState(false);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const ruler = useRef<HTMLDivElement>(null);
  const ready = Array.isArray(sheets) ? sheets : null;

  useEffect(() => {
    const box = ruler.current;
    if (!box) return;
    const watch = new ResizeObserver(() => {
      const next: Record<string, number> = {};
      const full = (A4_H * 96) / 25.4;
      for (const node of box.children) {
        const h = (node as HTMLElement).offsetHeight;
        next[(node as HTMLElement).dataset.key ?? ""] = h > full ? Math.floor((full / h) * 0.985 * 1000) / 1000 : 1;
      }
      setSizes((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pages = (ready ?? []).map((s, i) => {
    const zoom = sizes[s.key] ?? 1;
    return (
      <div key={s.key} className="voucher-page" data-testid="one-sheet" style={{ width: `${A4_W}mm`, maxHeight: `${A4_H}mm`, overflow: "hidden", breakInside: "avoid", breakAfter: i < ready!.length - 1 ? "page" : "auto", marginBottom: i < ready!.length - 1 ? "8mm" : 0 }}>
        <div style={{ ...INK, zoom, width: `${A4_W / zoom}mm` }}>{s.body}</div>
      </div>
    );
  });

  async function download() {
    setSaving(true);
    const ok = await savePrintArea(name, A4_PAGE);
    setSaving(false);
    if (ok) return;
    showToast("This browser cannot make the file by itself. In the print window, choose Save as PDF.");
    window.print();
  }

  const button = "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm disabled:opacity-50";
  return createPortal(
    <>
      <PrintArea>{pages}</PrintArea>
      <div ref={ruler} aria-hidden="true" className="print:hidden" style={{ position: "fixed", left: "-10000px", top: 0, visibility: "hidden" }}>
        {ready?.map((s) => <div key={s.key} data-key={s.key} style={{ ...INK, width: `${A4_W}mm`, display: "flow-root" }}>{s.body}</div>)}
      </div>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 print:hidden md:p-6" role="dialog" aria-modal="true" aria-label={title} data-testid="sheet-preview">
        <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <p className="min-w-0 break-words text-lg font-black text-ink">{title}</p>
            <div className="flex items-center gap-2">
              <button type="button" disabled={!ready || saving} onClick={() => void download()} data-testid="sheet-download" className={`${button} border border-line font-semibold text-ink-2 hover:bg-soft`}><Download size={15} /> {saving ? "Making the PDF…" : "Download PDF"}</button>
              <button type="button" disabled={!ready} onClick={() => window.print()} data-testid="sheet-print" className={`${button} bg-primary font-bold text-on-primary hover:bg-primary-hover`}><Printer size={15} /> Print</button>
              <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-muted hover:bg-soft"><X size={18} /></button>
            </div>
          </div>
          <div className="flex-1 overflow-auto bg-soft p-4 md:p-6">
            {ready ? <div className="mx-auto w-max rounded-lg bg-white p-[6mm] shadow-sm">{pages}</div> : <p className="py-10 text-center text-sm text-muted">{typeof sheets === "string" ? sheets : "Loading…"}</p>}
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

// ---- the parts such a sheet is made of ----

export function SheetTop({ over, title, right }: { over?: string; title: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "6mm", borderBottom: "0.5mm solid #111", paddingBottom: "2mm", marginBottom: "3mm" }}>
      <div style={{ minWidth: 0 }}>
        {over && <p style={{ margin: 0, color: "#555" }}>{over}</p>}
        <p style={{ margin: 0, fontSize: "20px", lineHeight: 1.2, fontWeight: 700, overflowWrap: "anywhere" }}>{title}</p>
      </div>
      <p style={{ margin: 0, textAlign: "right", color: "#555", whiteSpace: "nowrap" }}>{right}</p>
    </div>
  );
}

export function SheetFigures({ items }: { items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(items.length, 4)}, 1fr)`, gap: "2.5mm", marginBottom: "3.5mm" }}>
      {items.map((f) => (
        <div key={f.label} style={{ border: "0.25mm solid #888", borderRadius: "1.5mm", padding: "2mm 3mm" }}>
          <p style={{ margin: 0, fontSize: "10px", color: "#555" }}>{f.label}</p>
          <p style={{ margin: 0, fontSize: "16px", lineHeight: 1.25, fontWeight: 700, overflowWrap: "anywhere" }}>{f.value}</p>
          {f.note && <p style={{ margin: 0, fontSize: "10px", color: "#555" }}>{f.note}</p>}
        </div>
      ))}
    </div>
  );
}

export function SheetPart({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: "3.5mm" }}>
      <p style={{ margin: "0 0 1mm", fontSize: "13px", fontWeight: 700 }}>{title}{note && <span style={{ fontWeight: 400, fontSize: "10.5px", color: "#555" }}> · {note}</span>}</p>
      {children}
    </div>
  );
}

export function SheetTable({ heads, rows, right = [] }: { heads: string[]; rows: ReactNode[][]; /** Columns with figures. */ right?: number[] }) {
  const cell = (i: number): CSSProperties => ({ borderBottom: "0.2mm solid #ccc", padding: "0.8mm 2mm 0.8mm 0", textAlign: right.includes(i) ? "right" : "left", verticalAlign: "top", overflowWrap: "anywhere" });
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10.5px" }}>
      <thead><tr>{heads.map((h, i) => <th key={h} style={{ ...cell(i), color: "#555", fontWeight: 700 }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, k) => <tr key={k}>{r.map((v, i) => <td key={i} style={cell(i)}>{v}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Used, lost and left out of what was given: the figures and one bar. */
export function SheetShare({ name, given, parts, text }: { name: string; given: number; parts: { label: string; value: number; color: string }[]; text: (n: number) => string }) {
  const exact: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <p style={{ margin: 0 }}><b>{name}</b> given {text(given)}</p>
      <div style={{ ...exact, display: "flex", height: "2.5mm", background: "#ddd", margin: "1mm 0", overflow: "hidden" }}>
        {parts.filter((p) => p.value > 0 && p.label !== "Left").map((p) => <div key={p.label} style={{ ...exact, width: `${given > 0 ? Math.min(100, (p.value / given) * 100) : 0}%`, background: p.color }} />)}
      </div>
      <p style={{ margin: 0 }}>{parts.map((p, i) => <span key={p.label}>{i > 0 && " · "}{p.label} <b>{text(p.value)}</b></span>)}</p>
    </div>
  );
}
