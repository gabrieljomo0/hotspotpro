"use client";

// Certified Installers: business owners find an approved installer near them. Installers register a
// HotspotPro account and apply from Client Sites → Certified installer; the super admin approves them.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, MapPin, MessageCircle, Phone, Wifi } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";

type Installer = { id: string; name: string; business?: string; phone: string; region: string; town?: string; brands: string[]; photoUrl?: string };
type Data = { installers: Installer[]; regions: string[]; brands: string[] };

/** Where an installer applies, inside their HotspotPro account. */
const APPLY_PATH = "/dashboards/client-sites/certified";
const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
const waNumber = (n: string) => { const d = n.replace(/[^0-9]/g, ""); return d.startsWith("0") ? `233${d.slice(1)}` : d; };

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
            Our certified installers set up MikroTik and Ruijie routers, access points and HotspotPro billing. Find one near you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#find" className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Find an installer</a>
            <a href="#apply" className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold hover:bg-soft">Register as an installer</a>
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
            <div className="mx-auto flex max-w-[1300px] flex-col items-start justify-between gap-6 px-5 md:flex-row md:items-center lg:px-8">
              <div>
                <h2 className="text-3xl font-black">Are you an installer?</h2>
                <p className="mt-3 max-w-2xl leading-7 text-muted">
                  Register a free HotspotPro account, then apply from <b>Client Sites</b> to be listed here. Once our team approves you, business owners near you can find and call you.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href={`/login?mode=register&next=${encodeURIComponent(APPLY_PATH)}`} className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="installer-register">Register as an installer</Link>
                <Link href={`/login?next=${encodeURIComponent(APPLY_PATH)}`} className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold hover:bg-soft">I have an account</Link>
              </div>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
