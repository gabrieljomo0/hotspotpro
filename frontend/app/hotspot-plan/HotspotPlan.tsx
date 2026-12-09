"use client";

// Hotspot Plan: pick the kind of hotspot and how many people use it at once, see the equipment and the
// expected cost straight away, then get a numbered invoice (estimate) to print or save as PDF.
// Prices and hotspot types come from Super admin → Website. The sums match backend/src/server/hotspotPlan.ts.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Building2, Church, Coffee, Home, Printer, School, Wifi, type LucideIcon } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { BUSINESS_LOCATION } from "@/lib/siteContact";

type Prices = {
  router: number; accessPoint: number; poeSwitch: number; apsPerSwitch: number;
  cablePerMeter: number; cableMetersPerAp: number; installPerAp: number; setupFee: number; validDays: number;
};
type PlanType = { id: string; name: string; description: string; usersPerAp: number; defaultUsers: number };
type Line = { item: string; qty: number; unit: string; price: number; total: number };
type Estimate = {
  number: string; createdAt: string; validUntil: string; name: string; phone: string; email?: string; location?: string;
  typeName: string; users: number; lines: Line[]; total: number;
};

const cedis = (n: number) => `GH₵ ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
const ICONS: LucideIcon[] = [Coffee, Building2, School, Home, Church];

function linesFor(type: PlanType, users: number, p: Prices) {
  const aps = Math.max(1, Math.ceil(users / type.usersPerAp));
  const switches = Math.ceil(aps / Math.max(1, p.apsPerSwitch));
  const rows = [
    { item: "MikroTik router", qty: 1, unit: "piece", price: p.router },
    { item: "Wi-Fi access point", qty: aps, unit: "piece", price: p.accessPoint },
    { item: "PoE switch", qty: switches, unit: "piece", price: p.poeSwitch },
    { item: "Network cable", qty: aps * p.cableMetersPerAp, unit: "metre", price: p.cablePerMeter },
    { item: "Installation (per access point)", qty: aps, unit: "point", price: p.installPerAp },
    { item: "Setup and HotspotPro configuration", qty: 1, unit: "job", price: p.setupFee },
  ].filter((r) => r.qty > 0 && r.price > 0);
  const lines = rows.map((r) => ({ ...r, total: Math.round(r.qty * r.price * 100) / 100 }));
  return { aps, lines, total: lines.reduce((s, l) => s + l.total, 0) };
}

function LinesTable({ lines, total }: { lines: Line[]; total: number }) {
  return (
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
            <td className="whitespace-nowrap py-2.5 pr-2 text-right">{l.qty.toLocaleString("en-GH")} {l.unit === "metre" ? "m" : ""}</td>
            <td className="whitespace-nowrap py-2.5 pr-2 text-right">{cedis(l.price)}</td>
            <td className="whitespace-nowrap py-2.5 text-right font-semibold">{cedis(l.total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3} className="pt-4 text-right font-bold">Expected total</td>
          <td className="whitespace-nowrap pt-4 text-right text-xl font-black" data-testid="plan-total">{cedis(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export function HotspotPlan() {
  const [plan, setPlan] = useState<{ prices: Prices; types: PlanType[] } | null | undefined>(undefined);
  const [typeId, setTypeId] = useState("");
  const [users, setUsers] = useState(20);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invoice, setInvoice] = useState<Estimate | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/site", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { plan?: { prices: Prices; types: PlanType[] } | null } | null) => {
        if (cancelled) return;
        const p = d?.plan ?? null;
        setPlan(p);
        if (p?.types[0]) { setTypeId(p.types[0].id); setUsers(p.types[0].defaultUsers); }
      })
      .catch(() => { if (!cancelled) setPlan(null); });
    return () => { cancelled = true; };
  }, []);

  const type = plan?.types.find((t) => t.id === typeId);
  const estimate = useMemo(() => (plan && type ? linesFor(type, Math.max(1, users || 1), plan.prices) : null), [plan, type, users]);

  async function getInvoice(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/plan/estimate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ typeId, users, name, phone, email, location }),
      });
      const d = (await r.json().catch(() => ({}))) as { message?: string; estimate?: Estimate };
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
        <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline">
          <ArrowLeft size={16} /> Back to home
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
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
              <Printer size={16} /> Print or save as PDF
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
                {invoice.location && <p className="text-sm">{invoice.location}</p>}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted">Hotspot</p>
                <p className="mt-1 font-semibold">{invoice.typeName}</p>
                <p className="text-sm">About {invoice.users.toLocaleString("en-GH")} people online at the same time</p>
              </div>
            </div>
            <div className="py-6">
              <LinesTable lines={invoice.lines} total={invoice.total} />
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
            Choose the kind of place and how many people will be online at once. You see the equipment and the expected
            amount straight away, then get an invoice you can print or save.
          </p>
        </div>
      </section>

      {plan === undefined ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : plan === null || !type || !estimate ? (
        <p className="py-16 text-center text-muted">Hotspot Plan is not available right now.</p>
      ) : (
        <div className="mx-auto grid max-w-[1300px] gap-10 px-5 py-12 lg:grid-cols-[3fr_2fr] lg:px-8">
          <div>
            <h2 className="text-xl font-black">1. What kind of hotspot?</h2>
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

            <h2 className="mt-8 text-xl font-black">2. How many people online at the same time?</h2>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <input type="range" min={1} max={Math.max(500, type.defaultUsers * 3)} value={users} onChange={(e) => setUsers(Number(e.target.value))} className="w-full max-w-md accent-[var(--color-primary)]" aria-label="People online at the same time" />
              <input type="number" min={1} max={100000} value={users} onChange={(e) => setUsers(Math.max(1, Number(e.target.value) || 1))} className={`${field} w-32`} data-testid="plan-users" />
            </div>
            <p className="mt-2 text-sm text-muted">That needs about {estimate.aps} access point{estimate.aps === 1 ? "" : "s"}.</p>

            <h2 className="mt-8 text-xl font-black">3. Get your invoice</h2>
            <form onSubmit={getInvoice} className="mt-4 grid gap-3 sm:grid-cols-2">
              <input className={field} placeholder="Your name or business" value={name} onChange={(e) => setName(e.target.value)} required />
              <input type="tel" className={field} placeholder="Phone / WhatsApp" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              <input type="email" className={field} placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className={field} placeholder="Town or area (optional)" value={location} onChange={(e) => setLocation(e.target.value)} />
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{error}</p>}
              <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60 sm:col-span-2" data-testid="plan-submit">
                {busy ? "Please wait…" : "Get my invoice"}
              </button>
            </form>
          </div>

          <aside className="h-fit rounded-lg border border-line p-6 lg:sticky lg:top-6">
            <p className="text-xs font-bold uppercase tracking-widest text-muted">Your estimate</p>
            <p className="mt-1 text-lg font-black">{type.name} · {users.toLocaleString("en-GH")} people</p>
            <div className="mt-4"><LinesTable lines={estimate.lines} total={estimate.total} /></div>
            <p className="mt-4 text-xs leading-5 text-muted">An estimate. Final prices depend on the site survey and distances.</p>
          </aside>
        </div>
      )}
    </main>
  );
}
