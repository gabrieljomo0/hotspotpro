// Package performance (Revenue → Packages, and Reports): each figure against one worked out by hand.
// The logic is the dashboard's own file, bundled here so its "@/" imports resolve.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const front = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../frontend");
const out = await build({ entryPoints: [path.join(front, "components/dashboard/revenue/packageResults.ts")], bundle: true, write: false, format: "esm", platform: "node", tsconfig: path.join(front, "tsconfig.json"), logLevel: "error" });
const { packagePerformance, windowBefore } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString("base64")}`);

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
const now = new Date(2026, 11, 10, 12), day = 86_400_000, GB = 1024 ** 3;
const at = (d, h = 9) => new Date(2026, 11, d, h).getTime();
const period = (kind, more = {}) => ({ kind, day: "", month: "", from: "", to: "", timeFrom: "", timeTo: "", ...more });
const pkg = (name, more = {}) => ({ id: name, name, status: "Active", price: "5", fupValue: 10, fupUnit: "GB", limitBy: "both", ...more });
const packages = [pkg("Day"), pkg("Week", { fupValue: null }), pkg("Idle"), pkg("Off", { status: "Disabled" }), pkg("Trial", { freeTrial: true })];
let n = 0;
const v = (packageName, status, more = {}) => ({ code: `C${++n}`, packageName, status, saleType: "Walk-in", generatedAtMs: at(1), ...(status === "Available" ? {} : { usedAtMs: at(5), activatedAtMs: at(5) }), ...more });
const vouchers = [
  // Day: made to sell by hand: 3 sold, 1 waiting, 1 ran out unused.
  v("Day", "Expired", { bytesUsed: 4 * GB }),
  v("Day", "Expired", { bytesUsed: 12 * GB }), // over its limit counts as all of it
  v("Day", "Used", { bytesUsed: 1 * GB, expiresAtMs: at(20) }), // still running: not in the data figure
  v("Day", "Available"),
  v("Day", "Expired", { usedAtMs: undefined, activatedAtMs: undefined }),
  // Bought online: a sale, but not stock.
  v("Day", "Used", { saleType: "Online" }),
  // The time before (30 Nov is inside 9.5 days before 1 Dec): two sales.
  v("Day", "Used", { saleType: "Online", usedAtMs: at(1) - day }),
  v("Day", "Used", { saleType: "Online", usedAtMs: at(1) - 2 * day }),
  // Too long ago for either.
  v("Day", "Used", { saleType: "Online", usedAtMs: at(1) - 25 * day }),
  v("Week", "Expired", { bytesUsed: 6 * GB }),
  v("Week", "Expired", { bytesUsed: 2 * GB }),
  v("Day", "Used", { saleType: "Giveaway" }),
  v("Trial", "Used", { saleType: "Free Trial" }),
  v("Gone", "Used", { usedAtMs: at(1) - 25 * day }), // a deleted package, sold before these dates
  // A sale whose voucher was deleted keeps its details under "last", with data added to it (10 + 10 GB, 5 used).
  v("Day", "Used", { last: { expiresAtMs: at(6), bytesUsed: 5 * GB, extraBytes: 10 * GB } }),
];
const price = { Day: 5, Week: 30, Gone: 9 };
const sales = vouchers.filter((x) => (x.status === "Used" || (x.status === "Expired" && x.usedAtMs)) && !["Giveaway", "Free Trial"].includes(x.saleType)).map((voucher) => ({ voucher, amount: price[voucher.packageName], seller: "o", source: "made" }));
const run = (p, more = {}) => packagePerformance({ packages, vouchers, sales, period: p, now, ...more });
const rows = run(period("month"));
const [week, dayRow, idle] = ["Week", "Day", "Idle"].map((k) => rows.find((r) => r.name === k));

check("most money first; one line for each package on sale; not free trials, switched off or long deleted ones", rows.map((r) => r.name).join() === "Week,Day,Idle", rows.map((r) => r.name));
check("sold and revenue in the dates", dayRow.sold === 5 && dayRow.revenue === 25 && dayRow.online === 5 && week.sold === 2 && week.revenue === 60, dayRow);
check("share of the money", week.share === 71 && dayRow.share === 29 && idle.share === 0, [week.share, dayRow.share]);
check("compared with the same length of time before", dayRow.change === 150 && week.change === "new" && idle.change === null, [dayRow.change, week.change, idle.change]);
check("stock sold: by-hand vouchers only, unused expired ones count as not sold", dayRow.made === 6 && dayRow.madeSold === 4 && dayRow.soldPct === 67, dayRow);
check("data used: finished vouchers only, added data counted, never over 100%", dayRow.finished === 3 && dayRow.dataPct === Math.round((19 / 40) * 100), dayRow);
check("no data limit: data on each finished voucher", week.dataPct === null && week.dataEach === 4 * GB && week.finished === 2, week);
check("a package nobody bought shows zeros, no made-up figures", idle.sold === 0 && idle.soldPct === null && idle.dataPct === null, idle);
check("All time has nothing before it, and shows the deleted package it sold", run(period("all")).every((r) => r.change === null) && run(period("all")).some((r) => r.name === "Gone" && r.soldPct === null));
check("only some hours a day: no comparison", run(period("month", { timeFrom: "08:00", timeTo: "10:00" })).every((r) => r.change === null));
check("a site picked: packages with nothing there are left out", !run(period("month"), { filtered: true }).some((r) => r.name === "Idle"));
const w = windowBefore(period("month"), now);
check("dates still running compare the days so far, not the whole month", w.to === new Date(2026, 11, 1).getTime() && w.to - w.from === now.getTime() - w.to, w);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
