// An invoice (estimate) as a PDF file: see pdf.ts.

import { dayText } from "./dates";
import { newPdf, plain, savePdf, wrap, type PutOptions } from "./pdf";

export type PdfEstimate = {
  number: string; createdAt: string; validUntil: string; name: string; phone: string; email?: string; location?: string; region?: string;
  typeName: string; users: number; lines: { item: string; qty: number; unit: string; price: number; total: number }[]; total: number; notPriced?: string[]; separate?: string[];
  summary?: { aps: number; switches: number; cableMeters: number; links: number };
  choices?: { landmark?: string; gps?: { lat: number; lng: number } };
};

export function estimatePdf(e: PdfEstimate, opt: { currency: string; address: string }): Blob {
  const cash = (n: number) => `${opt.currency} ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const L = 48, RIGHT = 547, doc = newPdf();
  let y = 790;
  const put = (s: string, x: number, size = 10, o: PutOptions = {}) => doc.put(s, x, y, size, o);
  const rule = () => doc.rule(L, RIGHT, y);
  const room = (need: number) => { if (y - need < 60) { doc.addPage(); y = 790; return true; } return false; };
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
    put(`${l.qty.toLocaleString("en-GB")}${l.unit === "metre" ? " m" : ""}`, 350, 10, { right: true }); if (l.price > 0) put(cash(l.price), 445, 10, { right: true }); put(l.price > 0 ? cash(l.total) : "On request", RIGHT, 10, { right: true });
    for (const n of names) { put(n, L, 10); y -= 13; }
    y += 5; rule(); y -= 15;
  }
  room(40); y -= 6; const ask = e.lines.filter((l) => !(l.price > 0)).length;
  put(ask && e.total > 0 ? "Total so far" : "Expected total", 380, 11, { bold: true, right: true }); put(e.total > 0 ? cash(e.total) : "On request", RIGHT, 14, { bold: true, right: true }); y -= 26;
  if (ask) { para(`We will send you the price of the ${ask === 1 ? "item" : `${ask} items`} marked "On request".`, 10, false); y -= 6; }
  if (e.notPriced?.length) { para(`Not in this total: ${e.notPriced.join(", ")}. We give you the price after the site survey.`, 10, false); y -= 6; }
  if (e.separate?.length) {
    room(34 + e.separate.length * 14);
    put("Not included: ask your installer", L, 11, { bold: true }); y -= 16;
    para("The total above is for the equipment only. These are paid separately:", 10, false);
    for (const x of e.separate) para(`- ${x}`, 10, false);
    y -= 6;
  }
  para("This is an estimate. Final prices can change with the site survey, distances and equipment prices on the day. After setup, HotspotPro itself is billed separately as shown on our Pricing page.");
  return doc.blob();
}

/** Downloads the invoice as a PDF. */
export function downloadEstimatePdf(e: PdfEstimate, opt: { currency: string; address: string }) {
  savePdf(estimatePdf(e, opt), e.number);
}
