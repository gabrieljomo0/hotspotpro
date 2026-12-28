"use client";

// "Build my own setup" on the Hotspot Plan page: choose a make (Cudy, Ruijie Reyee, MikroTik…), then the
// items part by part, and how many of each. Items without a price yet can be picked too: they go on the
// invoice as "On request" (planParts and customLines in backend/src/server/planPackages.ts).

import { useMemo, useState } from "react";
import { Minus, Plus, Search, Wifi } from "lucide-react";

import { platformMoney } from "@/lib/platformMoney";

export type Part = { key: string; name: string; unit: string; price: number; category: string; photoUrl?: string; brand?: string };
export type Picked = Record<string, number>;

/** The parts of a hotspot, in the order people put one together. Other Shop categories follow. */
const ORDER = ["Starlink", "Routers", "Access points", "Switches", "CPE & wireless bridges", "Power & UPS", "Cables & accessories"];
const LABEL: Record<string, string> = { Starlink: "Internet (Starlink)", "CPE & wireless bridges": "Link devices" };
const MAX = 100_000;
const PAGE = 20;

export function BuildSetup({ parts, makes, make, onMake, picked, onPicked, cableStart, steps }: {
  parts: Part[]; makes: string[]; make: string; onMake: (m: string) => void;
  picked: Picked; onPicked: (p: Picked) => void;
  /** Metres to start with when cable is picked by the metre. */
  cableStart: number;
  /** The page's step numbers for the make and for the items. */
  steps: [number, number];
}) {
  const categories = useMemo(() => {
    // The hotspot parts always; cameras and the rest only when the chosen make has them (or some are picked).
    const all = [...new Set(parts.filter((p) => !make || ORDER.includes(p.category) || p.brand === make || picked[p.key]).map((p) => p.category))];
    return [...ORDER.filter((c) => all.includes(c)), ...all.filter((c) => !ORDER.includes(c))];
  }, [parts, make, picked]);
  const [wanted, setCategory] = useState("Routers");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const category = categories.includes(wanted) ? wanted : categories[0] ?? "";
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  // Searching looks through every part; otherwise one part at a time, of the chosen make when it makes any.
  const inPart = parts.filter((p) => p.category === category);
  const ofMake = make ? inPart.filter((p) => p.brand === make) : inPart;
  const others = !!make && !ofMake.length && !words.length;
  const list = words.length ? parts.filter((p) => { const t = `${p.name} ${p.brand ?? ""} ${p.category}`.toLowerCase(); return words.every((w) => t.includes(w)); })
    : others ? inPart
    : inPart.filter((p) => !make || p.brand === make || picked[p.key]);

  const set = (key: string, qty: number) => {
    const next = { ...picked };
    if (qty > 0) next[key] = Math.min(MAX, Math.round(qty)); else delete next[key];
    onPicked(next);
  };
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-primary bg-tint ring-1 ring-primary" : "border-line hover:border-line-strong"}`;
  const small = "grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line-strong hover:bg-soft";

  return (
    <>
      <h2 className="mt-8 text-xl font-black">{steps[0]}. Which make do you want?</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Make">
        {["", ...makes].map((m) => (
          <button key={m || "any"} type="button" role="radio" aria-checked={make === m} className={chip(make === m)} onClick={() => { onMake(m); setQuery(""); setLimit(PAGE); }} data-testid="build-make">
            {m || "Any make"}
          </button>
        ))}
      </div>

      <h2 className="mt-8 text-xl font-black">{steps[1]}. Choose your items</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Parts of the setup">
        {categories.map((c) => {
          const n = parts.filter((p) => p.category === c && picked[p.key]).length;
          const on = !words.length && c === category;
          return (
            <button key={c} type="button" role="tab" aria-selected={on} className={`${chip(on)} inline-flex items-center gap-1.5`} onClick={() => { setCategory(c); setQuery(""); setLimit(PAGE); }} data-testid="build-part">
              {LABEL[c] ?? c}
              {n > 0 && <span className="rounded-full bg-primary px-1.5 text-xs font-bold text-on-primary">{n}</span>}
            </button>
          );
        })}
      </div>
      <div className="relative mt-3">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" className="h-12 w-full rounded-lg border border-line bg-surface pl-10 pr-4 text-sm outline-none focus:border-focus" placeholder="Search all items, e.g. AP3000 outdoor" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} aria-label="Search all items" data-testid="build-search" />
      </div>
      {others && <p className="mt-3 text-sm text-muted" data-testid="build-others">We have no {make} items here, so these are from every make.</p>}

      <ul className="mt-3 divide-y divide-line rounded-lg border border-line" data-testid="plan-items">
        {list.slice(0, limit).map((c) => {
          const qty = picked[c.key] ?? 0;
          return (
            <li key={c.key} className={`flex flex-wrap items-center gap-3 px-3 py-2.5 ${qty ? "bg-tint/40" : ""}`} data-testid="plan-item">
              {c.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.photoUrl} alt="" className="h-12 w-12 shrink-0 rounded bg-white object-contain" loading="lazy" />
              ) : (
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded bg-soft text-muted"><Wifi size={18} /></span>
              )}
              <span className="min-w-0 flex-1 basis-40">
                <span className="block text-sm font-semibold leading-5">{c.name}</span>
                <span className="block text-xs text-muted">{c.price > 0 ? `${platformMoney(c.price)} ${c.unit === "piece" ? "each" : `per ${c.unit}`}` : "Price on request"}</span>
              </span>
              {qty ? (
                <span className="ml-auto flex items-center gap-1.5">
                  <button type="button" className={small} onClick={() => set(c.key, qty - 1)} aria-label={qty === 1 ? `Take away ${c.name}` : `One less: ${c.name}`} data-testid="build-less"><Minus size={16} /></button>
                  <input type="number" min={1} max={MAX} value={qty} onChange={(e) => set(c.key, Math.max(1, Number(e.target.value) || 1))} className="h-10 w-16 rounded-lg border border-line bg-surface px-2 text-center text-sm outline-none focus:border-focus" aria-label={`How many: ${c.name}`} data-testid="plan-item-qty" />
                  <button type="button" className={small} onClick={() => set(c.key, qty + 1)} aria-label={`One more: ${c.name}`}><Plus size={16} /></button>
                </span>
              ) : (
                <button type="button" className="ml-auto h-10 rounded-lg border border-line-strong px-4 text-sm font-bold hover:bg-soft" onClick={() => set(c.key, c.unit === "metre" ? Math.max(1, cableStart) : 1)} aria-label={`Add ${c.name}`} data-testid="build-add">Add</button>
              )}
            </li>
          );
        })}
        {!list.length && <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches that. Tell us what you want under &quot;Tell us more&quot; below.</li>}
      </ul>
      {list.length > limit && (
        <button type="button" className="mt-3 h-11 w-full rounded-lg border border-line-strong text-sm font-bold hover:bg-soft" onClick={() => setLimit(limit + PAGE)} data-testid="build-more">Show more ({list.length - limit} left)</button>
      )}
    </>
  );
}
