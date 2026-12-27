"use client";

// "Use my location": the phone's own GPS says where the hotspot will be, and can measure how far it spreads:
// stand where the internet comes in, press, walk to the farthest spot and press again. Nothing is sent until
// the visitor asks for the invoice.

import { useState } from "react";
import { Loader2, MapPin, Ruler, X } from "lucide-react";

export type Gps = { lat: number; lng: number; accuracy?: number };

/** Metres between two places (over the ground, in a straight line). */
export function metresBetween(a: Gps, b: Gps): number {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))));
}

const whereAmI = () => new Promise<Gps>((resolve, reject) => {
  if (!navigator.geolocation) { reject(new Error("This browser can't give a location. Type the place instead.")); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
    (e) => reject(new Error(e.code === 1 ? "Location is blocked. Allow it for this site in your browser, or type the place." : "Could not find your location. Go outside or near a window and try again.")),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
  );
});

const button = "inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong px-4 text-sm font-bold hover:bg-soft disabled:opacity-60";

export function PlaceLocation({ gps, onGps }: { gps?: Gps; onGps: (g?: Gps) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function find() {
    setBusy(true); setError("");
    try { onGps(await whereAmI()); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="sm:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={find} disabled={busy} className={button} data-testid="plan-gps">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <MapPin size={15} />} {gps ? "Update my location" : "Use my location"}
        </button>
        {gps ? (
          <span className="inline-flex items-center gap-2 rounded-full bg-tint px-3 py-1.5 text-xs font-semibold" data-testid="plan-gps-set">
            <a href={`https://www.google.com/maps?q=${gps.lat},${gps.lng}`} target="_blank" rel="noopener noreferrer" className="underline">See it on the map</a>
            {gps.accuracy ? `within ${gps.accuracy.toLocaleString(undefined)} m` : ""}
            <button type="button" aria-label="Remove my location" onClick={() => onGps(undefined)}><X size={13} /></button>
          </span>
        ) : <span className="text-xs text-muted">Optional. Press it when you are at the place.</span>}
      </div>
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function MeasureDistance({ onDistance }: { onDistance: (metres: number) => void }) {
  const [start, setStart] = useState<Gps | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function press() {
    setBusy(true); setNote("");
    try {
      const here = await whereAmI();
      if (!start) { setStart(here); return; }
      const d = metresBetween(start, here);
      onDistance(d);
      setStart(null);
      setNote(`Measured ${d.toLocaleString(undefined)} m, give or take ${((start.accuracy ?? 0) + (here.accuracy ?? 0)).toLocaleString(undefined)} m. You can still change it.`);
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <button type="button" onClick={press} disabled={busy} className={button} data-testid="plan-measure">
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Ruler size={15} />} {start ? "I'm at the farthest spot" : "Measure with my phone"}
      </button>
      {start && <button type="button" onClick={() => setStart(null)} className="font-semibold underline">Cancel</button>}
      <span className="text-muted" data-testid="plan-measure-note">{note || (start ? "Start saved. Now walk to the farthest house or room and press again." : "Stand where the internet comes in, then press.")}</span>
    </div>
  );
}
