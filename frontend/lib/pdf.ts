// PDF files made in the browser, no library: A4, plain text and lines.
// The built-in PDF fonts only cover Western letters, so a page with any other letters is put in as a picture
// drawn with the device's own letters. Every download therefore opens as a PDF, whatever the names in it.

import { dayText } from "./dates";

// Helvetica letter widths (thousandths of the size) for the characters from space to ~.
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
/** How wide a text is on the page. */
export const wide = (s: string, size: number) => [...s].reduce((n, c) => n + (W[c.charCodeAt(0) - 32] ?? (c.charCodeAt(0) > 0x2e7f ? 1000 : 600)), 0) * size / 1000;
export const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\u2022/g, "*").replace(/GH\u20b5\s?(?=[\d-])/g, "GHS ").replace(/GH\u20b5/g, "GHS").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");

export function wrap(s: string, size: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (let word of s.split(" ")) {
    while (wide(word, size) > max) { // one very long word: cut it
      let k = word.length - 1;
      while (k > 1 && wide(word.slice(0, k), size) > max) k -= 1;
      if (line) { out.push(line); line = ""; }
      out.push(word.slice(0, k));
      word = word.slice(k);
    }
    const next = line ? `${line} ${word}` : word;
    if (wide(next, size) > max) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** A picture on the page: the JPEG itself (one character a byte), and the loaded image for pages that are drawn. */
export type PdfPicture = { data: string; width: number; height: number; image?: CanvasImageSource };
type Mark = { text: string; x: number; y: number; size: number; bold: boolean; grey: boolean } | { x: number; y: number; to: number } | { pic: PdfPicture; x: number; y: number; w: number; h: number };
export type PutOptions = { bold?: boolean; right?: boolean; grey?: boolean };

/** Pages to write on. y counts from the bottom of the page, in points. */
export function newPdf(landscape = false) {
  const [w, h] = landscape ? [842, 595] : [595, 842];
  const pages: Mark[][] = [[]];
  const last = () => pages[pages.length - 1]!;
  return {
    w, h,
    addPage: () => { pages.push([]); },
    put(s: string, x: number, y: number, size = 10, o: PutOptions = {}) {
      const text = plain(s);
      // Bold small letters are a little wider than the table above says; digits and capitals are the same.
      if (text) last().push({ text, x: o.right ? x - wide(text, size) * (o.bold && /[a-z]/.test(text) ? 1.07 : 1) : x, y, size, bold: !!o.bold, grey: !!o.grey });
    },
    rule(x: number, to: number, y: number) { last().push({ x, y, to }); },
    /** A picture with its lower left corner at x, y. */
    picture(pic: PdfPicture, x: number, y: number, width: number, height: number) { last().push({ pic, x, y, w: width, h: height }); },
    /** The same grey line at the foot of every page. */
    foot(s: string, y = 30) { for (const p of pages) { const text = plain(s); p.push({ text, x: (w - wide(text, 8)) / 2, y, size: 8, bold: false, grey: true }); } },
    blob(): Blob {
      if (pages.length > 1) for (const [i, p] of pages.entries()) p.push({ text: `Page ${i + 1} of ${pages.length}`, x: w - 98, y: 30, size: 8, bold: false, grey: true });
      return build(pages, w, h);
    },
  };
}

const western = (p: Mark[]) => p.every((m) => !("text" in m) || /^[\x20-\x7e\xa1-\xff]*$/.test(m.text));

/** The page as a JPEG, drawn at 2.5 times its size so that it prints sharp. */
function picture(p: Mark[], w: number, h: number) {
  const k = 2.5, canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); g.scale(k, k);
  for (const m of p) {
    if ("text" in m) { g.fillStyle = m.grey ? "#666" : "#1a1a1a"; g.font = `${m.bold ? "bold " : ""}${m.size}px Helvetica, Arial, sans-serif`; g.fillText(m.text, m.x, h - m.y); }
    else if ("pic" in m) { if (m.pic.image) g.drawImage(m.pic.image, m.x, h - m.y - m.h, m.w, m.h); }
    else { g.fillStyle = "#d9d9d9"; g.fillRect(m.x, h - m.y, m.to - m.x, 0.7); }
  }
  return { data: atob(canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!), width: canvas.width, height: canvas.height };
}

function build(pages: Mark[][], w: number, h: number): Blob {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
  const kids: string[] = [];
  for (const p of pages) {
    let body: string, extra = "";
    if (western(p)) {
      const names: string[] = [];
      const place = (m: { pic: PdfPicture; x: number; y: number; w: number; h: number }) => {
        objs.push(`<< /Type /XObject /Subtype /Image /Width ${m.pic.width} /Height ${m.pic.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.pic.data.length} >>\nstream\n${m.pic.data}\nendstream`);
        names.push(`/I${objs.length} ${objs.length} 0 R`);
        return `q ${m.w.toFixed(1)} 0 0 ${m.h.toFixed(1)} ${m.x.toFixed(1)} ${m.y.toFixed(1)} cm /I${objs.length} Do Q`;
      };
      body = p.map((m) => "pic" in m ? place(m) : "text" in m
        ? `${m.grey ? "0.4" : "0.1"} g BT /F${m.bold ? 2 : 1} ${m.size} Tf ${m.x.toFixed(1)} ${m.y.toFixed(1)} Td (${esc(m.text)}) Tj ET`
        : `0.85 G 0.7 w ${m.x} ${m.y.toFixed(1)} m ${m.to} ${m.y.toFixed(1)} l S`).join("\n");
      if (names.length) extra = ` /XObject << ${names.join(" ")} >>`;
    } else {
      const pic = picture(p, w, h);
      objs.push(`<< /Type /XObject /Subtype /Image /Width ${pic.width} /Height ${pic.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pic.data.length} >>\nstream\n${pic.data}\nendstream`);
      extra = ` /XObject << /P ${objs.length} 0 R >>`;
      body = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
    }
    objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${extra} >> /Contents ${objs.length} 0 R >>`);
    kids.push(`${objs.length} 0 R`);
  }
  return written(objs, kids);
}

/** Pages that are pictures: each JPEG (as one character a byte) fills its own page of w by h points. */
export function picturesPdf(pages: { data: string; width: number; height: number; w: number; h: number }[]): Blob {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", ""], kids: string[] = [];
  for (const p of pages) {
    const w = p.w.toFixed(2), h = p.h.toFixed(2), body = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
    objs.push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.data.length} >>\nstream\n${p.data}\nendstream`);
    objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${objs.length - 1} 0 R >> >> /Contents ${objs.length} 0 R >>`);
    kids.push(`${objs.length} 0 R`);
  }
  return written(objs, kids);
}

function written(objs: string[], kids: string[]): Blob {
  objs[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
  let file = "%PDF-1.4\n";
  const at = objs.map((o, i) => { const pos = file.length; file += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = file.length;
  file += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  // Every character is one byte, as the PDF's lengths and positions expect.
  return new Blob([Uint8Array.from(file, (c) => c.charCodeAt(0))], { type: "application/pdf" });
}

export function savePdf(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** One table of a report. The first row is the headings; total: the last row is a total, written bold. */
export type PdfTable = { title?: string; rows: unknown[][]; total?: boolean };

const number = (n: number, decimals: number) => n.toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: 2 });
/** A cell as text. Amounts such as "1234.50" get their thousands comma. */
const cellText = (v: unknown) => plain(typeof v === "number" ? number(v, Number.isInteger(v) ? 0 : 2) : typeof v === "string" && /^-?\d+\.\d\d$/.test(v) ? number(Number(v), 2) : String(v ?? ""));
const isFigure = (v: unknown) => typeof v === "number" || (typeof v === "string" && /^[+-]?\d+(\.\d\d|\.?\d*%)$/.test(v));

/** A report as a PDF: a title, a line under it (dates, filters) and one or more tables, with the headings repeated on every page. */
export function reportPdf(title: string, sub: string, tables: PdfTable[]): Blob {
  const L = 40;
  const plans = tables.map((t) => {
    const cells = t.rows.map((r) => r.map(cellText));
    const heads = cells[0] ?? [];
    const size = heads.length > 9 ? 8 : 9, gap = heads.length > 9 ? 8 : 12;
    const right = heads.map((_, c) => { const col = t.rows.slice(1).map((r) => r[c]).filter((v) => v !== "" && v != null); return col.length > 0 && col.every(isFigure); });
    const widest = (from: string[][], c: number) => from.reduce((most, r) => Math.max(most, wide(r[c] ?? "", size)), 0) * (t.total ? 1.07 : 1);
    const body = heads.map((_, c) => Math.max(20, widest(cells.slice(1), c)));
    const full = heads.map((h, c) => Math.max(body[c]!, wide(h, size) * 1.07));
    // Tighter: the headings may go on to a second line, but no word is cut.
    const tight = heads.map((h, c) => Math.max(body[c]!, ...h.split(" ").map((word) => wide(word, size) * 1.09)));
    return { ...t, cells, heads, size, gap, right, full, tight };
  });
  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const doc = newPdf(plans.some((p) => sum(p.full) + p.gap * (p.heads.length - 1) > 515));
  let y = doc.h - 50;
  doc.put(title, L, y, 16, { bold: true });
  doc.put("HotspotPro", doc.w - L, y, 11, { bold: true, right: true });
  y -= 16;
  for (const l of wrap(plain([dayText(Date.now()), sub].filter(Boolean).join(" · ")), 9, doc.w - L * 2)) { doc.put(l, L, y, 9, { grey: true }); y -= 12; }
  y -= 12;
  for (const p of plans) {
    const room = doc.w - L * 2 - p.gap * (p.heads.length - 1);
    let widths = sum(p.full) <= room ? p.full : p.tight;
    if (sum(widths) > room) { // short columns keep their width, the long ones share what is left
      let lo = 0, hi = room;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (sum(widths.map((n) => Math.min(n, mid))) > room) hi = mid; else lo = mid; }
      widths = widths.map((n) => Math.min(n, lo));
    } else {
      // Room to spare: first so that headings fit on one line, then a little for every column.
      const missing = widths.map((n, c) => p.full[c]! - n), short = sum(missing), share = short > 0 ? Math.min(1, (room - sum(widths)) / short) : 0;
      widths = widths.map((n, c) => n + missing[c]! * share);
      const extra = Math.min(60, (room - sum(widths)) / widths.length);
      widths = widths.map((n) => n + extra);
    }
    const xs = widths.map((_, c) => L + sum(widths.slice(0, c)) + p.gap * c);
    const LINE = p.size + 3;
    const split = (r: string[], bold = false) => p.heads.map((_, c) => wrap(r[c] ?? "", p.size, widths[c]! * (bold ? 0.94 : 1) + 0.1).slice(0, 30));
    const height = (t: string[][]) => Math.max(1, ...t.map((x) => x.length)) * LINE;
    const row = (t: string[][], o: PutOptions) => {
      for (const [c, x] of t.entries()) for (const [i, line] of x.entries()) doc.put(line, p.right[c] ? xs[c]! + widths[c]! : xs[c]!, y - i * LINE, p.size, { ...o, right: p.right[c] });
      y -= height(t);
      doc.rule(L, doc.w - L, y + 4);
      y -= p.size;
    };
    const top = split(p.heads, true), lines = p.cells.slice(1);
    if (y - height(top) - 60 < 45) { doc.addPage(); y = doc.h - 50; }
    if (p.title) { doc.put(p.title, L, y, 11, { bold: true }); y -= 18; }
    row(top, { bold: true, grey: true });
    if (!lines.length) { doc.put("Nothing in this period.", L, y, 9, { grey: true }); y -= 14; }
    for (const [i, r] of lines.entries()) {
      const bold = !!p.total && i === lines.length - 1, t = split(r, bold);
      if (y - height(t) < 45) { doc.addPage(); y = doc.h - 50; row(top, { bold: true, grey: true }); }
      row(t, { bold });
    }
    y -= 14;
  }
  return doc.blob();
}

/** A list as a PDF. sub: the dates or filters; without it, how many rows there are. */
export const tablePdf = (title: string, rows: unknown[][], sub?: string, total?: boolean) =>
  reportPdf(title, sub ?? `${rows.length - 1} ${rows.length === 2 ? "row" : "rows"}`, [{ rows, total }]);
export const saveTable = (name: string, title: string, rows: unknown[][], sub?: string, total?: boolean) => savePdf(tablePdf(title, rows, sub, total), name);
