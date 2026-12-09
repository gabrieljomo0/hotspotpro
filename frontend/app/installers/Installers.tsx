"use client";

// Certified Installers: business owners find an approved installer near them; installers apply to join.
// The super admin approves applications under Super admin → Installers.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, CheckCircle2, MapPin, MessageCircle, Phone, Wifi } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";

type Installer = { id: string; name: string; business?: string; phone: string; region: string; town?: string; brands: string[]; photoUrl?: string };
type Data = { installers: Installer[]; regions: string[]; brands: string[] };

const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
const waNumber = (n: string) => { const d = n.replace(/[^0-9]/g, ""); return d.startsWith("0") ? `233${d.slice(1)}` : d; };

function ApplyForm({ regions, brands }: { regions: string[]; brands: string[] }) {
  const [form, setForm] = useState({ name: "", business: "", phone: "", email: "", region: "", town: "", experience: "" });
  const [picked, setPicked] = useState<string[]>(["MikroTik"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/installers/apply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, brands: picked }) });
      const d = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) { setError(d.message || "Something went wrong. Try again."); return; }
      setDone(true);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-lg border border-line bg-surface p-8 text-center" data-testid="apply-done">
        <CheckCircle2 className="mx-auto h-12 w-12" />
        <p className="mt-4 text-2xl font-black">Application received</p>
        <p className="mt-2 text-muted">We&apos;ll check your details and call you. Once you&apos;re approved, you&apos;ll appear on this page.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-lg border border-line bg-surface p-6 sm:grid-cols-2 md:p-8">
      <label className="block"><span className="mb-1 block text-sm text-ink-2">Full name</span><input className={field} value={form.name} onChange={set("name")} required /></label>
      <label className="block"><span className="mb-1 block text-sm text-ink-2">Business name (optional)</span><input className={field} value={form.business} onChange={set("business")} /></label>
      <label className="block"><span className="mb-1 block text-sm text-ink-2">Phone / WhatsApp</span><input type="tel" className={field} value={form.phone} onChange={set("phone")} placeholder="024 123 4567" required /></label>
      <label className="block"><span className="mb-1 block text-sm text-ink-2">Email (optional)</span><input type="email" className={field} value={form.email} onChange={set("email")} /></label>
      <label className="block">
        <span className="mb-1 block text-sm text-ink-2">Region</span>
        <select className={field} value={form.region} onChange={set("region")} required data-testid="apply-region">
          <option value="">Choose…</option>
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </label>
      <label className="block"><span className="mb-1 block text-sm text-ink-2">Town (optional)</span><input className={field} value={form.town} onChange={set("town")} /></label>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 block text-sm text-ink-2">Equipment you can install</legend>
        <div className="flex flex-wrap gap-2">
          {brands.map((b) => (
            <label key={b} className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${picked.includes(b) ? "border-primary bg-tint" : "border-line"}`}>
              <input type="checkbox" className="sr-only" checked={picked.includes(b)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, b] : p.filter((x) => x !== b)))} />
              {b}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block sm:col-span-2">
        <span className="mb-1 block text-sm text-ink-2">Your experience (optional)</span>
        <textarea className={`${field} h-24 py-3`} maxLength={600} value={form.experience} onChange={set("experience")} placeholder="e.g. 3 years setting up hostels and shops in Kumasi" />
      </label>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{error}</p>}
      <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60 sm:col-span-2" data-testid="apply-submit">
        {busy ? "Please wait…" : "Apply to become certified"}
      </button>
    </form>
  );
}

export function Installers() {
  const [data, setData] = useState<Data | null>(null);
  const [region, setRegion] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/installers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { installers: [], regions: [], brands: [] }))
      .then((d: Data) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setData({ installers: [], regions: [], brands: [] }); });
    return () => { cancelled = true; };
  }, []);

  const shown = useMemo(() => (data?.installers ?? []).filter((i) => !region || i.region === region), [data, region]);
  const regionsWithInstallers = useMemo(() => [...new Set((data?.installers ?? []).map((i) => i.region))], [data]);

  return (
    <main className="min-h-screen bg-surface text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
            <span>
              <span className="block text-xl font-bold leading-none">HotspotPro</span>
              <span className="mt-1 block text-xs text-muted">Certified Installers</span>
            </span>
          </Link>
          <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline"><ArrowLeft size={16} /> Back to home</Link>
        </div>
      </header>

      <section className="bg-soft py-14">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">Certified Installers</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight md:text-5xl">Get your hotspot set up by a pro</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Our certified installers set up MikroTik routers, access points and HotspotPro billing. Find one near you, or apply to join them.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#find" className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Find an installer</a>
            <a href="#apply" className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold hover:bg-soft">Become a certified installer</a>
          </div>
        </div>
      </section>

      {!data ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : (
        <>
          <section id="find" className="scroll-mt-6 py-14">
            <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 className="text-3xl font-black">Find an installer</h2>
                {regionsWithInstallers.length > 1 && (
                  <select className={`${field} max-w-xs`} value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Region">
                    <option value="">All regions</option>
                    {regionsWithInstallers.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                )}
              </div>
              {shown.length === 0 ? (
                <p className="mt-6 rounded-lg border border-dashed border-line-strong p-8 text-center text-muted">Certified installers will be listed here soon.</p>
              ) : (
                <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {shown.map((i) => (
                    <article key={i.id} className="flex flex-col rounded-lg border border-line p-6" data-testid="installer-card">
                      <div className="flex items-center gap-4">
                        {i.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- any web address
                          <img src={i.photoUrl} alt="" className="h-14 w-14 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-lg font-black text-on-primary">{initials(i.name)}</span>
                        )}
                        <div>
                          <p className="flex items-center gap-1.5 font-bold">{i.name} <BadgeCheck size={16} aria-label="Certified" /></p>
                          {i.business && <p className="text-sm text-muted">{i.business}</p>}
                        </div>
                      </div>
                      <p className="mt-4 flex items-center gap-2 text-sm"><MapPin size={15} className="text-muted" /> {[i.town, i.region].filter(Boolean).join(", ")}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {i.brands.map((b) => <span key={b} className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold">{b}</span>)}
                      </div>
                      <div className="mt-5 flex gap-2 pt-1 md:mt-auto md:pt-5">
                        <a href={`tel:${i.phone}`} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-line-strong px-4 py-2.5 text-sm font-semibold hover:bg-soft"><Phone size={15} /> Call</a>
                        <a href={`https://wa.me/${waNumber(i.phone)}`} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"><MessageCircle size={15} /> WhatsApp</a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section id="apply" className="scroll-mt-6 border-t border-line bg-soft py-14">
            <div className="mx-auto grid max-w-[1300px] gap-10 px-5 lg:grid-cols-[2fr_3fr] lg:px-8">
              <div>
                <h2 className="text-3xl font-black">Become a certified installer</h2>
                <p className="mt-3 leading-7 text-muted">Set up hotspots for businesses near you and get listed on this page. Apply below and our team will call you.</p>
                <ul className="mt-5 space-y-3">
                  {["Business owners find you by region", "Your badge shows you know HotspotPro", "Get set-up jobs from people using our Hotspot Plan"].map((t) => (
                    <li key={t} className="flex items-center gap-3"><CheckCircle2 size={18} className="shrink-0" /> {t}</li>
                  ))}
                </ul>
              </div>
              <ApplyForm regions={data.regions} brands={data.brands} />
            </div>
          </section>
        </>
      )}
    </main>
  );
}
