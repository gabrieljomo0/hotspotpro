"use client";

// Hotspot Plan: three ways to a numbered invoice (estimate) to print or save as PDF:
//   - a ready-made setup (Community standard with 1, 2, 3 or more access points; Super admin → Hotspot plans);
//   - a setup people build themselves: a make, the items and how many (BuildSetup.tsx; the basic items plus the Shop);
//   - worked out from the kind of place, the number of users and the distance.
// Prices come from Super admin → Website and Shop. The sums match backend/src/server/hotspotPlan.ts and
// planPackages.ts; the server works the invoice out again from its own prices.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, UserRound, Building2, Calculator, Church, Coffee, Download, Home, ListChecks, Package, Printer, School, Wifi, X, type LucideIcon } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { BuildSetup, type Part } from "./BuildSetup";
import { MeasureDistance, PlaceLocation, type Gps } from "./PlaceLocation";
import { SetupCover, SetupGallery, SetupVideo } from "./SetupMedia";
import { BUSINESS_LOCATION } from "@/lib/siteContact";
import { downloadEstimatePdf } from "@/lib/estimatePdf";
import { currencyLabel, platformMoney, usePlatformCurrency } from "@/lib/platformMoney";
import { ShopAccountForm, useShopper } from "@/app/shop/shopAccount";
import { useCart } from "@/app/shop/shopCart";

type Prices = {
  router: number; accessPoint: number; poeSwitch: number; apsPerSwitch: number;
  cablePerMeter: number; cableMetersPerAp: number; validDays: number;
  apReachMeters?: number; maxCableMeters?: number; p2pLink?: number;
  outdoorAccessPoint?: number; starlinkMini?: number; starlinkStandard?: number; starlinkMiniMaxUsers?: number; powerBackup?: number;
  outdoorReachMeters?: number; poe?: number; patchCable?: number; patchPerAp?: number;
  p2mpDevice?: number; sectorDevice?: number; omniDevice?: number;
};
type LinkType = "p2p" | "p2mp" | "sector" | "omni";
type Sub = { id: string; name: string; price: number };
type Choices = {
  place: "indoor" | "outdoor" | "both"; internet: "want" | "have"; starlink: "mini" | "standard" | "auto"; power: "stable" | "cuts";
  buildings?: number; floors?: number; apProductId?: string; routerProductId?: string;
  when?: "now" | "month" | "later" | "checking"; budget?: number; notes?: string; landmark?: string; gps?: Gps;
  linkType?: LinkType; subscriptionId?: string; indoorInfo?: string; videos?: string[]; videoLink?: string;
};
type Per = "job" | "ap" | "switch" | "link" | "run";
const LINK_KEY: Record<LinkType, string> = { p2p: "base:p2pLink", p2mp: "base:p2mp", sector: "base:sector", omni: "base:omni" };
const LINKS: { id: LinkType; title: string; hint: string }[] = [
  { id: "p2p", title: "Point-to-point", hint: "One radio aims at one other" },
  { id: "p2mp", title: "Point-to-multipoint", hint: "One base reaches many points" },
  { id: "sector", title: "120° sector", hint: "Covers a wide slice of the area" },
  { id: "omni", title: "360° omni", hint: "Covers all round the base" },
];
const PLACES: { id: Choices["place"]; title: string; hint: string }[] = [
  { id: "indoor", title: "Indoors", hint: "Rooms, offices, hostel" },
  { id: "outdoor", title: "Outdoors", hint: "Open area, market, community" },
  { id: "both", title: "Both", hint: "Rooms and the compound" },
];
const WHEN: { id: NonNullable<Choices["when"]>; title: string; hint: string }[] = [
  { id: "now", title: "As soon as possible", hint: "Within two weeks" },
  { id: "month", title: "Within a month", hint: "We plan the visit with you" },
  { id: "later", title: "Later this year", hint: "Planning ahead" },
  { id: "checking", title: "Just checking prices", hint: "No date yet" },
];
type Summary = { aps: number; switches: number; cableMeters: number; links: number };
type PlanType = { id: string; name: string; description: string; usersPerAp: number; defaultUsers: number };
type Line = { item: string; qty: number; unit: string; price: number; total: number };
type Estimate = {
  number: string; createdAt: string; validUntil: string; name: string; phone: string; email?: string; location?: string; region?: string;
  choices?: Choices; typeName: string; users: number; mode?: Mode; distance?: number; summary?: Summary; lines: Line[]; total: number; notPriced?: string[]; separate?: string[];
};
type CatalogItem = { key: string; name: string; unit: string; price: number; category: string; photoUrl?: string; base: boolean };
type PlanPackage = {
  id: string; name: string; description: string; aps: number; chooseAps?: boolean; lines: { key: string; qty: number; per: Per }[];
  tier?: string; placeTypeId?: string; users?: number; details?: string; photos?: string[]; videoUrl?: string; from?: number; notPriced?: string[];
};
type Plan = { prices: Prices; types: PlanType[]; packages: PlanPackage[]; catalog: CatalogItem[]; parts: Part[]; makes: string[]; subscriptions?: Sub[]; videoUpload?: boolean; examplePrices?: boolean; separate?: string[]; installers?: boolean };
type Mode = "package" | "custom" | "calculator";

const cedis = (n: number) => platformMoney(n);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
const ICONS: LucideIcon[] = [Coffee, Building2, School, Building2, Church, Home];

// Same sums as backend/src/server/hotspotPlan.ts (estimateLines): users and distance decide the access
// points, cable runs are about half the distance, and points beyond the longest cable run (100 m)
// are reached by wireless point-to-point links.
const round = (n: number) => Math.round(n * 100) / 100;

/** Chosen catalog items as invoice lines (same as toLines in backend/src/server/planPackages.ts). */
function toLines(rows: { key: string; qty: number }[], catalog: Part[], onRequest = false): Line[] {
  const byKey = new Map(catalog.map((c) => [c.key, c]));
  const merged = new Map<string, number>();
  for (const r of rows) {
    const item = byKey.get(r.key);
    if (!item || !(onRequest || item.price > 0) || !(r.qty > 0)) continue;
    merged.set(r.key, (merged.get(r.key) ?? 0) + r.qty);
  }
  return [...merged].map(([key, qty]) => {
    const item = byKey.get(key)!;
    return { item: item.name, qty, unit: item.unit, price: item.price, total: round(item.price * qty) };
  });
}

/** Same as counts in planPackages.ts: link devices from 2 access points, a cable run for each access
 *  point and link device, PoE switches only above 4 access points. */
function counts(aps: number, p: Prices): Record<Per, number> {
  const links = aps >= 2 ? aps : 0;
  return { job: 1, ap: aps, switch: aps > 4 ? Math.ceil(aps / Math.max(1, p.apsPerSwitch)) : 0, link: links, run: aps + links };
}

type Picks = { apProductId?: string; routerProductId?: string; linkType?: LinkType; subscriptionId?: string };
/** Same as applyPicks on the server: the chosen access point, router and link devices, and the subscription with a Starlink. */
function applyPicks(rows: { key: string; qty: number }[], picks: Picks, catalog: CatalogItem[]) {
  const has = (k: string) => catalog.some((c) => c.key === k && c.price > 0);
  const ap = picks.apProductId && has(`shop:${picks.apProductId}`) ? `shop:${picks.apProductId}` : "";
  const router = picks.routerProductId && has(`shop:${picks.routerProductId}`) ? `shop:${picks.routerProductId}` : "";
  const link = picks.linkType && has(LINK_KEY[picks.linkType]) ? LINK_KEY[picks.linkType] : "";
  const out = rows.map((r) => ({
    qty: r.qty,
    key: ap && (r.key === "base:accessPoint" || r.key === "base:outdoorAccessPoint") ? ap
      : router && r.key === "base:router" ? router
      : link && Object.values(LINK_KEY).includes(r.key) ? link
      : r.key,
  }));
  // One subscription for each Starlink.
  const starlink = out.filter((r) => r.key === "base:starlinkStandard" || r.key === "base:starlinkMini").reduce((s, r) => s + r.qty, 0);
  const sub = picks.subscriptionId ? `sub:${picks.subscriptionId}` : "";
  if (starlink && sub && has(sub) && !out.some((r) => r.key === sub)) out.push({ key: sub, qty: starlink });
  return out;
}

/** A ready-made setup for `apsWanted` access points (same as packageLines on the server). */
function packageRows(pkg: PlanPackage, apsWanted: number, p: Prices, picks: Picks = {}, catalog: CatalogItem[] = []) {
  const aps = pkg.chooseAps ? Math.max(pkg.aps, Math.min(500, Math.round(apsWanted) || pkg.aps)) : pkg.aps;
  const n = counts(aps, p);
  const rows = applyPicks(pkg.lines.map((l) => ({ key: l.key, qty: l.qty * (n[l.per] ?? 1) })), picks, catalog);
  const sum = (keys: string[]) => rows.filter((r) => keys.includes(r.key)).reduce((s, r) => s + r.qty, 0);
  const cableMeters = sum(["base:cable"]) + sum(["base:cableRun"]) * Math.max(1, p.cableMetersPerAp);
  return { aps, rows, summary: { aps, switches: sum(["base:poeSwitch"]), cableMeters, links: sum(Object.values(LINK_KEY)) } as Summary };
}

/** Each access point comes with its own router: the plan is counted in full sets. */
const isSets = (pkg: PlanPackage) => pkg.lines.some((l) => l.key === "base:router" && l.per === "ap");
/** Starlink Standard or Mini, from the setup's items. */
const kitOf = (pkg: PlanPackage) => (pkg.lines.some((l) => l.key === "base:starlinkMini") ? "Starlink Mini" : pkg.lines.some((l) => l.key === "base:starlinkStandard") ? "Starlink Standard" : "");

function linesFor(type: PlanType, users: number, p: Prices, distance = 0, choices?: Choices, catalog: CatalogItem[] = [], subs: Sub[] = []) {
  const d = Math.max(0, Math.round(distance) || 0);
  const c = choices ?? { place: "indoor", internet: "have", starlink: "auto", power: "stable" };
  const outside = c.place !== "indoor";
  const reach = outside ? Math.max(10, p.outdoorReachMeters || 300) : Math.max(5, p.apReachMeters || 50);
  const indoorSpots = c.place !== "outdoor" && c.buildings ? c.buildings * (c.floors ?? 1) : 1;
  const aps = Math.max(1, Math.ceil(users / type.usersPerAp), d > 0 ? Math.ceil(d / reach) : 1, indoorSpots);
  const outdoor = c.place === "outdoor" ? aps : c.place === "both" ? Math.ceil(aps / 2) : 0;
  const n = counts(aps, p);
  const maxCable = Math.max(10, p.maxCableMeters || 100);
  const links = outside ? (outdoor >= 2 ? outdoor : 0) : d > maxCable ? 2 * Math.ceil(Math.ceil((aps * (d - maxCable)) / d) / Math.max(1, p.apsPerSwitch)) : 0;
  const runs = aps + links;
  const run = Math.max(1, p.cableMetersPerAp);
  const starlink = c.internet !== "want" ? null
    : c.starlink === "mini" || (c.starlink === "auto" && users <= (p.starlinkMiniMaxUsers ?? 40))
      ? { item: "Starlink Mini kit with mount", price: p.starlinkMini ?? 0 }
      : { item: "Starlink Standard kit with mount", price: p.starlinkStandard ?? 0 };
  const sub = starlink && c.subscriptionId ? subs.find((x) => x.id === c.subscriptionId) : undefined;
  const apPick = c.apProductId ? catalog.find((x) => x.key === `shop:${c.apProductId}`) : undefined;
  const routerPick = c.routerProductId ? catalog.find((x) => x.key === `shop:${c.routerProductId}`) : undefined;
  const linkPrices: Record<LinkType, number> = { p2p: p.p2pLink ?? 0, p2mp: p.p2mpDevice ?? 0, sector: p.sectorDevice ?? 0, omni: p.omniDevice ?? 0 };
  const linkType = c.linkType ?? "p2p";
  const rows = [
    ...(starlink ? [{ item: starlink.item, qty: 1, unit: "piece", price: starlink.price }] : []),
    ...(sub ? [{ item: sub.name, qty: 1, unit: "month", price: sub.price }] : []),
    { item: routerPick?.name ?? "MikroTik router", qty: 1, unit: "piece", price: routerPick?.price ?? p.router },
    ...(apPick
      ? [{ item: apPick.name, qty: aps, unit: "piece", price: apPick.price }]
      : [
          { item: "Wi-Fi access point", qty: aps - outdoor, unit: "piece", price: p.accessPoint },
          { item: "Outdoor Wi-Fi access point", qty: outdoor, unit: "piece", price: p.outdoorAccessPoint || p.accessPoint },
        ]),
    { item: "PoE adapter", qty: aps, unit: "piece", price: p.poe ?? 0 },
    { item: "PoE switch", qty: n.switch, unit: "piece", price: p.poeSwitch },
    { item: catalog.find((x) => x.key === LINK_KEY[linkType])?.name ?? "Point-to-point device", qty: links, unit: "piece", price: linkPrices[linkType] },
    { item: `Network cable (${run} m)`, qty: runs, unit: "piece", price: round(p.cablePerMeter * run) },
    { item: "Short network cable (2-3 m)", qty: aps * Math.max(0, p.patchPerAp ?? 3), unit: "piece", price: p.patchCable ?? 0 },
    { item: "Power backup (UPS)", qty: c.power === "cuts" ? Math.max(1, n.switch) : 0, unit: "piece", price: p.powerBackup ?? 0 },
  ].filter((r) => r.qty > 0 && r.price > 0);
  const lines = rows.map((r) => ({ ...r, total: Math.round(r.qty * r.price * 100) / 100 }));
  const notPriced = [
    ...(starlink && !(starlink.price > 0) ? [starlink.item] : []),
    ...(links > 0 && !(linkPrices[linkType] > 0) ? [LINKS.find((l) => l.id === linkType)?.title ?? "Link devices"] : []),
  ];
  return { aps, notPriced, summary: { aps, switches: n.switch, cableMeters: runs * run, links } as Summary, lines, total: lines.reduce((s, l) => s + l.total, 0), linkUnpriced: links > 0 && !(linkPrices[linkType] > 0) };
}

/** What the setup needs, in a row of small figures. */
function NeedsRow({ s, distance }: { s: Summary; distance?: number }) {
  const items = [
    { label: "Access points", value: s.aps.toLocaleString(undefined) },
    ...(s.links > 0 ? [{ label: "Link devices", value: s.links.toLocaleString(undefined) }] : []),
    { label: "Network cable", value: `${s.cableMeters.toLocaleString(undefined)} m` },
    ...(s.switches > 0 ? [{ label: "PoE switches", value: s.switches.toLocaleString(undefined) }] : []),
    ...(distance === undefined ? [] : [{ label: "Area covered", value: distance > 0 ? `${distance.toLocaleString(undefined)} m` : "One building" }]),
  ];
  return (
    <div className={`grid grid-cols-2 gap-2 ${items.length >= 5 ? "sm:grid-cols-5" : items.length === 4 ? "sm:grid-cols-4" : items.length === 3 ? "sm:grid-cols-3" : ""}`} data-testid="plan-needs">
      {items.map((i) => (
        <div key={i.label} className="rounded-lg border border-line bg-surface px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">{i.label}</p>
          <p className="text-lg font-black">{i.value}</p>
        </div>
      ))}
    </div>
  );
}

/** What the total leaves out because it has no price yet. */
function NotPriced({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return <p className="mt-3 rounded-lg bg-tint px-3 py-2 text-sm" data-testid="plan-not-priced"><strong>Not in this total:</strong> {items.join(", ")}. We give you the price after the site survey.</p>;
}

/** The charges the invoice leaves out: the customer agrees them with the installer. */
function Separate({ items, installers }: { items?: string[]; installers?: boolean }) {
  if (!items?.length) return null;
  return (
    <div className="mt-4 break-inside-avoid rounded-lg border border-line bg-soft/60 px-4 py-3 text-sm" data-testid="plan-separate">
      <p className="font-bold">Not included: ask your installer</p>
      <p className="mt-1 text-muted">The total above is for the equipment only. These are paid separately:</p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">{items.map((x) => <li key={x}>{x}</li>)}</ul>
      {installers && <Link href="/installers" className="mt-2 inline-block font-bold underline print:hidden">Find an installer</Link>}
    </div>
  );
}

/** The items with their prices. One without a price yet says "On request", and the total says it is not all. */
function LinesTable({ lines, total }: { lines: Line[]; total: number }) {
  const ask = lines.filter((l) => !(l.price > 0)).length;
  return (<>
    <table className="w-full text-left text-xs sm:text-sm">
      <thead className="border-b border-line text-muted">
        <tr>
          <th className="py-2 pr-2 font-semibold">Item</th>
          <th className="py-2 pr-2 text-right font-semibold">Qty</th>
          <th className="py-2 pr-2 text-right font-semibold">Price</th>
          <th className="py-2 text-right font-semibold">Amount</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.item} className="border-b border-line">
            <td className="py-2.5 pr-2">{l.item}</td>
            <td className="whitespace-nowrap py-2.5 pr-2 text-right">{l.qty.toLocaleString(undefined)} {l.unit === "metre" ? "m" : ""}</td>
            <td className="whitespace-nowrap py-2.5 pr-2 text-right">{l.price > 0 ? cedis(l.price) : ""}</td>
            <td className="whitespace-nowrap py-2.5 text-right font-semibold">{l.price > 0 ? cedis(l.total) : "On request"}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={2} className="pr-3 pt-4 text-right font-bold">{ask && total > 0 ? "Total so far" : "Expected total"}</td>
          <td colSpan={2} className="whitespace-nowrap pt-4 text-right text-xl font-black" data-testid="plan-total">{total > 0 ? cedis(total) : "On request"}</td>
        </tr>
      </tfoot>
    </table>
    {ask > 0 && <p className="mt-3 rounded-lg bg-tint px-3 py-2 text-sm" data-testid="plan-on-request">We will send you the price of the {ask === 1 ? "item" : `${ask} items`} marked &quot;On request&quot;.</p>}
  </>);
}

function choiceText(c: Choices) {
  return [
    c.place === "outdoor" ? "Outdoors" : c.place === "both" ? "Indoors and outdoors" : "Indoors",
    c.buildings ? `${c.buildings} building${c.buildings === 1 ? "" : "s"}${c.floors ? `, ${c.floors} floor${c.floors === 1 ? "" : "s"}` : ""}` : "",
    c.internet === "want" ? `Starlink (${c.starlink === "auto" ? "chosen for you" : c.starlink === "mini" ? "Mini" : "Standard"})` : "Own internet",
    c.power === "cuts" ? "Power backup" : "",
  ].filter(Boolean).join(" · ");
}

/** One answer card (a radio button that looks like a card). */
function ChoiceCard({ on, title, hint, onPick, testid }: { on: boolean; title: string; hint: string; onPick: () => void; testid?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      data-testid={testid}
      className={`flex items-start gap-3 rounded-lg border p-4 text-left transition ${on ? "border-primary bg-tint ring-2 ring-primary" : "border-line hover:border-line-strong"}`}
    >
      <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 ${on ? "border-ink" : "border-line-strong"}`}>
        {on && <span className="h-2 w-2 rounded-full bg-ink" />}
      </span>
      <span>
        <span className="block font-bold">{title}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
    </button>
  );
}

/** Pick one item by its photo (access points, routers), or let us recommend one. */
function PhotoPicker({ items, value, onPick, none, testid }: { items: CatalogItem[]; value?: string; onPick: (id?: string) => void; none: string; testid: string }) {
  const card = (on: boolean) => `flex flex-col overflow-hidden rounded-lg border text-left transition ${on ? "border-primary ring-2 ring-primary" : "border-line hover:border-line-strong"}`;
  return (
    <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup">
      <button type="button" role="radio" aria-checked={!value} onClick={() => onPick(undefined)} className={card(!value)} data-testid={testid}>
        <span className="grid h-28 place-items-center bg-soft text-muted"><Wifi size={28} /></span>
        <span className="p-3 text-sm font-bold">{none}</span>
      </button>
      {items.map((c) => {
        const id = c.key.slice(5);
        return (
          <button key={c.key} type="button" role="radio" aria-checked={value === id} onClick={() => onPick(id)} className={card(value === id)} data-testid={testid}>
            {c.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.photoUrl} alt="" className="h-28 w-full bg-white object-contain p-2" loading="lazy" />
            ) : (
              <span className="grid h-28 place-items-center bg-soft text-muted"><Wifi size={28} /></span>
            )}
            <span className="p-3">
              <span className="block text-sm font-bold leading-5">{c.name}</span>
              <span className="block text-sm text-muted">{cedis(c.price)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Short videos of the place: straight from the phone to the file store, or a link. */
function PlaceVideos({ choices, setChoice, upload }: { choices: Choices; setChoice: (c: Partial<Choices>) => void; upload: boolean }) {
  const [sending, setSending] = useState<{ name: string; pct: number } | null>(null);
  const [error, setError] = useState("");
  const videos = choices.videos ?? [];
  async function send(file: File) {
    setError("");
    if (file.size > 50 * 1024 * 1024) { setError("That video is bigger than 50 MB. Send a shorter one."); return; }
    setSending({ name: file.name, pct: 0 });
    try {
      const r = await fetch("/api/plan/video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: file.type, size: file.size }) });
      const d = (await r.json().catch(() => ({}))) as { message?: string; path?: string; uploadUrl?: string };
      if (!r.ok || !d.path || !d.uploadUrl) { setError(d.message || "Could not send the video."); return; }
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open("PUT", d.uploadUrl!);
        x.setRequestHeader("content-type", file.type);
        x.upload.onprogress = (e) => { if (e.lengthComputable) setSending({ name: file.name, pct: Math.round((e.loaded / e.total) * 100) }); };
        x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(String(x.status))));
        x.onerror = () => reject(new Error("network"));
        x.send(file);
      });
      setChoice({ videos: [...videos, d.path] });
    } catch {
      setError("The video did not go through. Check your connection and try again.");
    } finally {
      setSending(null);
    }
  }
  return (
    <div className="mt-3 grid gap-3">
      {upload && (
        <div>
          <p className="text-sm font-semibold">Short videos of the place (optional, up to 3)</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {videos.map((v, i) => (
              <span key={v} className="inline-flex items-center gap-1 rounded-full bg-tint px-3 py-1 text-xs font-semibold">
                Video {i + 1} sent
                <button type="button" aria-label={`Remove video ${i + 1}`} onClick={() => setChoice({ videos: videos.filter((x) => x !== v) })}><X size={12} /></button>
              </span>
            ))}
            {videos.length < 3 && !sending && (
              <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-line-strong px-4 text-sm font-bold hover:bg-soft">
                Add a video
                <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send(f); }} data-testid="plan-video-file" />
              </label>
            )}
            {sending && <span className="text-sm text-muted">Sending {sending.name}… {sending.pct}%</span>}
          </div>
          {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
        </div>
      )}
      <label className="text-sm font-semibold">{upload ? "Or a link to a video" : "A link to a video of the place"} (optional)
        <input type="url" className={`${field} mt-1`} placeholder="https://… (Google Drive, YouTube, WhatsApp)" maxLength={300} value={choices.videoLink ?? ""} onChange={(e) => setChoice({ videoLink: e.target.value || undefined })} data-testid="plan-video-link" />
      </label>
    </div>
  );
}

export function HotspotPlan() {
  const currency = usePlatformCurrency();
  const { lines: cart } = useCart();
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>("package");
  const [packageId, setPackageId] = useState("");
  const [moreAps, setMoreAps] = useState(4);
  /** Chosen items and how many of each, the make and the users, for "Build my own setup". */
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [make, setMake] = useState("");
  const [ownUsers, setOwnUsers] = useState(0);
  const [placeFilter, setPlaceFilter] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [kitFilter, setKitFilter] = useState("");
  const [detailsOf, setDetailsOf] = useState<PlanPackage | null>(null);
  const [typeId, setTypeId] = useState("");
  const [users, setUsers] = useState(20);
  const [distance, setDistance] = useState(0);
  const { shopper, setAnswer } = useShopper();
  // Name and phone start as in the shop account; they can be changed for this invoice.
  const [typedName, setName] = useState<string | null>(null);
  const [typedPhone, setPhone] = useState<string | null>(null);
  const name = typedName ?? shopper?.name ?? "", phone = typedPhone ?? shopper?.phone ?? "";
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [region, setRegion] = useState("");
  const [choices, setChoices] = useState<Choices>({ place: "indoor", internet: "have", starlink: "auto", power: "stable" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invoice, setInvoice] = useState<Estimate | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/plan?parts=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: (Plan & { open: boolean }) | null) => {
        if (cancelled) return;
        const p = d?.open ? { ...d, parts: d.parts ?? [], makes: d.makes ?? [] } : null;
        setPlan(p);
        if (p?.types[0]) { setTypeId(p.types[0].id); setUsers(p.types[0].defaultUsers); }
        // ?setup=<id> (from the landing page) opens that setup; ?build=1 (&make=Cudy) opens "Build my own setup"; ?design=1 "Work it out for me".
        const q = new URLSearchParams(window.location.search);
        const wanted = p?.packages.find((k) => k.id === q.get("setup")) ?? p?.packages[0];
        if (wanted) { setPackageId(wanted.id); setMoreAps(wanted.aps); }
        if (p && q.get("design")) setMode("calculator");
        if (p && (q.get("cart") || q.get("build"))) setMode("custom");
        const m = p?.makes.find((x) => x.toLowerCase() === q.get("make")?.toLowerCase());
        if (m) setMake(m);
        if (p && !p.packages.length) setMode("custom");
      })
      .catch(() => { if (!cancelled) setPlan(null); });
    return () => { cancelled = true; };
  }, []);

  // ?cart=1 (from the Shop's cart): start with what is in the cart, once.
  const [cartUsed, setCartUsed] = useState(false);
  if (plan && cart.length && !cartUsed) {
    setCartUsed(true);
    if (new URLSearchParams(window.location.search).get("cart")) {
      setPicked(Object.fromEntries(cart.filter((l) => plan.parts.some((c) => c.key === `shop:${l.productId}`)).map((l) => [`shop:${l.productId}`, l.qty])));
    }
  }

  const type = plan?.types.find((t) => t.id === typeId);
  const estimate = useMemo(() => (plan && type ? linesFor(type, Math.max(1, users || 1), plan.prices, distance, choices, plan.catalog, plan.subscriptions) : null), [plan, type, users, distance, choices]);
  const pkg = plan?.packages.find((p) => p.id === packageId);
  const fromPackage = useMemo(() => {
    if (!plan || !pkg) return null;
    const r = packageRows(pkg, moreAps, plan.prices, choices, plan.catalog);
    const lines = toLines(r.rows, plan.catalog);
    return { ...r, lines, total: round(lines.reduce((s, l) => s + l.total, 0)) };
  }, [plan, pkg, moreAps, choices]);
  const fromPicked = useMemo(() => {
    if (!plan) return null;
    const lines = toLines(Object.entries(picked).map(([key, qty]) => ({ key, qty })), plan.parts, true);
    return { lines, total: round(lines.reduce((s, l) => s + l.total, 0)) };
  }, [plan, picked]);
  const current = mode === "package" ? fromPackage : mode === "custom" ? fromPicked : estimate;
  const setChoice = (patch: Partial<Choices>) => setChoices((c) => ({ ...c, ...patch }));
  const kits = plan ? ([
    (plan.prices.starlinkMini ?? 0) > 0 && { id: "mini", title: "Starlink Mini", hint: "Small, low power, for fewer users" },
    (plan.prices.starlinkStandard ?? 0) > 0 && { id: "standard", title: "Starlink Standard", hint: "More speed and more users" },
  ].filter(Boolean) as { id: "mini" | "standard"; title: string; hint: string }[]) : [];
  const backupOn = (plan?.prices.powerBackup ?? 0) > 0;
  const apChoices = (plan?.catalog ?? []).filter((c) => !c.base && c.category === "Access points");
  const routerChoices = (plan?.catalog ?? []).filter((c) => !c.base && c.category === "Routers");
  const linkPrice: Record<LinkType, number> = { p2p: plan?.prices.p2pLink ?? 0, p2mp: plan?.prices.p2mpDevice ?? 0, sector: plan?.prices.sectorDevice ?? 0, omni: plan?.prices.omniDevice ?? 0 };
  const linkKinds = LINKS.filter((l) => linkPrice[l.id] > 0);
  const subs = plan?.subscriptions ?? [];
  const reach = plan?.prices.outdoorReachMeters ?? 300;
  const pkgHasStarlink = !!pkg && !!kitOf(pkg);
  const linksNeeded = mode === "package" ? (fromPackage?.summary.links ?? 0) > 0 : (estimate?.summary.links ?? 0) > 0;

  /** Access point, router and link devices (shared by "Ready-made setup" and "Work it out for me"). */
  const equipment = (
    <>
      {apChoices.length > 0 && (
        <>
          <p className="mt-4 text-sm font-bold">Which access point?</p>
          <PhotoPicker items={apChoices} value={choices.apProductId} onPick={(id) => setChoice({ apProductId: id })} none="Recommend one for me" testid="plan-ap-model" />
        </>
      )}
      {routerChoices.length > 0 && (
        <>
          <p className="mt-5 text-sm font-bold">Which router? <span className="font-normal text-muted">(optional: MikroTik or another)</span></p>
          <PhotoPicker items={routerChoices} value={choices.routerProductId} onPick={(id) => setChoice({ routerProductId: id })} none="Choose for me" testid="plan-router-model" />
        </>
      )}
      {linksNeeded && linkKinds.length > 1 && (
        <>
          <p className="mt-5 text-sm font-bold">How should the access points be linked?</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Link devices">
            {linkKinds.map((l) => (
              <ChoiceCard key={l.id} on={(choices.linkType ?? "p2p") === l.id} title={l.title} hint={`${l.hint} · ${cedis(linkPrice[l.id])} each`} onPick={() => setChoice({ linkType: l.id })} testid="plan-link-type" />
            ))}
          </div>
        </>
      )}
    </>
  );
  const subPicker = subs.length > 0 && (
    <>
      <p className="mt-4 text-sm font-bold">Starlink monthly subscription</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Starlink subscription">
        {subs.map((x) => <ChoiceCard key={x.id} on={choices.subscriptionId === x.id} title={cedis(x.price)} hint={`${x.name.replace(/\s*\(GH₵[^)]*\)/, "")} · a month`} onPick={() => setChoice({ subscriptionId: x.id })} testid="plan-subscription" />)}
        <ChoiceCard on={!choices.subscriptionId} title="Not now" hint="I'll pay it myself" onPick={() => setChoice({ subscriptionId: undefined })} testid="plan-subscription" />
      </div>
    </>
  );
  let step = 0;
  const n = () => ++step;

  /** Start "Build my own setup" from the chosen setup, to add or take away items. */
  function editSetup() {
    if (!fromPackage) return;
    const next: Record<string, number> = {};
    for (const r of fromPackage.rows) if (plan?.parts.some((c) => c.key === r.key)) next[r.key] = (next[r.key] ?? 0) + r.qty;
    setPicked(next);
    setMode("custom");
  }

  async function getInvoice(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/plan/estimate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name, phone, email, location, region,
          ...(mode === "package"
            ? { mode, packageId, aps: moreAps, choices }
            : mode === "custom"
              ? { mode, make, users: ownUsers, items: Object.entries(picked).map(([key, qty]) => ({ key, qty })), choices: { place: choices.place, gps: choices.gps, when: choices.when, budget: choices.budget, notes: choices.notes } }
              : { typeId, users, distance, choices }),
        }),
      });
      const d = (await r.json().catch(() => ({}))) as { message?: string; estimate?: Estimate; needAccount?: boolean };
      if (d.needAccount) { setAnswer({ customer: null, history: [] }); window.scrollTo({ top: 0 }); return; }
      if (!r.ok || !d.estimate) { setError(d.message || "Something went wrong. Try again."); return; }
      setInvoice(d.estimate);
      window.scrollTo({ top: 0 });
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-4 px-5 lg:px-8">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
          <span>
            <span className="block text-xl font-bold leading-none">HotspotPro</span>
            <span className="mt-1 block text-xs text-muted">Hotspot Plan</span>
          </span>
        </Link>
        <Link href="/" className="ml-auto hidden items-center gap-2 text-sm font-medium text-muted hover:underline sm:flex">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <Link href="/shop/account" aria-label="My shop account" className="ml-auto inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold hover:bg-soft sm:ml-2">
          <UserRound size={18} /> <span className="hidden sm:inline">Account</span>
        </Link>
      </div>
    </header>
  );

  if (invoice) {
    return (
      <main className="min-h-screen bg-soft text-ink print:bg-white">
        {header}
        <div className="mx-auto max-w-3xl px-4 py-10 print:p-0">
          <div className="mb-4 flex flex-wrap gap-2 print:hidden">
            <button type="button" onClick={() => downloadEstimatePdf(invoice, { currency, address: BUSINESS_LOCATION })} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="invoice-pdf">
              <Download size={16} /> Download PDF
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-5 py-3 text-sm font-semibold hover:bg-soft">
              <Printer size={16} /> Print
            </button>
            <button type="button" onClick={() => setInvoice(null)} className="rounded-lg border border-line-strong bg-surface px-5 py-3 text-sm font-semibold hover:bg-soft">
              Make another plan
            </button>
          </div>
          <article className="rounded-lg border border-line bg-surface p-8 print:border-0 print:p-0" data-testid="invoice">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
              <div>
                <p className="flex items-center gap-2 text-xl font-black"><Wifi size={22} /> HotspotPro</p>
                <p className="mt-1 text-sm text-muted">{BUSINESS_LOCATION}</p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-black">Invoice (estimate)</p>
                <p className="mt-1 text-sm font-semibold">{invoice.number}</p>
                <p className="text-sm text-muted">Date: {day(invoice.createdAt)}</p>
                <p className="text-sm text-muted">Valid until: {day(invoice.validUntil)}</p>
              </div>
            </div>
            <div className="grid gap-6 border-b border-line py-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted">For</p>
                <p className="mt-1 font-semibold">{invoice.name}</p>
                <p className="text-sm">{invoice.phone}</p>
                {invoice.email && <p className="text-sm">{invoice.email}</p>}
                {(invoice.location || invoice.region) && <p className="text-sm">{[invoice.location, invoice.region].filter(Boolean).join(", ")}</p>}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted">Hotspot</p>
                <p className="mt-1 font-semibold">{invoice.typeName}</p>
                {invoice.users > 0 && <p className="text-sm">{invoice.users.toLocaleString(undefined)} users</p>}
                {(!invoice.mode || invoice.mode === "calculator") && (
                  <p className="text-sm">{invoice.distance ? `Spread over about ${invoice.distance.toLocaleString(undefined)} m` : "One building"}</p>
                )}
                {invoice.choices && (!invoice.mode || invoice.mode === "calculator") && <p className="text-sm">{choiceText(invoice.choices)}</p>}
                {!!invoice.choices?.videos?.length && <p className="text-sm">{invoice.choices.videos.length} video{invoice.choices.videos.length === 1 ? "" : "s"} of the place sent</p>}
                {invoice.choices?.landmark && <p className="text-sm">{invoice.choices.landmark}</p>}
                {invoice.choices?.gps && <p className="text-sm">Map: {invoice.choices.gps.lat}, {invoice.choices.gps.lng}</p>}
                {invoice.choices?.when && <p className="text-sm">Wanted: {WHEN.find((w) => w.id === invoice.choices!.when)?.title}</p>}
                {invoice.mode === "custom" && invoice.choices && <p className="text-sm">{invoice.choices.place === "both" ? "Indoors and outdoors" : invoice.choices.place === "outdoor" ? "Outdoors" : "Indoors"}{invoice.choices.budget ? ` · Budget ${platformMoney(invoice.choices.budget, 0)}` : ""}</p>}
                {invoice.mode === "custom" && invoice.choices?.notes && <p className="whitespace-pre-line text-sm">{invoice.choices.notes}</p>}
                {invoice.mode === "custom" && <p className="text-sm">{invoice.lines.length} item{invoice.lines.length === 1 ? "" : "s"} chosen</p>}
              </div>
            </div>
            {invoice.summary && (
              <div className="border-b border-line py-6">
                <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">What the setup needs</p>
                <NeedsRow s={invoice.summary} distance={invoice.mode === "package" ? undefined : invoice.distance ?? 0} />
              </div>
            )}
            <div className="py-6">
              <LinesTable lines={invoice.lines} total={invoice.total} />
              <NotPriced items={invoice.notPriced} />
              <Separate items={invoice.separate} installers={plan?.installers} />
            </div>
            <p className="border-t border-line pt-4 text-xs leading-5 text-muted">
              This is an estimate. Final prices can change with the site survey, distances and equipment prices on the day.
              After setup, HotspotPro itself is billed separately as shown on our Pricing page.
            </p>
          </article>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-surface text-ink">
      {header}
      <section className="bg-soft py-12">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">Hotspot Plan</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight md:text-5xl">What will your hotspot cost?</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Pick a ready-made setup, build your own with the make and items you want, or let us work it out from your
            users and distance. Then get an invoice you can print or save.
          </p>
        </div>
      </section>

      {plan === undefined || (plan && shopper === undefined) ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : plan === null || !current ? (
        <p className="py-16 text-center text-muted">Hotspot Plan is not available right now.</p>
      ) : !shopper ? (
        <div className="mx-auto max-w-lg px-4 py-10 sm:px-5">
          <ShopAccountForm title="First, your name and number" hint="Then you can see the setups and prices and get your invoice. No password needed." button="See the plans" onDone={setAnswer} />
        </div>
      ) : (
        <div className="mx-auto grid max-w-[1300px] gap-10 px-5 py-12 [&>*]:min-w-0 lg:grid-cols-[3fr_2fr] lg:px-8">
          <div>
            <div className="mb-8 grid gap-2 sm:grid-cols-3" role="tablist" aria-label="How to make your invoice">
              {([
                { id: "package", label: "Ready-made setup", hint: "Pick one of ours", Icon: Package, off: !plan.packages.length },
                { id: "custom", label: "Build my own setup", hint: "Pick the make and the items", Icon: ListChecks, off: false },
                { id: "calculator", label: "Work it out for me", hint: "Tell us about your site", Icon: Calculator, off: !plan.types.length },
              ] as const).filter((t) => !t.off).map(({ id, label, hint, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => setMode(id)}
                  data-testid={`plan-mode-${id}`}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left transition ${mode === id ? "border-primary bg-tint ring-2 ring-primary" : "border-line hover:border-line-strong"}`}
                >
                  <Icon size={20} className="shrink-0" />
                  <span>
                    <span className="block text-sm font-bold">{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                </button>
              ))}
            </div>

            <h2 className="text-xl font-black">{n()}. Where is it?</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input className={field} placeholder="City, town or area" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Town or area" data-testid="plan-location" />
              <input className={field} placeholder="Country and region or state" value={region} onChange={(e) => setRegion(e.target.value)} maxLength={60} aria-label="Country and region or state" data-testid="plan-region" />
              {mode === "calculator" && (
                <input className={`${field} sm:col-span-2`} placeholder="Landmark or GPS address (optional), e.g. behind the clinic, GA-123-4567" value={choices.landmark ?? ""} onChange={(e) => setChoice({ landmark: e.target.value })} maxLength={160} aria-label="Landmark or GPS address" />
              )}
              <PlaceLocation gps={choices.gps} onGps={(gps) => setChoice({ gps })} />
            </div>

            {mode === "package" && pkg && fromPackage && (
              <>
                <h2 className="mt-8 text-xl font-black">{n()}. Choose a setup</h2>
                {(() => {
                  const places = plan.types.filter((t) => plan.packages.some((k) => k.placeTypeId === t.id));
                  const tiers = [...new Set(plan.packages.map((k) => k.tier).filter(Boolean))] as string[];
                  const kitList = [...new Set(plan.packages.map(kitOf).filter(Boolean))];
                  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-primary bg-tint ring-1 ring-primary" : "border-line hover:border-line-strong"}`;
                  return (places.length > 1 || tiers.length > 1 || kitList.length > 1) ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {kitList.length > 1 && (
                        <>
                          <button type="button" className={chip(!kitFilter)} onClick={() => setKitFilter("")}>Any Starlink</button>
                          {kitList.map((k) => <button key={k} type="button" className={chip(kitFilter === k)} onClick={() => setKitFilter(k)} data-testid="plan-kit-filter">{k}</button>)}
                          <span className="mx-1 w-px self-stretch bg-line" />
                        </>
                      )}
                      {places.length > 1 && (
                        <>
                          <button type="button" className={chip(!placeFilter)} onClick={() => setPlaceFilter("")}>Every place</button>
                          {places.map((t) => <button key={t.id} type="button" className={chip(placeFilter === t.id)} onClick={() => setPlaceFilter(t.id)}>{t.name}</button>)}
                        </>
                      )}
                      {tiers.length > 1 && (
                        <>
                          <span className="mx-1 w-px self-stretch bg-line" />
                          <button type="button" className={chip(!tierFilter)} onClick={() => setTierFilter("")}>Every level</button>
                          {tiers.map((t) => <button key={t} type="button" className={chip(tierFilter === t)} onClick={() => setTierFilter(t)} data-testid="plan-tier-filter">{t}</button>)}
                        </>
                      )}
                    </div>
                  ) : null;
                })()}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {plan.packages.filter((p) => (!placeFilter || p.placeTypeId === placeFilter) && (!tierFilter || p.tier === tierFilter) && (!kitFilter || kitOf(p) === kitFilter)).map((p) => {
                    const on = p.id === packageId;
                    const r = packageRows(p, p.aps, plan.prices, {}, plan.catalog);
                    const t = toLines(r.rows, plan.catalog).reduce((s, l) => s + l.total, 0);
                    const place = plan.types.find((x) => x.id === p.placeTypeId)?.name;
                    return (
                      <div
                        key={p.id}
                        data-testid="plan-package"
                        className={`flex flex-col overflow-hidden rounded-lg border transition ${on ? "border-primary ring-2 ring-primary" : "border-line hover:border-line-strong"}`}
                      >
                        <button type="button" onClick={() => { setPackageId(p.id); setMoreAps(p.aps); }} aria-pressed={on} className="text-left">
                          <SetupCover photos={p.photos} alt={p.name} className="h-36" />
                          <span className="block p-4 pb-2">
                            <span className="flex flex-wrap gap-1.5">
                              {p.tier && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">{p.tier}</span>}
                              {place && place !== p.tier && <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-ink">{place}</span>}
                              {p.users && <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-semibold text-ink-2">About {p.users.toLocaleString(undefined)} users</span>}
                            </span>
                            <span className="mt-2 block font-bold">{p.name}</span>
                            {p.description && <span className="mt-0.5 block text-sm text-muted">{p.description}</span>}
                            <span className="mt-2 block text-lg font-black">{p.chooseAps ? "From " : ""}{cedis(t)}</span>
                            {!!p.notPriced?.length && <span className="block text-xs text-muted">Without: {p.notPriced.join(", ")}</span>}
                          </span>
                        </button>
                        <div className="mt-auto flex gap-2 px-4 pb-4">
                          <button type="button" onClick={() => { setPackageId(p.id); setMoreAps(p.aps); }} className={`h-10 flex-1 rounded-lg text-sm font-bold ${on ? "bg-ink text-surface" : "bg-primary text-on-primary hover:bg-primary-hover"}`}>
                            {on ? "Chosen" : "Choose"}
                          </button>
                          <button type="button" onClick={() => setDetailsOf(p)} className="h-10 flex-1 rounded-lg border border-line-strong text-sm font-bold hover:bg-soft" data-testid="plan-package-details">
                            See details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {pkg.chooseAps && (
                  <>
                    <h2 className="mt-8 text-xl font-black">{n()}. How many {isSets(pkg) ? "setups" : "access points"}?</h2>
                    <div className="mt-4 flex flex-wrap items-center gap-4">
                      <input type="range" min={pkg.aps} max={Math.max(30, pkg.aps * 4)} value={Math.min(moreAps, Math.max(30, pkg.aps * 4))} onChange={(e) => setMoreAps(Number(e.target.value))} className="w-full max-w-md accent-[var(--color-primary)]" aria-label={isSets(pkg) ? "Number of setups" : "Number of access points"} />
                      <input type="number" min={pkg.aps} max={500} value={moreAps} onChange={(e) => setMoreAps(Math.max(pkg.aps, Math.min(500, Number(e.target.value) || pkg.aps)))} className={`${field} w-28`} data-testid="plan-aps" />
                    </div>
                  </>
                )}
                <div className="mt-6">
                  <p className="mb-2 text-sm font-bold">What the setup needs</p>
                  <NeedsRow s={fromPackage.summary} />
                  <button type="button" onClick={editSetup} className="mt-3 text-sm font-bold underline" data-testid="plan-edit-setup">
                    Add or take away items from this setup
                  </button>
                </div>
                {(apChoices.length > 0 || routerChoices.length > 0 || (linksNeeded && linkKinds.length > 1) || (pkgHasStarlink && subs.length > 0)) && (
                  <>
                    <h2 className="mt-8 text-xl font-black">{n()}. Your equipment</h2>
                    {equipment}
                    {pkgHasStarlink && subPicker}
                  </>
                )}
                <h2 className="mt-8 text-xl font-black">{n()}. Show us the place</h2>
                <label className="mt-4 block text-sm font-semibold">What does the place look like? (optional)
                  <textarea className="mt-1 min-h-20 w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-focus" maxLength={1000} value={choices.indoorInfo ?? ""} onChange={(e) => setChoice({ indoorInfo: e.target.value || undefined })} placeholder="e.g. open land with a few houses, a 2-storey hostel, tall trees near the road…" data-testid="plan-indoor-info" />
                </label>
                <PlaceVideos choices={choices} setChoice={setChoice} upload={!!plan.videoUpload} />
              </>
            )}

            {mode === "custom" && (
              <>
                <BuildSetup parts={plan.parts} makes={plan.makes} make={make} onMake={setMake} picked={picked} onPicked={setPicked} cableStart={plan.prices.cableMetersPerAp} steps={[n(), n()]} />
                <h2 className="mt-8 text-xl font-black">{n()}. Tell us more</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Indoors, outdoors or both">
                  {PLACES.map((p) => <ChoiceCard key={p.id} on={choices.place === p.id} title={p.title} hint={p.hint} onPick={() => setChoice({ place: p.id })} testid="build-place" />)}
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <label className="text-sm font-semibold">About how many users? (optional)
                    <input type="number" min={1} max={100000} className={`${field} mt-1`} value={ownUsers || ""} placeholder="e.g. 40" onChange={(e) => setOwnUsers(Math.max(0, Math.min(100000, Math.round(Number(e.target.value)) || 0)))} data-testid="build-users" />
                  </label>
                  <label className="text-sm font-semibold">When do you want it? (optional)
                    <select className={`${field} mt-1`} value={choices.when ?? ""} onChange={(e) => setChoice({ when: (e.target.value || undefined) as Choices["when"] })} data-testid="build-when">
                      <option value="">Not decided</option>
                      {WHEN.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold">Your budget ({currencyLabel()}, optional)
                    <input type="number" min={0} className={`${field} mt-1`} value={choices.budget ?? ""} onChange={(e) => setChoice({ budget: Math.max(0, Math.round(Number(e.target.value)) || 0) || undefined })} data-testid="build-budget" />
                  </label>
                  <label className="text-sm font-semibold sm:col-span-3">Anything else you want in your setup? (optional)
                    <textarea className="mt-1 min-h-20 w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-focus" maxLength={1000} value={choices.notes ?? ""} onChange={(e) => setChoice({ notes: e.target.value })} placeholder="e.g. an item that is not on the list, how the place looks, how far apart the buildings are…" data-testid="build-notes" />
                  </label>
                </div>
              </>
            )}

            {mode === "calculator" && type && estimate && (<>
            <h2 className="mt-8 text-xl font-black">{n()}. What kind of place?</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {plan.types.map((t, i) => {
                const Icon = ICONS[i % ICONS.length]!;
                const on = t.id === typeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => { setTypeId(t.id); setUsers(t.defaultUsers); }}
                    className={`flex items-start gap-3 rounded-lg border p-4 text-left transition ${on ? "border-primary bg-tint ring-2 ring-primary" : "border-line hover:border-line-strong"}`}
                    data-testid="plan-type"
                    aria-pressed={on}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary"><Icon size={20} /></span>
                    <span>
                      <span className="block font-bold">{t.name}</span>
                      <span className="block text-sm text-muted">{t.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <h2 className="mt-8 text-xl font-black">{n()}. Where will people use the WiFi?</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Indoors, outdoors or both">
              {PLACES.map((p) => <ChoiceCard key={p.id} on={choices.place === p.id} title={p.title} hint={p.hint} onPick={() => setChoice({ place: p.id })} testid="plan-place" />)}
            </div>
            {choices.place !== "outdoor" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold">How many buildings or blocks?
                  <input type="number" min={1} max={500} className={`${field} mt-1`} value={choices.buildings ?? ""} placeholder="e.g. 3" onChange={(e) => setChoice({ buildings: Math.max(0, Math.min(500, Math.round(Number(e.target.value)) || 0)) || undefined })} data-testid="plan-buildings" />
                </label>
                <label className="text-sm font-semibold">Floors in the tallest one
                  <input type="number" min={1} max={100} className={`${field} mt-1`} value={choices.floors ?? ""} placeholder="e.g. 2" onChange={(e) => setChoice({ floors: Math.max(0, Math.min(100, Math.round(Number(e.target.value)) || 0)) || undefined })} data-testid="plan-floors" />
                </label>
                <p className="text-xs text-muted sm:col-span-2">Walls and floors block WiFi, so each floor of each building gets at least one access point.</p>
              </div>
            )}

            <h2 className="mt-8 text-xl font-black">{n()}. How many users will be on it?</h2>
            <p className="mt-1 text-sm text-muted">Everyone who will use the WiFi, for example 180 for a big community.</p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <input type="range" min={1} max={Math.max(500, type.defaultUsers * 3)} value={users} onChange={(e) => setUsers(Number(e.target.value))} className="w-full max-w-md accent-[var(--color-primary)]" aria-label="Number of users" />
              <input type="number" min={1} max={100000} value={users} onChange={(e) => setUsers(Math.max(1, Number(e.target.value) || 1))} className={`${field} w-32`} data-testid="plan-users" />
            </div>

            <h2 className="mt-8 text-xl font-black">{n()}. How far does it spread?</h2>
            <p className="mt-1 text-sm text-muted">
              From where the internet comes in to the farthest house or room, in metres. Leave it at 0 for one building.
              {choices.place !== "indoor" && ` Outdoors, one access point covers about ${reach.toLocaleString(undefined)} m.`}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <input type="range" min={0} max={2000} step={10} value={Math.min(distance, 2000)} onChange={(e) => setDistance(Number(e.target.value))} className="w-full max-w-md accent-[var(--color-primary)]" aria-label="Distance in metres" />
              <span className="flex items-center gap-2">
                <input type="number" min={0} max={50000} value={distance} onChange={(e) => setDistance(Math.max(0, Math.min(50000, Number(e.target.value) || 0)))} className={`${field} w-32`} data-testid="plan-distance" />
                <span className="text-sm text-muted">metres</span>
              </span>
            </div>
            <MeasureDistance onDistance={(m) => setDistance(Math.min(50000, m))} />

            <div className="mt-6">
              <p className="mb-2 text-sm font-bold">What the setup needs</p>
              <NeedsRow s={estimate.summary} distance={distance} />
              {estimate.summary.links > 0 && (
                <p className="mt-2 text-sm text-muted">
                  {choices.place === "indoor"
                    ? `Network cable only carries ${plan.prices.maxCableMeters ?? 100} m, so the farthest points are reached by link devices.`
                    : "With 2 or more outdoor access points, each one gets a link device to reach the others."}
                  {estimate.linkUnpriced ? " Their price is given after the site survey." : ""}
                </p>
              )}
            </div>

            {(kits.length > 0 || backupOn) && (
              <>
                <h2 className="mt-8 text-xl font-black">{n()}. Internet and power</h2>
                {kits.length > 0 && (
                  <>
                    <p className="mt-4 text-sm font-bold">Internet</p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Internet">
                      <ChoiceCard on={choices.internet === "want"} title="I want Starlink" hint="We supply Starlink with its mount" onPick={() => setChoice({ internet: "want", starlink: kits.length > 1 ? "auto" : kits[0]!.id })} testid="plan-internet" />
                      <ChoiceCard on={choices.internet === "have"} title="I have internet already" hint="MTN or Telecel fibre, or your own Starlink" onPick={() => setChoice({ internet: "have" })} testid="plan-internet" />
                    </div>
                    {choices.internet === "want" && (
                      <>
                        <p className="mt-4 text-sm font-bold">Which Starlink?</p>
                        <div className={`mt-2 grid gap-3 ${kits.length > 1 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`} role="radiogroup" aria-label="Which Starlink">
                          {kits.map((k) => <ChoiceCard key={k.id} on={choices.starlink === k.id} title={k.title} hint={k.hint} onPick={() => setChoice({ starlink: k.id })} testid="plan-starlink" />)}
                          {kits.length > 1 && (
                            <ChoiceCard on={choices.starlink === "auto"} title="Choose for me" hint="Picked from the number of users" onPick={() => setChoice({ starlink: "auto" })} testid="plan-starlink" />
                          )}
                        </div>
                        {subPicker}
                      </>
                    )}
                  </>
                )}
                {backupOn && (
                  <>
                    <p className="mt-4 text-sm font-bold">Electricity</p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Electricity">
                      <ChoiceCard on={choices.power === "stable"} title="Mostly stable" hint="Few power cuts" onPick={() => setChoice({ power: "stable" })} testid="plan-power" />
                      <ChoiceCard on={choices.power === "cuts"} title="Frequent power cuts" hint="Add power backup" onPick={() => setChoice({ power: "cuts" })} testid="plan-power" />
                    </div>
                  </>
                )}
              </>
            )}

            {(apChoices.length > 0 || routerChoices.length > 0 || (linksNeeded && linkKinds.length > 1)) && (
              <>
                <h2 className="mt-8 text-xl font-black">{n()}. Equipment</h2>
                {equipment}
              </>
            )}

            <h2 className="mt-8 text-xl font-black">{n()}. Show us the place</h2>
            {choices.place !== "outdoor" && (
              <label className="mt-4 block text-sm font-semibold">What does it look like inside?
                <textarea className="mt-1 min-h-20 w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-focus" maxLength={1000} value={choices.indoorInfo ?? ""} onChange={(e) => setChoice({ indoorInfo: e.target.value || undefined })} placeholder="e.g. 12 rooms on each floor, thick block walls, a big hall downstairs…" data-testid="plan-indoor-info" />
              </label>
            )}
            <PlaceVideos choices={choices} setChoice={setChoice} upload={!!plan.videoUpload} />

            <h2 className="mt-8 text-xl font-black">{n()}. When and budget</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="When do you want it">
              {WHEN.map((w) => <ChoiceCard key={w.id} on={choices.when === w.id} title={w.title} hint={w.hint} onPick={() => setChoice({ when: w.id })} testid="plan-when" />)}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr]">
              <label className="text-sm font-semibold">Your budget ({currencyLabel()}, optional)
                <input type="number" min={0} className={`${field} mt-1`} value={choices.budget ?? ""} onChange={(e) => setChoice({ budget: Math.max(0, Math.round(Number(e.target.value)) || 0) || undefined })} data-testid="plan-budget" />
              </label>
              <label className="text-sm font-semibold">Anything else about the site? (optional)
                <textarea className="mt-1 min-h-12 w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-focus" maxLength={1000} value={choices.notes ?? ""} onChange={(e) => setChoice({ notes: e.target.value })} placeholder="e.g. tall trees, a hill, an existing fibre line, rooms per floor…" data-testid="plan-notes" />
              </label>
            </div>
            </>)}

            <h2 className="mt-8 text-xl font-black">{n()}. Your details</h2>
            <form onSubmit={getInvoice} className="mt-4 grid gap-3 sm:grid-cols-2">
              <input className={field} placeholder="Your name or business" value={name} onChange={(e) => setName(e.target.value)} required />
              <input type="tel" className={field} placeholder="Phone / WhatsApp" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              <input type="email" className={field} placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{error}</p>}
              {(!location.trim() || !region.trim()) && <p className="text-sm text-muted sm:col-span-2">Fill in the town and the country and region at the top first.</p>}
              <button type="submit" disabled={busy || current.lines.length === 0 || !location.trim() || !region.trim()} className="h-12 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60 sm:col-span-2" data-testid="plan-submit">
                {busy ? "Please wait…" : "Get my invoice"}
              </button>
            </form>
          </div>

          <aside className="h-fit rounded-lg border border-line p-4 sm:p-6 lg:sticky lg:top-6">
            <p className="text-xs font-bold uppercase tracking-widest text-muted">Your estimate</p>
            <p className="mt-1 text-lg font-black">
              {mode === "package"
                ? `${pkg?.name ?? ""}${pkg?.chooseAps ? ` · ${fromPackage?.aps} ${isSets(pkg) ? "setups" : "access points"}` : ""}`
                : mode === "custom"
                  ? `Own ${make ? `${make} ` : ""}setup`
                  : `${type?.name ?? ""} · ${users.toLocaleString(undefined)} users${distance > 0 ? ` · ${distance.toLocaleString(undefined)} m` : ""}`}
            </p>
            {current.lines.length ? (
              <div className="mt-4"><LinesTable lines={current.lines} total={current.total} /><NotPriced items={mode === "package" ? pkg?.notPriced : mode === "calculator" ? estimate?.notPriced : undefined} /><Separate items={plan.separate} installers={plan.installers} /></div>
            ) : (
              <p className="mt-4 text-sm text-muted" data-testid="plan-nothing">Add the items you want and they show here with their prices.</p>
            )}
            <p className="mt-4 text-xs leading-5 text-muted">{plan.examplePrices ? "These are example prices, to give you an idea. We confirm the real ones with you before any work." : "An estimate. Final prices depend on the site survey and distances."}</p>
          </aside>
        </div>
      )}

      {detailsOf && plan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setDetailsOf(null)}>
          <div role="dialog" aria-label={detailsOf.name} className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-surface p-6" onClick={(e) => e.stopPropagation()} data-testid="plan-setup-dialog">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap gap-1.5">
                  {detailsOf.tier && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">{detailsOf.tier}</span>}
                  {plan.types.find((x) => x.id === detailsOf.placeTypeId && x.name !== detailsOf.tier) && <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold">{plan.types.find((x) => x.id === detailsOf.placeTypeId)!.name}</span>}
                  {detailsOf.users && <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-semibold">About {detailsOf.users.toLocaleString(undefined)} users</span>}
                </div>
                <h2 className="mt-2 text-2xl font-black">{detailsOf.name}</h2>
                {detailsOf.description && <p className="mt-1 text-muted">{detailsOf.description}</p>}
              </div>
              <button type="button" onClick={() => setDetailsOf(null)} aria-label="Close" className="rounded-lg p-2 text-muted hover:bg-soft"><X size={18} /></button>
            </div>
            <div className="grid gap-5">
              {!!detailsOf.photos?.length && <SetupGallery photos={detailsOf.photos} alt={detailsOf.name} />}
              {detailsOf.videoUrl && <SetupVideo url={detailsOf.videoUrl} title={detailsOf.name} />}
              {detailsOf.details && <p className="whitespace-pre-line text-sm leading-6 text-ink-2">{detailsOf.details}</p>}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">
                  What you get{detailsOf.chooseAps ? ` (with ${detailsOf.aps} ${isSets(detailsOf) ? "setups" : "access points"})` : ""}
                </p>
                {(() => {
                  const lines = toLines(packageRows(detailsOf, detailsOf.aps, plan.prices, {}, plan.catalog).rows, plan.catalog);
                  return <><LinesTable lines={lines} total={round(lines.reduce((s, l) => s + l.total, 0))} /><Separate items={plan.separate} installers={plan.installers} /></>;
                })()}
              </div>
              <button
                type="button"
                onClick={() => { setPackageId(detailsOf.id); setMoreAps(detailsOf.aps); setMode("package"); setDetailsOf(null); }}
                className="h-12 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover"
              >
                Choose this setup
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
