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
export type PrintPaper = "a4" | "a4-more" | "roll80" | "roll58";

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
const MORE_SCALE = 0.75;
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

function PageHead({ part, printed }: { part: Part; printed: string }) {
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
          <p style={small}>{say(one.packages, one.allows, one.made, printed)}</p>
        </>
      ) : (
        <>
          <p style={small}><b>{lines.length} batches</b> · {say(vouchersText(items.length), `Total ${money(sumOf(items))}`, printed)}</p>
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
function linedLayout(items: PrintVoucher[], paper: PrintPaper, lines: number) {
  const more = paper !== "a4";
  const pt = more ? 8.5 : 11, rowMm = more ? 5 : 7;
  const letters = (list: string[], size: number) => Math.max(4, ...list.map((s) => s.length)) * 0.6 * size * 0.3528 + 3;
  const code = letters(items.map((v) => v.code), pt);
  const password = items.some((v) => v.password) ? letters(items.map((v) => v.password ?? ""), pt) : 0;
  const number = Math.max(7, String(items.length).length * 1.8 + 2.5);
  const price = Math.max(13, ...items.map((v) => money(priceNumber(v.price)).length * 1.75 + 2));
  const cols = Math.max(1, Math.min(more ? 6 : 5, Math.floor(A4_W / (code + password + number + price))));
  const rows = Math.floor((A4_H - FOOTER_MM - lines * HEAD_LINE_MM - 2) / rowMm) - 1;
  return { cols, rows, rowMm, pt, number, price, password, perPage: cols * rows };
}

/** How a design lays out on a paper: card scale, cards across, how many fit on one A4 page. */
export function paperLayout(design: PrintDesignId, paper: PrintPaper, lines = 2) {
  const spec = designSpec(design);
  if (paper === "roll80" || paper === "roll58") {
    const roll = ROLLS[paper];
    // Fill the printable width (a bigger code is easier to type), but never blow a small card up past 1.6×.
    const scale = Math.min(1.6, roll.print / spec.widthMm);
    return { scale, cols: 1, perPage: 1, roll, slipMm: Math.ceil(spec.heightMm * scale + ROLL_MARGIN_MM * 2 + 1) };
  }
  const scale = paper === "a4-more" ? MORE_SCALE : 1;
  const cols = paper === "a4-more" ? Math.max(1, Math.floor((A4_W / scale + SHEET_GAP_MM) / (spec.widthMm + SHEET_GAP_MM))) : spec.cols;
  // Room is kept for the small lines on top and the total at the bottom of each page.
  const rows = Math.max(1, Math.floor(((A4_H - FOOTER_MM - lines * HEAD_LINE_MM) / scale + SHEET_GAP_MM) / (spec.heightMm + SHEET_GAP_MM)));
  return { scale, cols, perPage: cols * rows, roll: null, slipMm: 0 };
}

const COMBINED_ROWS = 34;
const perPageOf = (part: Part, design: SheetDesign, paper: PrintPaper) =>
  Math.max(1, design === "lined" ? linedLayout(part.items, paper, headLines(part.lines)).perPage : paperLayout(design, paper, headLines(part.lines)).perPage);

/** How many sheets of A4 it takes. */
export function pageCount(lines: BatchLine[], design: SheetDesign, paper: PrintPaper, apart: boolean, summary: boolean) {
  const parts = partsOf(lines, apart);
  const all = summary && parts.length > 1 ? Math.ceil(lines.length / COMBINED_ROWS) : 0;
  return all + parts.reduce((n, p) => n + Math.ceil(p.items.length / perPageOf(p, design, paper)) + (summary ? (p.lines.length === 1 ? 1 : Math.ceil(p.lines.length / COMBINED_ROWS)) : 0), 0);
}

const RULE = "0.2mm solid #888";
function LinedPage({ items, from, layout }: { items: PrintVoucher[]; from: number; layout: ReturnType<typeof linedLayout> }) {
  const { cols, rows, rowMm, pt, number, price, password } = layout;
  const cell: CSSProperties = { height: `${rowMm}mm`, border: RULE, padding: "0 1mm", overflow: "hidden", whiteSpace: "nowrap", verticalAlign: "middle", lineHeight: 1 };
  const head: CSSProperties = { ...cell, fontSize: "7.5pt", fontWeight: 700, textAlign: "left", background: "#eee", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };
  const mono: CSSProperties = { ...cell, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: `${pt}pt`, fontWeight: 700 };
  const columns = Array.from({ length: cols }, (_, c) => items.slice(c * rows, (c + 1) * rows)).filter((c) => c.length);
  return (
    <div data-testid="print-lined" style={{ display: "flex", width: `${A4_W}mm`, marginTop: "1mm", color: "#111" }}>
      {columns.map((column, c) => (
        <table key={c} style={{ width: `${A4_W / cols}mm`, tableLayout: "fixed", borderCollapse: "collapse", alignSelf: "flex-start", fontFamily: "Arial, Helvetica, sans-serif" }}>
          <colgroup><col style={{ width: `${number}mm` }} /><col />{password > 0 && <col />}<col style={{ width: `${price}mm` }} /></colgroup>
          <thead><tr><th style={head}>No.</th><th style={head}>{password ? "Username" : "Code"}</th>{password > 0 && <th style={head}>Password</th>}<th style={{ ...head, textAlign: "right" }}>Price</th></tr></thead>
          <tbody>
            {column.map((v, i) => (
              <tr key={v.code} data-lined-code={v.code}>
                <td style={{ ...cell, fontSize: "7.5pt", color: "#444" }}>{from + c * rows + i + 1}</td>
                <td style={mono}>{v.code}</td>
                {password > 0 && <td style={mono}>{v.password}</td>}
                <td style={{ ...cell, fontSize: "7.5pt", textAlign: "right" }}>{money(priceNumber(v.price))}</td>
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
export function VoucherSheet({ items, design, markOf, paper = "a4", apart = false, summary = false }: {
  items: PrintVoucher[]; design: SheetDesign; /** The business name and address of each voucher. */ markOf: (code: string) => PrintMark; paper?: PrintPaper;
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
  const card = (v: PrintVoucher, index: number, of: PrintDesignId) => (
    <VoucherCardPreview key={v.code} design={of} number={index + 1} code={v.code} password={v.password} packageName={v.packageName} price={v.price} {...markOf(v.code)} validity={validityOf(v.packageName)} />
  );

  if (design !== "lined" && (paper === "roll80" || paper === "roll58")) {
    const layout = paperLayout(design, paper);
    // Receipt printer: one voucher per slip, each its own little page, so the printer feeds (or cuts) between them.
    // The facts of a batch are on a slip before its vouchers, and with a summary on the last one too.
    const line = (t: string) => <span key={t} style={{ display: "block" }}>{t}</span>;
    const slip = (part: Part, end: boolean) => (
      <div key={end ? "end" : "start"} className="voucher-slip" data-testid={end ? "print-summary" : "print-batch-head"} style={{ breakAfter: "page", breakInside: "avoid", padding: "0.5mm 0", fontSize: "10px", lineHeight: "12px", color: "#111" }}>
        {part.lines.length === 1 ? (
          <>
            <b style={{ display: "block", overflowWrap: "anywhere" }}>{end ? "End of batch" : "Batch"}: {part.lines[0].name}</b>
            {line([part.lines[0].count, part.lines[0].each].join(" · "))}
            {[part.lines[0].total, part.lines[0].allows, printed].filter(Boolean).map(line)}
          </>
        ) : (
          <>
            <b style={{ display: "block" }}>{end ? "End: " : ""}{part.lines.length} batches · {vouchersText(part.items.length)}</b>
            {line(`Total ${money(sumOf(part.items))}`)}{line(printed)}
          </>
        )}
      </div>
    );
    return (
      <div style={{ width: `${layout.roll!.print}mm` }} data-testid="print-roll">
        {parts.map((part, p) => (
          <div key={part.lines[0]?.id ?? p}>
            {slip(part, false)}
            {part.items.map((v, i) => (
              <div key={v.code} className="voucher-slip" style={{ display: "flex", justifyContent: "center", breakAfter: summary || p < parts.length - 1 || i < part.items.length - 1 ? "page" : "auto", breakInside: "avoid", padding: "0.5mm 0" }}>
                <div style={{ zoom: layout.scale }}>{card(v, i, design)}</div>
              </div>
            ))}
            {summary && slip(part, true)}
          </div>
        ))}
        {summary && parts.length > 1 && (
          <div className="voucher-slip" data-testid="print-summary-all" style={{ breakInside: "avoid", padding: "0.5mm 0", fontSize: "10px", lineHeight: "12px", color: "#111" }}>
            <b style={{ display: "block" }}>Summary of all {all.length} batches</b>
            {all.map((l) => <span key={l.id ?? "none"} style={{ display: "block", overflowWrap: "anywhere" }}>{l.name}: {l.items.length} · {money(l.amount)}</span>)}
            <b style={{ display: "block" }}>{vouchersText(items.length)} · Total {money(sumOf(items))}</b>
            {line(printed)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ width: `${A4_W}mm` }}>
      {parts.map((part, n) => {
        const lines = headLines(part.lines);
        const per = perPageOf(part, design, paper);
        const pages = Array.from({ length: Math.ceil(part.items.length / per) }, (_, i) => part.items.slice(i * per, (i + 1) * per));
        const lastPart = n === parts.length - 1 && !(summary && parts.length > 1);
        return (
          <div key={part.lines[0]?.id ?? n} data-testid="print-part" style={{ breakAfter: lastPart ? "auto" : "page" }}>
            {pages.map((page, p) => {
              const more = p < pages.length - 1 || summary;
              return (
                <div key={p} className="voucher-page" style={{ breakAfter: more ? "page" : "auto", breakInside: "avoid", marginBottom: more || !lastPart ? "6mm" : 0 }}>
                  <PageHead part={part} printed={printed} />
                  {design === "lined" ? <LinedPage items={page} from={p * per} layout={linedLayout(part.items, paper, lines)} /> : (
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(${paperLayout(design, paper, lines).cols}, ${designSpec(design).widthMm}mm)`, gap: `${SHEET_GAP_MM}mm`, width: "max-content", zoom: paperLayout(design, paper, lines).scale }}>
                      {page.map((v, i) => card(v, p * per + i, design))}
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
