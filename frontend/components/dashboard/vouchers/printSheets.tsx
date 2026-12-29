"use client";

// What goes on the paper when vouchers are printed: the batch's facts in small print on top of every page, the vouchers
// (as cards, or as a ruled sheet with rows and columns), the count and amount of the page at its foot, and at the end one
// page that sums the batch up for whoever sells it. Several batches print one after the other, or all together.

import { useState, type CSSProperties, type ReactNode } from "react";
import { dateTimeText, dayText } from "@/lib/dates";
import { useDashboard } from "../context/DashboardContext";
import { packageGives, packageLimitText } from "../packages/duration";
import { money } from "../shared/currency";
import { A4_H, A4_W } from "./printArea";
import type { PrintMark } from "./usePrintInfo";
import { SHEET_GAP_MM, VoucherCardPreview, designSpec, type PrintDesignId } from "./VoucherCardPreview";
import { useHolderName } from "./voucherSide";

export type PrintVoucher = { code: string; password: string | null; packageName: string; price: string };
/** A card design, or the ruled sheet. */
export type SheetDesign = PrintDesignId | "lined";
/** What the vouchers are printed on. */
export type PrintPaper = "a4" | "a4-big" | "roll80" | "roll58";
/** How many columns and rows go on each sheet (or receipt slip). What is left out is worked out by itself. */
export type PrintGrid = { cols?: number; rows?: number };

/** The price on a voucher ("GH₵ 10", "10.00") as a number. */
const priceNumber = (price: string) => {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const sumOf = (list: PrintVoucher[]) => list.reduce((sum, v) => sum + priceNumber(v.price), 0);
const vouchersText = (n: number) => `${n.toLocaleString("en-GB")} voucher${n === 1 ? "" : "s"}`;

/** Small line under each printed page: "Page 1 of 3 · 60 vouchers · GH₵ 600.00". */
const FOOTER_MM = 5;
/** Above the vouchers, small lines about the batch. Two of them leave room for as many cards as before. */
const HEAD_LINE_MM = 3.5;
const HEAD_LINES = 4;
/** Cards are never blown up more than this. */
const MAX_SCALE = 2.5;
/** A line of text on a receipt slip. */
const SLIP_LINE_MM = 3.2;
/** An A4 sheet holds as many vouchers as fit, down to this size: a code is then still over 7 pt. */
const MIN_SCALE = 0.66;
/** Receipt rolls: paper width and the width the printer head actually reaches. */
const ROLLS = { roll80: { paper: 80, print: 72 }, roll58: { paper: 58, print: 48 } } as const;
export const ROLL_MARGIN_MM = 2;

export type BatchLine = {
  id: string | null; name: string; items: PrintVoucher[]; count: string; each: string; amount: number; total: string; made: string;
  packages: string; time: string; data: string; /** Both. */ allows: string; speed: string; devices: string; agent: string;
};

/** The vouchers by batch, with everything that is said about each. */
export function useBatchLines(items: PrintVoucher[]): BatchLine[] {
  const { vouchers, voucherBatches, packages } = useDashboard();
  const { holderOf } = useHolderName();
  const byCode = new Map(vouchers.map((v) => [v.code, v]));
  const groups = new Map<string | null, PrintVoucher[]>();
  for (const v of items) {
    const id = byCode.get(v.code)?.batchId ?? null;
    const list = groups.get(id);
    if (list) list.push(v);
    else groups.set(id, [v]);
  }
  return [...groups].map(([id, list]) => {
    const batch = id ? voucherBatches.find((b) => b.id === id) : undefined;
    const all = batch ? vouchers.filter((v) => v.batchId === id).length : 0;
    const prices = [...new Set(list.map((v) => priceNumber(v.price)))];
    const names = [...new Set(list.map((v) => v.packageName))];
    const pkgs = names.map((n) => packages.find((p) => p.name === n)).filter((p) => !!p);
    const same = (say: (p: (typeof pkgs)[number]) => string) => { const said = [...new Set(pkgs.map(say))]; return said.length === 1 ? said[0] : said.length ? "Different ones" : ""; };
    const amount = sumOf(list);
    const time = same((p) => packageGives(p).time), data = same((p) => packageGives(p).data);
    return {
      time, data,
      id: batch?.id ?? null,
      name: batch?.reference || "No batch",
      items: list,
      count: all > list.length ? `${list.length} of ${vouchersText(all)}` : vouchersText(list.length),
      each: batch?.isGiveaway ? "Free" : prices.length === 1 ? `${money(prices[0])} each` : "Different prices",
      amount,
      total: `Total ${money(amount)}`,
      made: batch?.createdAtMs ? `Made ${dayText(batch.createdAtMs)}` : "",
      packages: names.join(", "),
      allows: [...new Set([time, data && (data.startsWith("Unlimited") ? "Unlimited data" : data)])].filter(Boolean).join(" · "),
      speed: same((p) => (p.downloadMbps > 0 ? `${p.downloadMbps} Mbps` : "")),
      devices: same((p) => (p.devices > 0 ? String(p.devices) : "")),
      agent: holderOf(byCode.get(list[0].code)),
    };
  });
}

/** One run of pages: a batch on its own, or everything together. */
type Part = { lines: BatchLine[]; items: PrintVoucher[] };
const partsOf = (lines: BatchLine[], apart: boolean): Part[] =>
  apart ? lines.map((l) => ({ lines: [l], items: l.items })) : [{ lines, items: lines.flatMap((l) => l.items) }];
const headLines = (lines: BatchLine[]) => (lines.length === 1 ? 2 : Math.min(lines.length + 1, HEAD_LINES));

const small: CSSProperties = { height: `${HEAD_LINE_MM}mm`, lineHeight: `${HEAD_LINE_MM}mm`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: "9.5px", color: "#111", margin: 0 };

function PageHead({ part, printed, agentName = "" }: { part: Part; printed: string; agentName?: string }) {
  const { lines, items } = part;
  const one = lines.length === 1 ? lines[0] : null;
  const say = (...facts: string[]) => facts.filter(Boolean).join(" · ");
  const room = HEAD_LINES - 1;
  const shown = lines.length > room ? lines.slice(0, room - 1) : lines;
  return (
    <div data-testid="print-batch-head" style={{ width: `${A4_W}mm`, overflow: "hidden" }}>
      {one ? (
        <>
          <p style={small}><b>Batch: {one.name}</b> · {say(one.count, one.each, one.total)}</p>
          <p style={small}>{say(one.packages, one.allows, one.made, printed)}{agentName && <> · <b>Agent: {agentName}</b></>}</p>
        </>
      ) : (
        <>
          <p style={small}><b>{lines.length} batches</b> · {say(vouchersText(items.length), `Total ${money(sumOf(items))}`, printed)}{agentName && <> · <b>Agent: {agentName}</b></>}</p>
          {shown.map((b) => <p key={b.id ?? "none"} style={small}><b>{b.name}</b> · {say(b.count, b.each, b.total, b.packages, b.made)}</p>)}
          {shown.length < lines.length && <p style={small}>and {lines.length - shown.length} more batches</p>}
        </>
      )}
    </div>
  );
}

function PageFoot({ page, of, items }: { page: number; of: number; items: PrintVoucher[] }) {
  return (
    <p data-testid="print-page-total" style={{ width: `${A4_W}mm`, margin: "1.5mm 0 0", fontSize: "7px", lineHeight: "9px", color: "#555", textAlign: "right" }}>
      Page {page} of {of} · {vouchersText(items.length)} · Total {money(sumOf(items))}
    </p>
  );
}

/** The ruled sheet: how many columns fit, by the longest code, and how many rows go down a page. */
function linedLayout(items: PrintVoucher[], paper: PrintPaper, lines: number, grid: PrintGrid = {}) {
  const more = paper !== "a4-big";
  const room = A4_H - FOOTER_MM - lines * HEAD_LINE_MM - 2;
  const letters = (list: string[]) => Math.max(4, ...list.map((s) => s.length)) * 0.6 * 0.3528;
  const code = letters(items.map((v) => v.code));
  const password = items.some((v) => v.password) ? letters(items.map((v) => v.password ?? "")) : 0;
  const pads = password ? 6 : 3;
  const number = Math.max(7, String(items.length).length * 1.8 + 2.5);
  let price = Math.max(13, ...items.map((v) => money(priceNumber(v.price)).length * 1.75 + 2));
  let rowMm = more ? 5 : 7, pt = more ? 8.5 : 11;
  if (grid.rows) {
    rowMm = room / (grid.rows + 1);
    if (rowMm > 8) rowMm = (room - 8) / grid.rows; // the heading stays low
    pt = Math.min(16, rowMm * 1.6);
  }
  const cols = grid.cols ?? Math.max(1, Math.min(more ? 6 : 5, Math.floor(A4_W / ((code + password) * pt + pads + number + price))));
  const fits = () => (A4_W / cols - number - price - pads) / (code + password);
  // Many columns: the price of one is on top of the page, so its column makes room for the code.
  if (fits() < Math.min(pt, 7)) price = 0;
  pt = Math.max(3, Math.min(pt, fits()));
  const rows = grid.rows ?? Math.floor(room / rowMm) - 1;
  return { cols, rows, rowMm, pt, number, price, password, perPage: cols * rows, scale: 1, codePt: pt };
}

/** The size of the code on a card, before it is scaled. */
const CODE_PT: Record<PrintDesignId, number> = { "minimal-frame": 11, "dark-band": 11, "wide-ticket": 18, receipt: 13, "qr-code": 11 };

/** How a design lays out on a paper: card scale and size, cards across and down, how many on one page or slip. */
export function paperLayout(design: PrintDesignId, paper: PrintPaper, lines = 2, grid: PrintGrid = {}) {
  const spec = designSpec(design), gap = SHEET_GAP_MM;
  const roll = paper === "roll80" || paper === "roll58" ? ROLLS[paper] : null;
  const width = roll ? roll.print : A4_W;
  // Room is kept for the small lines on top and the total at the bottom of each page.
  const height = A4_H - FOOTER_MM - lines * HEAD_LINE_MM;
  const across = (n: number) => width / (n * spec.widthMm + (n - 1) * gap);
  const down = (n: number) => (height - 0.5) / (n * spec.heightMm + (n - 1) * gap);
  // Nothing picked: the most columns and rows that can still be read, filling the whole sheet.
  if (paper === "a4" && !grid.cols && !grid.rows) {
    const most = (room: number, one: number) => Math.max(1, Math.floor((room / MIN_SCALE + gap) / (one + gap)));
    grid = { cols: most(width, spec.widthMm), rows: most(height - 0.5, spec.heightMm) };
  }
  let scale: number, cols: number, rows: number;
  if (roll) {
    cols = grid.cols ?? 1;
    rows = grid.rows ?? 1;
    // Fill the printable width (a bigger code is easier to type), but never blow a small card up past 1.6×.
    scale = Math.min(1.6, across(cols));
  } else {
    scale = grid.cols || grid.rows
      ? Math.min(MAX_SCALE, across(grid.cols ?? 1), grid.rows ? down(grid.rows) : MAX_SCALE)
      : 1;
    cols = grid.cols ?? (grid.rows ? Math.max(1, Math.floor((width / scale + gap) / (spec.widthMm + gap))) : spec.cols);
    rows = grid.rows ?? Math.max(1, Math.floor((height / scale + gap) / (spec.heightMm + gap)));
  }
  // With a chosen number, every card grows to fill its place, so nothing of the sheet is wasted.
  const size = {
    widthMm: grid.cols && scale < 1.6 ? Math.max(spec.widthMm, (width / scale - (cols - 1) * gap) / cols - 0.01) : spec.widthMm,
    heightMm: !roll && grid.rows ? Math.max(spec.heightMm, ((height - 0.5) / scale - (rows - 1) * gap) / rows) : spec.heightMm,
  };
  const cardsMm = (rows * spec.heightMm + (rows - 1) * gap) * scale;
  // A slip is never too short for the few lines about the batch.
  const slipMm = roll ? Math.max(Math.ceil(cardsMm + ROLL_MARGIN_MM * 2 + 1), Math.ceil(4 * SLIP_LINE_MM + ROLL_MARGIN_MM * 2 + 1)) : 0;
  return { scale, cols, rows, size, perPage: cols * rows, roll, slipMm, codePt: CODE_PT[design] * scale };
}

/** What the picked paper, columns and rows come to, for the print window. */
export function sheetLayout(items: PrintVoucher[], lines: BatchLine[], design: SheetDesign, paper: PrintPaper, apart: boolean, grid: PrintGrid) {
  const head = headLines(apart ? lines.slice(0, 1) : lines);
  if (design !== "lined") return paperLayout(design, paper, head, grid);
  return { ...linedLayout(items, paper, head, grid), roll: null, slipMm: 0 };
}

const COMBINED_ROWS = 34;
const perPageOf = (part: Part, design: SheetDesign, paper: PrintPaper, grid: PrintGrid) =>
  Math.max(1, design === "lined" ? linedLayout(part.items, paper, headLines(part.lines), grid).perPage : paperLayout(design, paper, headLines(part.lines), grid).perPage);

/** How many sheets of A4 it takes. */
export function pageCount(lines: BatchLine[], design: SheetDesign, paper: PrintPaper, apart: boolean, summary: boolean, grid: PrintGrid = {}) {
  const parts = partsOf(lines, apart);
  const all = summary && parts.length > 1 ? Math.ceil(lines.length / COMBINED_ROWS) : 0;
  return all + parts.reduce((n, p) => n + Math.ceil(p.items.length / perPageOf(p, design, paper, grid)) + (summary ? (p.lines.length === 1 ? 1 : Math.ceil(p.lines.length / COMBINED_ROWS)) : 0), 0);
}

const RULE = "0.2mm solid #888";
function LinedPage({ items, from, layout }: { items: PrintVoucher[]; from: number; layout: ReturnType<typeof linedLayout> }) {
  const { cols, rows, rowMm, pt, number, price, password } = layout;
  const cell: CSSProperties = { height: `${rowMm}mm`, border: RULE, padding: "0 1mm", overflow: "hidden", whiteSpace: "nowrap", verticalAlign: "middle", lineHeight: 1 };
  const head: CSSProperties = { ...cell, height: `${Math.min(rowMm, 8)}mm`, fontSize: "7.5pt", fontWeight: 700, textAlign: "left", background: "#eee", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };
  const mono: CSSProperties = { ...cell, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: `${pt}pt`, fontWeight: 700 };
  const columns = Array.from({ length: cols }, (_, c) => items.slice(c * rows, (c + 1) * rows)).filter((c) => c.length);
  return (
    <div data-testid="print-lined" style={{ display: "flex", width: `${A4_W}mm`, marginTop: "1mm", color: "#111" }}>
      {columns.map((column, c) => (
        <table key={c} style={{ width: `${A4_W / cols}mm`, tableLayout: "fixed", borderCollapse: "collapse", alignSelf: "flex-start", fontFamily: "Arial, Helvetica, sans-serif" }}>
          <colgroup><col style={{ width: `${number}mm` }} /><col />{password > 0 && <col />}{price > 0 && <col style={{ width: `${price}mm` }} />}</colgroup>
          <thead><tr><th style={head}>No.</th><th style={head}>{password ? "Username" : "Code"}</th>{password > 0 && <th style={head}>Password</th>}{price > 0 && <th style={{ ...head, textAlign: "right" }}>Price</th>}</tr></thead>
          <tbody>
            {column.map((v, i) => (
              <tr key={v.code} data-lined-code={v.code}>
                <td style={{ ...cell, fontSize: "7.5pt", color: "#444" }}>{from + c * rows + i + 1}</td>
                <td style={mono}>{v.code}</td>
                {password > 0 && <td style={mono}>{v.password}</td>}
                {price > 0 && <td style={{ ...cell, fontSize: "7.5pt", textAlign: "right" }}>{money(priceNumber(v.price))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

const TEXT: CSSProperties = { fontFamily: "Arial, Helvetica, sans-serif", color: "#111" };
/** Name on the left, what it is on the right. */
export function FactTable({ rows, size = 12 }: { rows: [string, ReactNode][]; size?: number }) {
  const cell: CSSProperties = { borderBottom: "0.2mm solid #ccc", padding: "2mm 0", fontSize: `${size}px`, lineHeight: 1.3, verticalAlign: "top", textAlign: "left" };
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <tbody>{rows.map(([name, value]) => <tr key={name}><td style={{ ...cell, width: "38%", color: "#555" }}>{name}</td><td style={{ ...cell, fontWeight: 700, overflowWrap: "anywhere" }}>{value}</td></tr>)}</tbody>
    </table>
  );
}

/** A sheet of its own after the vouchers: everything about the batch, for the person who sells it. */
function SummaryPages({ part, pages = 0, mark, ownNumbers = false }: { part: Part; pages?: number; mark: PrintMark; /** Every batch is numbered from 1. */ ownNumbers?: boolean }) {
  const { lines, items } = part;
  const [printed] = useState(() => dateTimeText(Date.now()));
  const total = money(sumOf(items));
  const one = lines.length === 1 ? lines[0] : null;
  const top = (title: string) => (
    <>
      {mark.businessName && <p style={{ margin: 0, fontSize: "13px", color: "#555" }}>{mark.businessName}</p>}
      <p style={{ margin: "1mm 0 5mm", fontSize: "24px", lineHeight: 1.2, fontWeight: 700, overflowWrap: "anywhere" }}>{title}</p>
    </>
  );
  const big = (label: string, value: string) => (
    <div key={label} style={{ flex: 1, minWidth: 0, border: "0.3mm solid #111", borderRadius: "2mm", padding: "3mm 4mm" }}>
      <p style={{ margin: 0, fontSize: "11px", color: "#555" }}>{label}</p>
      <p style={{ margin: "1mm 0 0", fontSize: "21px", lineHeight: 1.2, fontWeight: 700 }}>{value}</p>
    </div>
  );
  if (one) {
    const facts: [string, ReactNode][] = [
      ["Vouchers here", /of/.test(one.count) ? one.count : ""],
      ["Package", one.packages],
      ["Time on each voucher", one.time],
      ["Data on each voucher", one.data],
      ["Speed", one.speed],
      ["Phones on one voucher", one.devices],
      ["Numbers", `1 to ${items.length}, on ${pages} page${pages === 1 ? "" : "s"}`],
      ["Agent", one.agent],
      ["Made", one.made.replace(/^Made /, "")],
      ["Printed", printed],
      ["Login page", mark.address],
    ];
    return (
      <div className="voucher-page" data-testid="print-summary" style={{ ...TEXT, width: `${A4_W}mm`, breakInside: "avoid", padding: "6mm 8mm" }}>
        {top(`Summary of ${one.name === "No batch" ? "vouchers without a batch" : /^batch/i.test(one.name) ? one.name : `batch ${one.name}`}`)}
        <div style={{ display: "flex", gap: "4mm", marginBottom: "5mm" }}>
          {big("Vouchers", items.length.toLocaleString("en-GB"))}
          {big("Price of one", one.each.replace(/ each$/, ""))}
          {big("Total amount", total)}
        </div>
        <FactTable rows={facts.filter(([, v]) => v)} />
        <p style={{ margin: "6mm 0 0", fontSize: "12px", lineHeight: 1.5 }}>
          How a customer uses one: connect to the Wi-Fi, wait for the login page, type the {items.some((v) => v.password) ? "username and password" : "code"} and press Connect.
          {mark.address && <> If the page does not open, type <b>{mark.address}</b> in the browser.</>}
        </p>
      </div>
    );
  }
  const cell: CSSProperties = { borderBottom: "0.2mm solid #ccc", padding: "1.5mm 2mm 1.5mm 0", fontSize: "10.5px", lineHeight: 1.25, textAlign: "left", verticalAlign: "top" };
  const right: CSSProperties = { ...cell, textAlign: "right", whiteSpace: "nowrap" };
  const starts = lines.map((_, i) => ownNumbers ? 1 : lines.slice(0, i).reduce((n, l) => n + l.items.length, 0) + 1);
  const chunks = Array.from({ length: Math.ceil(lines.length / COMBINED_ROWS) }, (_, i) => i * COMBINED_ROWS);
  return chunks.map((from) => (
    <div key={from} className="voucher-page" data-testid="print-summary" style={{ ...TEXT, width: `${A4_W}mm`, breakInside: "avoid", breakAfter: from + COMBINED_ROWS < lines.length ? "page" : "auto", padding: "4mm 4mm" }}>
      {top(`Summary of all ${lines.length} batches`)}
      {from === 0 && (
        <div style={{ display: "flex", gap: "4mm", marginBottom: "4mm" }}>
          {big("Batches", String(lines.length))}{big("Vouchers", items.length.toLocaleString("en-GB"))}{big("Total amount", total)}
        </div>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["Batch", "Numbers", "Package", "Time and data", "Made"].map((h) => <th key={h} style={{ ...cell, color: "#555" }}>{h}</th>)}<th style={{ ...right, color: "#555" }}>Each</th><th style={{ ...right, color: "#555" }}>Vouchers</th><th style={{ ...right, color: "#555" }}>Total</th></tr></thead>
        <tbody>
          {lines.slice(from, from + COMBINED_ROWS).map((l, i) => (
            <tr key={l.id ?? "none"}>
              <td style={{ ...cell, fontWeight: 700, overflowWrap: "anywhere" }}>{l.name}</td>
              <td style={{ ...cell, whiteSpace: "nowrap" }}>{starts[from + i]} to {starts[from + i] + l.items.length - 1}</td>
              <td style={cell}>{l.packages}</td>
              <td style={cell}>{l.allows}</td>
              <td style={{ ...cell, whiteSpace: "nowrap" }}>{l.made.replace(/^Made /, "")}</td>
              <td style={right}>{l.each.replace(/ each$/, "")}</td>
              <td style={right}>{l.items.length}</td>
              <td style={right}>{money(l.amount)}</td>
            </tr>
          ))}
          {from + COMBINED_ROWS >= lines.length && <tr><td style={{ ...cell, fontWeight: 700 }} colSpan={6}>All together</td><td style={{ ...right, fontWeight: 700 }}>{items.length}</td><td style={{ ...right, fontWeight: 700 }}>{total}</td></tr>}
        </tbody>
      </table>
      <p style={{ margin: "4mm 0 0", fontSize: "11px", color: "#555" }}>Printed {printed}</p>
    </div>
  ));
}

/** Everything that prints, in order. */
export function VoucherSheet({ items, design, markOf, paper = "a4", apart = false, summary = false, grid = {} }: {
  items: PrintVoucher[]; /** Columns and rows, when chosen. */ grid?: PrintGrid; design: SheetDesign; /** The business name and address of each voucher. */ markOf: (code: string) => PrintMark; paper?: PrintPaper;
  /** Each batch on its own pages. */ apart?: boolean; /** A last page that sums it up. */ summary?: boolean;
}) {
  const { packages } = useDashboard();
  const all = useBatchLines(items);
  const parts = partsOf(all, apart);
  const [printed] = useState(() => `Printed ${dayText(Date.now())}`);
  const validityOf = (name: string) => {
    const pkg = packages.find((p) => p.name === name);
    return pkg ? packageLimitText(pkg) : undefined;
  };
  const card = (v: PrintVoucher, index: number, of: PrintDesignId, size?: { widthMm: number; heightMm: number }) => (
    <VoucherCardPreview key={v.code} design={of} size={size} number={index + 1} code={v.code} password={v.password} packageName={v.packageName} price={v.price} {...markOf(v.code)} validity={validityOf(v.packageName)} />
  );

  if (design !== "lined" && (paper === "roll80" || paper === "roll58")) {
    const { cols, rows, scale, size, roll, slipMm, perPage } = paperLayout(design, paper, 2, grid);
    // Receipt printer: each slip is its own little page, so the printer feeds (or cuts) between them.
    // The facts of a batch are on a slip before its vouchers, and with a summary on the last one too.
    const room = Math.max(1, Math.floor((slipMm - ROLL_MARGIN_MM * 2 - 1) / SLIP_LINE_MM));
    const slips: { key: string; testId?: string; node: ReactNode }[] = [];
    const words = (key: string, testId: string, list: string[]) => {
      const say = list.filter(Boolean);
      for (let from = 0; from < say.length; from += room) {
        slips.push({ key: `${key}-${from}`, testId: from ? undefined : testId, node: (
          <div style={{ fontSize: "10px", lineHeight: `${SLIP_LINE_MM}mm`, color: "#111" }}>
            {say.slice(from, from + room).map((t, i) => <span key={i} style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: from + i === 0 ? 700 : 400 }}>{t}</span>)}
          </div>
        ) });
      }
    };
    const facts = (part: Part, end: boolean) => part.lines.length === 1
      ? [`${end ? "End of batch" : "Batch"}: ${part.lines[0].name}`, `${part.lines[0].count} · ${part.lines[0].each}`, part.lines[0].total, part.lines[0].allows, printed]
      : [`${end ? "End: " : ""}${part.lines.length} batches · ${vouchersText(part.items.length)}`, `Total ${money(sumOf(part.items))}`, printed];
    parts.forEach((part, p) => {
      words(`head-${p}`, "print-batch-head", facts(part, false));
      for (let from = 0; from < part.items.length; from += perPage) {
        slips.push({ key: `${p}-${from}`, node: (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${size.widthMm}mm)`, gap: `${SHEET_GAP_MM}mm`, justifyContent: "center", zoom: scale }}>
            {part.items.slice(from, from + cols * rows).map((v, i) => card(v, from + i, design, size))}
          </div>
        ) });
      }
      if (summary) words(`end-${p}`, "print-summary", facts(part, true));
    });
    if (summary && parts.length > 1) {
      words("all", "print-summary-all", [`Summary of all ${all.length} batches`, ...all.flatMap((l) => [l.name, `${vouchersText(l.items.length)} · ${money(l.amount)}`]), `All: ${vouchersText(items.length)} · ${money(sumOf(items))}`, printed]);
    }
    return (
      <div style={{ width: `${roll!.print}mm` }} data-testid="print-roll">
        {slips.map((slip, i) => (
          <div key={slip.key} className="voucher-slip" data-testid={slip.testId} style={{ breakAfter: i < slips.length - 1 ? "page" : "auto", breakInside: "avoid", padding: "0.5mm 0" }}>{slip.node}</div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ width: `${A4_W}mm` }}>
      {parts.map((part, n) => {
        const lines = headLines(part.lines);
        const cards = design === "lined" ? null : paperLayout(design, paper, lines, grid);
        const per = perPageOf(part, design, paper, grid);
        const pages = Array.from({ length: Math.ceil(part.items.length / per) }, (_, i) => part.items.slice(i * per, (i + 1) * per));
        const lastPart = n === parts.length - 1 && !(summary && parts.length > 1);
        return (
          <div key={part.lines[0]?.id ?? n} data-testid="print-part" style={{ breakAfter: lastPart ? "auto" : "page" }}>
            {pages.map((page, p) => {
              const more = p < pages.length - 1 || summary;
              return (
                <div key={p} className="voucher-page" style={{ breakAfter: more ? "page" : "auto", breakInside: "avoid", marginBottom: more || !lastPart ? "6mm" : 0 }}>
                  <PageHead part={part} printed={printed} agentName={part.items[0] && markOf(part.items[0].code).agentName} />
                  {!cards ? <LinedPage items={page} from={p * per} layout={linedLayout(part.items, paper, lines, grid)} /> : (
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cards.cols}, ${cards.size.widthMm}mm)`, gap: `${SHEET_GAP_MM}mm`, width: "max-content", zoom: cards.scale }}>
                      {page.map((v, i) => card(v, p * per + i, design as PrintDesignId, cards.size))}
                    </div>
                  )}
                  <PageFoot page={p + 1} of={pages.length} items={page} />
                </div>
              );
            })}
            {summary && part.items.length > 0 && <SummaryPages part={part} pages={pages.length} mark={markOf(part.items[0].code)} />}
          </div>
        );
      })}
      {summary && parts.length > 1 && (
        <div data-testid="print-summary-all">
          <SummaryPages part={{ lines: all, items }} mark={markOf(items[0]!.code)} ownNumbers />
        </div>
      )}
    </div>
  );
}
