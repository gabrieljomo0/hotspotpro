// An installer's own invoice as a PDF: their name, logo and phone numbers on top. See pdf.ts.

import { dayText } from "./dates";
import { newPdf, plain, savePdf, wrap, type PdfPicture, type PutOptions } from "./pdf";

export type InvoiceProfile = { business: string; name: string; phones: string[]; email: string; address: string; logo: string; payTo: string; currency: string };
export type InvoiceLine = { item: string; qty: number; price: number };
export type OwnInvoice = {
  id: string; number: string; date: string; customer: string; phone: string; place: string;
  lines: InvoiceLine[]; discount: number; total: number; note: string;
};

/** Under every invoice: the system, and its address on the next line. */
export const POWERED_BY = ["Powered by HotspotPro", "hotspotpro.jomolin.com"];
export const invoiceCash = (n: number, currency: string) => `${currency} ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function invoicePdf(inv: OwnInvoice, me: InvoiceProfile, logo?: PdfPicture | null): Blob {
  const cash = (n: number) => invoiceCash(n, me.currency);
  const L = 48, RIGHT = 547, doc = newPdf();
  let y = 790;
  const put = (s: string, x: number, size = 10, o: PutOptions = {}) => doc.put(s, x, y, size, o);
  const rule = () => doc.rule(L, RIGHT, y);
  const room = (need: number) => { if (y - need < 60) { doc.addPage(); y = 790; return true; } return false; };
  const para = (s: string, size = 10, grey = false) => { for (const row of s.split("\n")) for (const l of wrap(plain(row), size, RIGHT - L)) { room(14); put(l, L, size, { grey }); y -= size + 4; } };

  // Their own business on the left, the invoice on the right.
  let x = L;
  if (logo) {
    const k = Math.min(90 / logo.width, 56 / logo.height), w = logo.width * k, h = logo.height * k;
    doc.picture(logo, L, 806 - h, w, h);
    x = L + w + 12;
  }
  const names = wrap(plain(me.business), 17, 360 - x);
  const about = [me.name && me.name !== me.business ? me.name : "", me.phones.join("  /  "), me.email, me.address].filter(Boolean).flatMap((s) => wrap(plain(s), 9.5, 360 - x));
  put("INVOICE", RIGHT, 17, { bold: true, right: true });
  doc.put(inv.number, RIGHT, y - 18, 11, { bold: true, right: true });
  doc.put(`Date: ${dayText(inv.date)}`, RIGHT, y - 33, 9.5, { right: true, grey: true });
  for (const n of names) { put(n, x, 17, { bold: true }); y -= 20; }
  y += 4;
  for (const a of about) { put(a, x, 9.5, { grey: true }); y -= 13; }
  y = Math.min(y, 742); rule(); y -= 20;

  put("BILL TO", L, 8, { bold: true, grey: true }); y -= 15;
  [inv.customer, inv.phone, inv.place].filter(Boolean).flatMap((s) => wrap(plain(s), 10, RIGHT - L)).forEach((s, i) => { put(s, L, 10, { bold: i === 0 }); y -= 14; });
  y -= 10;
  const head = () => { put("Item", L, 9, { bold: true, grey: true }); put("Qty", 350, 9, { bold: true, grey: true, right: true }); put("Price", 445, 9, { bold: true, grey: true, right: true }); put("Amount", RIGHT, 9, { bold: true, grey: true, right: true }); y -= 8; rule(); y -= 15; };
  head();
  for (const l of inv.lines) {
    const rows = wrap(plain(l.item), 10, 255);
    if (room(rows.length * 13 + 8)) head();
    put(l.qty.toLocaleString("en-GB"), 350, 10, { right: true }); put(cash(l.price), 445, 10, { right: true }); put(cash(Math.round(l.qty * l.price * 100) / 100), RIGHT, 10, { right: true });
    for (const r of rows) { put(r, L, 10); y -= 13; }
    y += 5; rule(); y -= 15;
  }
  room(60); y -= 4;
  if (inv.discount > 0) {
    put("Subtotal", 400, 10, { right: true, grey: true }); put(cash(inv.total + inv.discount), RIGHT, 10, { right: true }); y -= 16;
    put("Discount", 400, 10, { right: true, grey: true }); put(`-${cash(inv.discount)}`, RIGHT, 10, { right: true }); y -= 20;
  }
  put("Total", 400, 12, { bold: true, right: true }); put(cash(inv.total), RIGHT, 14, { bold: true, right: true }); y -= 30;
  if (me.payTo) { room(34); put("HOW TO PAY", L, 8, { bold: true, grey: true }); y -= 15; para(me.payTo); y -= 8; }
  if (inv.note) { room(34); put("NOTE", L, 8, { bold: true, grey: true }); y -= 15; para(inv.note); }
  POWERED_BY.forEach((s, i) => doc.foot(s, 40 - i * 12));
  return doc.blob();
}

/** The saved logo, ready for the PDF. Null when it cannot be read: the invoice then goes without it. */
async function readLogo(url: string): Promise<PdfPicture | null> {
  const jpeg = /^data:image\/jpeg;base64,(.+)$/.exec(url);
  if (!jpeg) return null;
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { return null; }
  return { data: atob(jpeg[1]!), width: image.naturalWidth, height: image.naturalHeight, image };
}

export const makeInvoicePdf = async (inv: OwnInvoice, me: InvoiceProfile) => invoicePdf(inv, me, me.logo ? await readLogo(me.logo) : null);
export const downloadInvoice = async (inv: OwnInvoice, me: InvoiceProfile) => savePdf(await makeInvoicePdf(inv, me), inv.number);

/** The invoice in words, for WhatsApp. */
export function invoiceText(inv: OwnInvoice, me: InvoiceProfile): string {
  const cash = (n: number) => invoiceCash(n, me.currency);
  return [
    `*${me.business}*`, `Invoice ${inv.number}, ${dayText(inv.date)}`, `For ${inv.customer}`, "",
    ...inv.lines.map((l) => `${l.qty} x ${l.item}: ${cash(Math.round(l.qty * l.price * 100) / 100)}`),
    ...(inv.discount > 0 ? [`Discount: -${cash(inv.discount)}`] : []), `*Total: ${cash(inv.total)}*`,
    ...(me.payTo ? ["", `How to pay: ${me.payTo}`] : []), ...(inv.note ? ["", inv.note] : []), "", me.phones.join(" / "), "", ...POWERED_BY,
  ].join("\n");
}
