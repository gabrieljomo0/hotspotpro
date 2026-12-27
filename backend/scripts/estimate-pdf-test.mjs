// The invoice PDF made in the browser (frontend/lib/estimatePdf.ts) and the measuring by phone location.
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
check("brackets and backslashes in a name are safe", one.includes("Test \\(Customer\\) \\\\ Caf\xe9"));
const sound = (pdf) => { const x = Number(/startxref\n(\d+)/.exec(pdf)[1]); return pdf.slice(x, x + 4) === "xref" && [...pdf.slice(x).matchAll(/^(\d{10}) 00000 n/gm)].every((m, i) => pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)) && [...pdf.matchAll(/\/Length (\d+) >>\nstream\n/g)].every((m) => pdf.slice(m.index + m[0].length + Number(m[1])).startsWith("\nendstream")); };
check("every part is where the file says it is", sound(one));
const long = await bytes({ ...base, lines: Array.from({ length: 70 }, (_, i) => ({ item: `Item ${i + 1}`, qty: 1, unit: "piece", price: 10, total: 10 })) });
check("a long list goes on to more pages, with every item", !long.includes("/Count 1 ") && sound(long) && long.includes("(Item 70)") && long.includes("Page 2 of"));
check("other alphabets are left to the print window", estimatePdf({ ...base, name: "Иван" }, opt) === null && estimatePdf({ ...base, location: "القاهرة" }, opt) === null);
check("distance: a hundredth of a degree north is about 1,112 m", Math.abs(metresBetween({ lat: 5.6, lng: -0.18 }, { lat: 5.61, lng: -0.18 }) - 1112) <= 1);
check("distance: the same spot is 0 m", metresBetween({ lat: 5.6, lng: -0.18 }, { lat: 5.6, lng: -0.18 }) === 0);
if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from(one, "latin1"));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
