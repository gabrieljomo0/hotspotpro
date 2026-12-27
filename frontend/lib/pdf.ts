// PDF files made in the browser, no library: A4, plain text and lines.
// The built-in PDF fonts only cover Western letters, so a page with any other letters is put in as a picture
// drawn with the device's own letters. Every download therefore opens as a PDF, whatever the names in it.

import { dayText } from "./dates";

// Helvetica letter widths (thousandths of the size) for the characters from space to ~.
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
/** How wide a text is on the page. */
export const wide = (s: string, size: number) => [...s].reduce((n, c) => n + (W[c.charCodeAt(0) - 32] ?? (c.charCodeAt(0) > 0x2e7f ? 1000 : 600)), 0) * size / 1000;
export const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/GH\u20b5\s?(?=[\d-])/g, "GHS ").replace(/GH\u20b5/g, "GHS").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\s+/g, " ").trim();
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

type Mark = { text: string; x: number; y: number; size: number; bold: boolean; grey: boolean } | { x: number; y: number; to: number };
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
      body = p.map((m) => "text" in m
        ? `${m.grey ? "0.4" : "0.1"} g BT /F${m.bold ? 2 : 1} ${m.size} Tf ${m.x.toFixed(1)} ${m.y.toFixed(1)} Td (${esc(m.text)}) Tj ET`
        : `0.85 G 0.7 w ${m.x} ${m.y.toFixed(1)} m ${m.to} ${m.y.toFixed(1)} l S`).join("\n");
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

/** A list as a PDF table. The first row is the headings; they are repeated on every page. */
export function tablePdf(title: string, rows: unknown[][]): Blob {
  const cells = rows.map((r) => r.map((v) => plain(typeof v === "number" ? v.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }) : String(v ?? ""))));
  const [heads = [], ...lines] = cells;
  const numeric = heads.map((_, c) => rows.length > 1 && rows.slice(1).every((r) => typeof r[c] === "number"));
  const SIZE = 9, GAP = 12, L = 40;
  const natural = heads.map((_, c) => cells.reduce((most, r) => Math.max(most, wide(r[c] ?? "", SIZE)), 30) * 1.07);
  const want = natural.reduce((a, b) => a + b, 0) + GAP * (heads.length - 1);
  const doc = newPdf(want > 515);
  const room = doc.w - L * 2 - GAP * (heads.length - 1);
  // Short columns keep their width; the long ones share what is left.
  let widths = natural;
  if (natural.reduce((a, b) => a + b, 0) > room) {
    let limit = room;
    const fit = (max: number) => natural.reduce((t, n) => t + Math.min(n, max), 0);
    for (let lo = 0, hi = room, i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fit(mid) > room) hi = mid; else lo = mid; limit = lo; }
    widths = natural.map((n) => Math.min(n, limit));
  }
  const xs = widths.map((_, c) => L + widths.slice(0, c).reduce((a, b) => a + b + GAP, 0));
  let y = doc.h - 50;
  const row = (texts: string[][], o: PutOptions) => {
    for (const [c, t] of texts.entries()) for (const [i, line] of t.entries()) doc.put(line, numeric[c] ? xs[c]! + widths[c]! : xs[c]!, y - i * 12, SIZE, { ...o, right: numeric[c] });
    y -= Math.max(1, ...texts.map((t) => t.length)) * 12;
    doc.rule(L, doc.w - L, y + 4);
    y -= 9;
  };
  const split = (r: string[], squeeze = 1) => heads.map((_, c) => wrap(r[c] ?? "", SIZE, widths[c]! * squeeze + 0.1).slice(0, 30));
  const head = () => row(split(heads, 0.94), { bold: true, grey: true });
  doc.put(title, L, y, 16, { bold: true });
  doc.put("HotspotPro", doc.w - L, y, 11, { bold: true, right: true });
  y -= 16;
  doc.put(`${dayText(Date.now())} · ${lines.length} ${lines.length === 1 ? "row" : "rows"}`, L, y, 9, { grey: true });
  y -= 24;
  head();
  for (const r of lines) {
    const texts = split(r);
    if (y - Math.max(...texts.map((t) => t.length)) * 12 < 45) { doc.addPage(); y = doc.h - 50; head(); }
    row(texts, {});
  }
  return doc.blob();
}
