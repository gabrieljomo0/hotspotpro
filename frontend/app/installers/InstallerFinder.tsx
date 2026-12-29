"use client";

// Certified installers with a search by place, for /installers and the landing page. Approved under Super admin → Installers.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, MapPin, MessageCircle, Phone, Search } from "lucide-react";

export type Installer = { id: string; name: string; business?: string; phone: string; region: string; town?: string; brands: string[]; photoUrl?: string };

/** Where an installer applies, inside their HotspotPro account. */
export const APPLY_PATH = "/dashboards/client-sites/certified";
/** Where an installer makes invoices, inside their account: they make one (or sign in) first. */
export const INVOICE_HREF = `/login?mode=register&next=${encodeURIComponent("/dashboards/invoices?new=1")}`;
export const REGISTER_HREF = `/login?mode=register&next=${encodeURIComponent(APPLY_PATH)}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
const waNumber = (n: string) => { const d = n.replace(/[^0-9]/g, ""); return d.startsWith("0") ? `233${d.slice(1)}` : d; };

type Found = { installers: Installer[]; invoices?: boolean };
export const useInstallers = (): Installer[] | null => useInstallerPage()?.installers ?? null;
function useInstallerPage(): Found | null {
  const [list, setList] = useState<Found | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/installers", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Found>) : { installers: [] }))
      .catch(() => ({ installers: [] }))
      .then((d) => { if (live) setList(d); });
    return () => { live = false; };
  }, []);
  return list;
}

function InstallerCard({ i }: { i: Installer }) {
  return (
    <article className="flex flex-col rounded-lg border border-line bg-surface p-6" data-testid="installer-card">
      <div className="flex items-center gap-4">
        {i.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- any web address
          <img src={i.photoUrl} alt="" className="h-14 w-14 rounded-full object-cover" />
        ) : (
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-black text-on-primary">{initials(i.name)}</span>
        )}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-bold"><span className="break-words">{i.name}</span> <BadgeCheck size={16} aria-label="Certified" className="shrink-0" /></p>
          {i.business && <p className="break-words text-sm text-muted">{i.business}</p>}
        </div>
      </div>
      <p className="mt-4 flex items-center gap-2 text-sm"><MapPin size={15} className="shrink-0 text-muted" /> {[i.town, i.region].filter(Boolean).join(", ")}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {i.brands.map((b) => <span key={b} className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold">{b}</span>)}
      </div>
      <div className="mt-5 flex gap-2 pt-1 md:mt-auto md:pt-5">
        <a href={`tel:${i.phone}`} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-line-strong px-4 py-2.5 text-sm font-semibold hover:bg-soft"><Phone size={15} /> Call</a>
        <a href={`https://wa.me/${waNumber(i.phone)}`} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"><MessageCircle size={15} /> WhatsApp</a>
      </div>
    </article>
  );
}

/** The search and the cards. `most`: only so many, with a way to the rest. */
export function InstallerFinder({ list, most }: { list: Installer[]; most?: number }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
    return list.filter((i) => { const t = `${i.town ?? ""} ${i.region} ${i.name} ${i.business ?? ""} ${i.brands.join(" ")}`.toLowerCase(); return words.every((w) => t.includes(w)); });
  }, [list, query]);
  if (!list.length) return null;
  const cards = most ? shown.slice(0, most) : shown;
  return (
    <>
      <label className="mt-6 flex h-12 w-full max-w-md items-center gap-2 rounded-lg border border-line-strong bg-surface px-4">
        <Search size={17} className="shrink-0 text-muted" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Your town or region" aria-label="Your town or region" data-testid="installer-search" className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-faint" />
      </label>
      {cards.length === 0 ? (
        <p className="mt-6 text-muted" data-testid="installer-none">No installer there yet. Try a bigger town or the region.</p>
      ) : (
        <div className="mt-6 grid gap-5 text-left sm:grid-cols-2 lg:grid-cols-3">{cards.map((i) => <InstallerCard key={i.id} i={i} />)}</div>
      )}
      {cards.length < shown.length && <Link href="/installers#find" className="mt-6 inline-block text-sm font-bold underline">See all {shown.length} installers</Link>}
    </>
  );
}

/** The landing page's part: find one near you, or apply to be listed. */
export function LandingInstallers() {
  const page = useInstallerPage();
  if (!page) return null;
  const list = page.installers;
  return (
    <section id="installers" className="scroll-mt-20 bg-surface py-16" data-testid="landing-installers">
      <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-black tracking-tight md:text-4xl">{list.length ? "Find an installer near you" : "Are you an installer?"}</h2>
            <p className="mt-2 max-w-2xl text-muted">{list.length ? "Checked by our team. Call one to set up your WiFi." : "Apply to be listed here. Once our team has checked you, people near you can call you to set up their WiFi."}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {page.invoices && <Link href={INVOICE_HREF} className="inline-flex items-center rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="landing-invoice">Create invoice</Link>}
            <Link href={REGISTER_HREF} className="inline-flex items-center rounded-lg border border-line-strong bg-surface px-5 py-3 text-sm font-bold hover:bg-soft" data-testid="landing-installer-apply">Apply as an installer</Link>
          </div>
        </div>
        <InstallerFinder list={list} most={6} />
      </div>
    </section>
  );
}
