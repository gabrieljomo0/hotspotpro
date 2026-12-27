"use client";

// Super admin → Shop → Items for sale: percent off every order placed on the site.

import { useState } from "react";

import { Badge, api, inputClass, primaryButton, quietButton } from "../ui";

export type Offer = { on: boolean; percent: number; minTotal: number; until?: string; label: string };

export function ShopOfferCard({ offer, currency, onSaved }: { offer: Offer; currency: string; onSaved: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState({ percent: String(offer.percent), minTotal: offer.minTotal ? String(offer.minTotal) : "", until: offer.until ?? "", label: offer.label });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD((x) => ({ ...x, [k]: e.target.value }));
  const over = offer.on && !!offer.until && offer.until < new Date().toISOString().slice(0, 10);
  async function save(on: boolean) {
    setBusy(true); setError("");
    try {
      await api("/api/super/shop", { method: "POST", body: JSON.stringify({ action: "offer", offer: { ...d, on } }) });
      onSaved(on ? `Buyers now get ${d.percent}% off when they order on the site.` : "The online discount is off.");
      setOpen(false);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm" data-testid="shop-offer-card">
      <div className="flex flex-wrap items-center gap-2">
        <strong>Discount for buying online</strong>
        <Badge tone={offer.on && !over ? "green" : "grey"}>{over ? "Ended" : offer.on ? `${offer.percent}% off` : "Off"}</Badge>
        <button type="button" className={`${quietButton} ml-auto`} onClick={() => setOpen(!open)} data-testid="offer-open">{open ? "Close" : "Change"}</button>
      </div>
      {open && (
        <div className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <label className="font-semibold">Name buyers see<input className={`${inputClass} mt-1`} value={d.label} onChange={set("label")} maxLength={40} /></label>
          <label className="font-semibold">Percent off<input type="number" min={1} max={90} step="any" className={`${inputClass} mt-1`} value={d.percent} onChange={set("percent")} data-testid="offer-percent" /></label>
          <label className="font-semibold">From ({currency})<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.minTotal} onChange={set("minTotal")} placeholder="any order" data-testid="offer-min" /></label>
          <label className="font-semibold">Last day<input type="date" className={`${inputClass} mt-1`} value={d.until} onChange={set("until")} /></label>
          <span className="flex gap-2">
            <button type="button" disabled={busy} className={primaryButton} onClick={() => save(true)} data-testid="offer-on">{offer.on ? "Save" : "Turn on"}</button>
            {offer.on && <button type="button" disabled={busy} className={quietButton} onClick={() => save(false)}>Turn off</button>}
          </span>
        </div>
      )}
      {error && <p className="mt-2 text-red-600">{error}</p>}
    </div>
  );
}
