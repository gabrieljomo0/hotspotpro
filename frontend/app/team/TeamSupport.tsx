"use client";

// Team & Support: who is behind HotspotPro and how to reach support. The super admin fills in the
// team and the support contacts under Super admin → Website; empty fields are not shown.

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Clock, Mail, MapPin, MessageCircle, Phone, Wifi } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { BUSINESS_LOCATION, SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/siteContact";

type TeamMember = { id: string; name: string; role: string; photoUrl?: string; bio?: string };
type Team = { id: string; name: string; members: TeamMember[] };
type Support = { whatsapp?: string; email?: string; phone?: string; hours?: string };

const digits = (n: string) => n.replace(/[^0-9+]/g, "");
/** A Ghana number written 024… becomes 23324… for WhatsApp links. */
function waNumber(n: string) {
  const d = digits(n).replace(/^\+/, "");
  return d.startsWith("0") ? `233${d.slice(1)}` : d;
}
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export function TeamSupport() {
  const [data, setData] = useState<{ open: boolean; teams: Team[]; support: Support } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/site", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { nav?: Record<string, boolean>; teams?: Team[]; support?: Support }) => { if (!cancelled) setData({ open: d.nav?.team !== false, teams: d.teams ?? [], support: d.support ?? {} }); })
      .catch(() => { if (!cancelled) setData({ open: true, teams: [], support: {} }); });
    return () => { cancelled = true; };
  }, []);

  const support = data?.support ?? {};
  const email = support.email || SUPPORT_EMAIL;
  const phone = support.phone || SUPPORT_PHONE;
  const channels = [
    support.whatsapp && { icon: MessageCircle, label: "WhatsApp", value: support.whatsapp, href: `https://wa.me/${waNumber(support.whatsapp)}`, note: "Fastest reply" },
    phone && { icon: Phone, label: "Call us", value: phone, href: `tel:${digits(phone)}`, note: "" },
    email && { icon: Mail, label: "Email", value: email, href: `mailto:${email}`, note: "" },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: string; href: string; note: string }[];

  return (
    <main className="min-h-screen bg-surface text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
            <span>
              <span className="block text-xl font-bold leading-none">HotspotPro</span>
              <span className="mt-1 block text-xs text-muted">Team &amp; Support</span>
            </span>
          </Link>
          <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline">
            <ArrowLeft size={16} /> Back to home
          </Link>
        </div>
      </header>

      <section className="bg-soft py-14">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">Team &amp; Support</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight md:text-5xl">We&apos;re here to help</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Stuck setting up a router, a package or payments? Talk to a real person on our team.
          </p>
        </div>
      </section>

      {!data ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : !data.open ? (
        <p className="py-16 text-center text-muted">This page is not available right now.</p>
      ) : (
        <>
          <section className="py-14">
            <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
              <h2 className="text-3xl font-black">Get support</h2>
              {channels.length === 0 ? (
                <p className="mt-4 text-muted">Support contacts are coming soon.</p>
              ) : (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {channels.map(({ icon: Icon, label, value, href, note }) => (
                    <a key={label} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex items-center gap-4 rounded-lg border border-line p-5 transition hover:border-line-strong" data-testid="support-channel">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"><Icon size={22} /></span>
                      <span>
                        <span className="block text-sm font-semibold text-muted">{label}{note && ` · ${note}`}</span>
                        <span className="block font-bold">{value}</span>
                      </span>
                    </a>
                  ))}
                </div>
              )}
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
                {support.hours && <span className="flex items-center gap-2"><Clock size={16} /> {support.hours}</span>}
                <span className="flex items-center gap-2"><MapPin size={16} /> {BUSINESS_LOCATION}</span>
                <Link href="/learn" className="flex items-center gap-2 font-semibold text-ink hover:underline"><BookOpen size={16} /> Learn to set it up yourself</Link>
              </div>
            </div>
          </section>

          {data.teams.map((team, ti) => (
            <section key={team.id} className={`border-t border-line py-14 ${ti % 2 === 0 ? "bg-soft" : ""}`} data-testid="team-section">
              <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
                <h2 className="text-3xl font-black">{team.name}</h2>
                <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {team.members.map((m) => (
                    <article key={m.id} className="rounded-lg border border-line bg-surface p-6 text-center" data-testid="team-card">
                      {m.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- any web address the super admin pastes
                        <img src={m.photoUrl} alt="" className="mx-auto h-24 w-24 rounded-full object-cover" loading="lazy" />
                      ) : (
                        <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-primary text-2xl font-black text-on-primary">{initials(m.name)}</span>
                      )}
                      <h3 className="mt-4 text-lg font-bold">{m.name}</h3>
                      {m.role && <p className="text-sm font-semibold text-muted">{m.role}</p>}
                      {m.bio && <p className="mt-2 text-sm leading-6 text-muted">{m.bio}</p>}
                    </article>
                  ))}
                </div>
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
