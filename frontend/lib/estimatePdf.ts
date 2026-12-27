// An invoice (estimate) as a PDF file, made in the browser: A4, plain text and lines, no library.
// The built-in PDF fonts only cover Western letters, so estimatePdf returns null when a name or place uses others
// (the page then opens the print window, which can also save as PDF).

import { dayText } from "./dates";

export type PdfEstimate = {
  number: string; createdAt: string; validUntil: string; name: string; phone: string; email?: string; location?: string; region?: string;
  typeName: string; users: number; lines: { item: string; qty: number; unit: string; price: number; total: number }[]; total: number; notPriced?: string[];
  summary?: { aps: number; switches: number; cableMeters: number; links: number };
  choices?: { landmark?: string; gps?: { lat: number; lng: number } };
};

// Helvetica letter widths (thousandths of the size) for the characters from space to ~.
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const wide = (s: string, size: number) => [...s].reduce((n, c) => n + (W[c.charCodeAt(0) - 32] ?? 600), 0) * size / 1000;
const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");

function wrap(s: string, size: number, max: number): string[] {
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

export function estimatePdf(e: PdfEstimate, opt: { currency: string; address: string }): Blob | null {
  const cash = (n: number) => `${opt.currency} ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const L = 48, RIGHT = 547, pages: string[][] = [[]];
  let y = 790, odd = false;
  // Bold small letters are a little wider than the table above says; digits and capitals are the same.
  const put = (s: string, x: number, size = 10, o: { bold?: boolean; right?: boolean; grey?: boolean } = {}) => {
    const t = plain(s);
    if (/[^\x20-\x7e\xa1-\xff]/.test(t)) odd = true;
    pages[pages.length - 1]!.push(`${o.grey ? "0.4" : "0.1"} g BT /F${o.bold ? 2 : 1} ${size} Tf ${(o.right ? x - wide(t, size) * (o.bold && /[a-z]/.test(t) ? 1.07 : 1) : x).toFixed(1)} ${y.toFixed(1)} Td (${esc(t)}) Tj ET`);
  };
  const rule = () => { pages[pages.length - 1]!.push(`0.85 G 0.7 w ${L} ${y.toFixed(1)} m ${RIGHT} ${y.toFixed(1)} l S`); };
  const room = (need: number) => { if (y - need < 60) { pages.push([]); y = 790; return true; } return false; };
  const para = (s: string, size = 9, grey = true) => { for (const l of wrap(plain(s), size, RIGHT - L)) { room(14); put(l, L, size, { grey }); y -= size + 4; } };

  put("HotspotPro", L, 18, { bold: true }); put("Invoice (estimate)", RIGHT, 16, { bold: true, right: true });
  y -= 18; put(opt.address, L, 9, { grey: true }); put(e.number, RIGHT, 11, { bold: true, right: true });
  y -= 14; put(`Date: ${dayText(e.createdAt)}`, RIGHT, 9, { right: true, grey: true });
  y -= 13; put(`Valid until: ${dayText(e.validUntil)}`, RIGHT, 9, { right: true, grey: true });
  y -= 14; rule(); y -= 20;
  const place = [e.location, e.region].filter(Boolean).join(", ");
  const left = [e.name, e.phone, e.email ?? "", place, e.choices?.landmark ?? "", e.choices?.gps ? `Map: ${e.choices.gps.lat}, ${e.choices.gps.lng}` : ""].filter(Boolean).flatMap((s) => wrap(plain(s), 10, 235));
  const s = e.summary;
  const right = [e.typeName, e.users > 0 ? `${e.users} users` : "", s ? `${s.aps} access point${s.aps === 1 ? "" : "s"}` : "", s?.links ? `${s.links} link devices` : "", s?.cableMeters ? `${s.cableMeters} m of network cable` : "", s?.switches ? `${s.switches} PoE switch${s.switches === 1 ? "" : "es"}` : ""].filter(Boolean).flatMap((x) => wrap(plain(x), 10, 235));
  put("FOR", L, 8, { bold: true, grey: true }); put("HOTSPOT", 305, 8, { bold: true, grey: true }); y -= 15;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i]) put(left[i]!, L, 10, { bold: i === 0 });
    if (right[i]) put(right[i]!, 305, 10, { bold: i === 0 });
    y -= 14;
  }
  y -= 4; rule(); y -= 18;
  const head = () => { put("Item", L, 9, { bold: true, grey: true }); put("Qty", 350, 9, { bold: true, grey: true, right: true }); put("Price", 445, 9, { bold: true, grey: true, right: true }); put("Amount", RIGHT, 9, { bold: true, grey: true, right: true }); y -= 8; rule(); y -= 15; };
  head();
  for (const l of e.lines) {
    const names = wrap(plain(l.item), 10, 255);
    if (room(names.length * 13 + 8)) head();
    put(`${l.qty.toLocaleString("en-GB")}${l.unit === "metre" ? " m" : ""}`, 350, 10, { right: true }); put(cash(l.price), 445, 10, { right: true }); put(cash(l.total), RIGHT, 10, { right: true });
    for (const n of names) { put(n, L, 10); y -= 13; }
    y += 5; rule(); y -= 15;
  }
  room(40); y -= 6; put("Expected total", 380, 11, { bold: true, right: true }); put(cash(e.total), RIGHT, 14, { bold: true, right: true }); y -= 26;
  if (e.notPriced?.length) { para(`Not in this total: ${e.notPriced.join(", ")}. We give you the price after the site survey.`, 10, false); y -= 6; }
  para("This is an estimate. Final prices can change with the site survey, distances and equipment prices on the day. After setup, HotspotPro itself is billed separately as shown on our Pricing page.");
  if (odd) return null;

  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
  for (const [i, p] of pages.entries()) {
    const body = pages.length > 1 ? [...p, `0.4 g BT /F1 8 Tf ${RIGHT - 50} 30 Td (Page ${i + 1} of ${pages.length}) Tj ET`].join("\n") : p.join("\n");
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  }
  let file = "%PDF-1.4\n";
  const at = objs.map((o, i) => { const pos = file.length; file += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = file.length;
  file += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  // Every character is one byte (checked above), as the PDF's lengths and positions expect.
  return new Blob([Uint8Array.from(file, (c) => c.charCodeAt(0))], { type: "application/pdf" });
}

/** Downloads the invoice as a PDF; false when it can't be made here (print it instead). */
export function downloadEstimatePdf(e: PdfEstimate, opt: { currency: string; address: string }): boolean {
  const blob = estimatePdf(e, opt);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.number}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
