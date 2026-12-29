// The PDFs made in the browser (frontend/lib/pdf.ts, estimatePdf.ts) and the measuring by phone location.
// Run: node scripts/estimate-pdf-test.mjs [file.pdf]
import { build } from "esbuild";
import fs from "node:fs";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 200)}`}`); };
const load = async (entry) => {
  const r = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "neutral", jsx: "automatic", plugins: [{ name: "no-ui", setup(b) { b.onResolve({ filter: /^(react|react\/jsx-runtime|lucide-react)$/ }, () => ({ path: "ui", namespace: "ui" })); b.onLoad({ filter: /.*/, namespace: "ui" }, () => ({ contents: "export const useState=0,jsx=0,jsxs=0,Fragment=0,Loader2=0,MapPin=0,Ruler=0,X=0;" })); } }] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString("base64")}`);
};
const { estimatePdf } = await load("../frontend/lib/estimatePdf.ts");
const { tablePdf, reportPdf } = await load("../frontend/lib/pdf.ts");
const { metresBetween } = await load("../frontend/app/hotspot-plan/PlaceLocation.tsx");
const base = {
  number: "EST-0042", createdAt: "2026-12-27T10:00:00Z", validUntil: "2027-01-10T10:00:00Z", name: "Test (Customer) \\ Café", phone: "0240000000", email: "test@example.com", location: "Madina", region: "Ghana, Greater Accra",
  typeName: "Community outdoor setup with 2 access points", users: 120, summary: { aps: 2, switches: 0, cableMeters: 120, links: 2 }, choices: { landmark: "Behind the clinic", gps: { lat: 5.60372, lng: -0.18696 } },
  lines: [["MikroTik router", 1, 1500], ["Ruijie Reyee RAP6260(G) outdoor access point with a very long name that needs two lines", 2, 2450.5], ["Network cable", 120, 6, "metre"], ["Setup and HotspotPro configuration", 1, 500]].map(([item, qty, price, unit = "piece"]) => ({ item, qty, unit, price, total: qty * price })),
  total: 7621, notPriced: ["Starlink Standard kit with mount"],
};
const opt = { currency: "GHS", address: "Accra, Ghana" };
const bytes = async (e) => Buffer.from(await estimatePdf(e, opt).arrayBuffer()).toString("latin1");
const one = await bytes(base);
check("it is a PDF with one page", one.startsWith("%PDF-1.4") && one.trimEnd().endsWith("%%EOF") && one.includes("/Count 1"));
check("the total, number and place are in it", ["GHS 7,621.00", "EST-0042", "Madina, Ghana, Greater Accra", "Map: 5.60372, -0.18696"].every((s) => one.includes(s)));
const sound = (pdf) => { const x = Number(/startxref\n(\d+)/.exec(pdf)[1]); return pdf.slice(x, x + 4) === "xref" && [...pdf.slice(x).matchAll(/^(\d{10}) 00000 n/gm)].every((m, i) => pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)) && [...pdf.matchAll(/\/Length (\d+) >>\nstream\n/g)].every((m) => pdf.slice(m.index + m[0].length + Number(m[1])).startsWith("\nendstream")); };
const apart = await bytes({ ...base, separate: ["Service charge (installation and setup)", "Transport to your place"] });
check("the charges kept off the invoice are named under the total", sound(apart) && ["(Not included: ask your installer)", "Service charge", "(- Transport to your place)"].every((t) => apart.includes(t)) && !one.includes("Not included"));
const ask = await bytes({ ...base, lines: [...base.lines, { item: "Cudy AP3000", qty: 2, unit: "piece", price: 0, total: 0 }] });
check("an item without a price says On request, and the total says it is not all", sound(ask) && ["(On request)", "(Total so far)", "GHS 7,621.00"].every((t) => ask.includes(t)) && !ask.includes("GHS 0.00") && !one.includes("On request"));
check("brackets and backslashes in a name are safe", one.includes("Test \\(Customer\\) \\\\ Caf\xe9"));
check("every part is where the file says it is", sound(one));
const long = await bytes({ ...base, lines: Array.from({ length: 70 }, (_, i) => ({ item: `Item ${i + 1}`, qty: 1, unit: "piece", price: 10, total: 10 })) });
check("a long list goes on to more pages, with every item", !long.includes("/Count 1 ") && sound(long) && long.includes("(Item 70)") && long.includes("Page 2 of"));
const { invoicePdf, invoiceText } = await load("../frontend/lib/invoicePdf.ts");
const mine = { business: "Kojo Networks", name: "Kojo", phones: ["0240000001", "0200000002"], email: "", address: "Kumasi", logo: "", payTo: "MoMo 0240000001", currency: "GHS" };
const own = { id: "x", number: "INV-0007", date: "2026-12-29", customer: "Ama", phone: "0240000003", place: "Tema", lines: [{ item: "MikroTik hAP ax2", qty: 2, price: 1500 }, { item: "Labour", qty: 1, price: 300 }], discount: 100, total: 3200, note: "50% first" };
const logo = { data: "\xff\xd8\xff\x00\xd9", width: 200, height: 100 };
const invoice = Buffer.from(await invoicePdf(own, mine, logo).arrayBuffer()).toString("latin1");
check("an own invoice: their name, both numbers, logo and the discount", sound(invoice) && ["(Kojo Networks)", "0240000001  /  0200000002".replace("  /  ", " / "), "(INV-0007)", "GHS 3,300.00", "GHS 3,200.00", "(MoMo 0240000001)", "/DCTDecode"].every((t) => invoice.includes(t)), invoice.slice(0, 1500));
check("only the small line at the foot is ours", invoice.split("HotspotPro").length === 2 && ["(Powered by HotspotPro)", "(hotspotpro.jomolin.com)"].every((t) => invoice.includes(t)));
const longOwn = Buffer.from(await invoicePdf({ ...own, lines: Array.from({ length: 60 }, (_, i) => ({ item: `Row ${i + 1}`, qty: 1, price: 1 })) }, mine).arrayBuffer()).toString("latin1");
check("a long own invoice: every row, and the line on every page", sound(longOwn) && longOwn.includes("(Row 60)") && longOwn.split("Powered by").length - 1 === Number(/\/Count (\d+)/.exec(longOwn)[1]));
check("the same in words for WhatsApp", ["*Kojo Networks*", "2 x MikroTik hAP ax2: GHS 3,000.00", "*Total: GHS 3,200.00*"].every((t) => invoiceText(own, mine).includes(t)));
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, scale() {}, fillText() {} }), toDataURL: () => `data:image/jpeg;base64,${Buffer.from([255, 216, 255, 0, 217]).toString("base64")}` }) };
const other = await bytes({ ...base, name: "Иван" });
check("a page with another alphabet is put in as a picture", sound(other) && other.includes("/DCTDecode") && other.includes("/P Do"));
const list = Buffer.from(await tablePdf("Contacts", [["Name", "Phone", "Email", "Type", "Business", "Joined", "Total"], ...Array.from({ length: 300 }, (_, i) => [`Person (${i + 1})`, "+233240000000", `someone.with.a.long.name${i}@example.com`, "Business owner", "A business with quite a long name that wraps", "27 Dec 2026", 1500])]).arrayBuffer()).toString("latin1");
check("a list becomes a sound PDF, headings on every page, every row in it", sound(list) && list.includes("Person \\(300\\)") && list.split("(Business) Tj").length - 1 === Number(/\/Count (\d+)/.exec(list)[1]) && list.includes("(1,500)"));
check("an empty list and one with GH₵ in it are fine", sound(Buffer.from(await tablePdf("None", [["Name", "Paid"]]).arrayBuffer()).toString("latin1")) && Buffer.from(await tablePdf("One", [["Name", "Paid (GH₵)", "Sum"], ["A", "GH₵5.00", 7.5]]).arrayBuffer()).toString("latin1").match(/GHS 5\.00\)|Paid \\\(GHS\\\)|\(7\.50\)/g)?.length === 3);
const report = Buffer.from(await reportPdf("Sales report", "This month", [{ rows: [["Summary", ""], ["Total sales", "1234.50"]] }, { title: "By agent", rows: [["Agent", "Sold"], ["Ama", 3], ["Total", 3]], total: true }, { title: "By site", rows: [["Site", "Sold"]] }]).arrayBuffer()).toString("latin1");
check("a report has every table, a thousands comma, and says when a table is empty", sound(report) && ["(1,234.50)", "(By agent)", "(By site)", "(Nothing in this period.)", "This month"].every((t) => report.includes(t)));
check("distance: a hundredth of a degree north is about 1,112 m", Math.abs(metresBetween({ lat: 5.6, lng: -0.18 }, { lat: 5.61, lng: -0.18 }) - 1112) <= 1);
check("distance: the same spot is 0 m", metresBetween({ lat: 5.6, lng: -0.18 }, { lat: 5.6, lng: -0.18 }) === 0);
if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from(one, "latin1"));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
