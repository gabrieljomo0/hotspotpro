"use client";

// The people who build the system, inside the landing page's footer. Published under Super admin → Our team.
// A card opens the whole profile: about them, what they have done, and their qualifications.

import { useEffect, useState } from "react";
import { X } from "lucide-react";

export type Builder = { id: string; name: string; role: string; about?: string; work?: string; qualifications?: string; link?: string; photoUrl?: string };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

function Face({ person, className }: { person: Builder; className: string }) {
  return person.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- an uploaded photo served by our own address
    <img src={person.photoUrl} alt="" loading="lazy" className={`${className} shrink-0 rounded-full object-cover`} />
  ) : (
    <span className={`${className} grid shrink-0 place-items-center rounded-full bg-primary font-black text-on-primary`}>{initials(person.name)}</span>
  );
}

export function LandingTeam({ people }: { people: Builder[] }) {
  const [open, setOpen] = useState<Builder | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <section id="our-team" className="scroll-mt-24 border-t border-white/10" data-testid="landing-team">
      <div className="mx-auto max-w-[1300px] px-5 py-12 lg:px-8">
        <h2 className="text-2xl font-black tracking-tight">Our team</h2>
        <p className="mt-1 text-sm text-white/70">The people who build HotspotPro.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {people.map((p) => (
            <button key={p.id} type="button" onClick={() => setOpen(p)} className="flex items-start gap-4 rounded-2xl border border-white/15 p-4 text-left transition hover:bg-white/5" data-testid="landing-team-person">
              <Face person={p} className="h-16 w-16 text-lg" />
              <span className="min-w-0">
                <span className="block break-words font-bold">{p.name}</span>
                <span className="block break-words text-sm text-white/70">{p.role}</span>
                {(p.about || p.work) && <span className="mt-1 line-clamp-2 break-words text-sm text-white/85">{p.about || p.work}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(null)}>
          <div role="dialog" aria-modal="true" aria-label={open.name} className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-2xl bg-surface p-6 text-ink" onClick={(e) => e.stopPropagation()} data-testid="landing-team-dialog">
            <div className="flex items-start gap-4">
              <Face person={open} className="h-20 w-20 text-xl" />
              <div className="min-w-0 flex-1">
                <p className="break-words text-xl font-black">{open.name}</p>
                <p className="break-words text-muted">{open.role}</p>
              </div>
              <button type="button" autoFocus onClick={() => setOpen(null)} aria-label="Close" className="rounded-lg p-2 text-muted hover:bg-soft"><X size={18} /></button>
            </div>
            {([["About", open.about], ["What they have done", open.work], ["Qualifications", open.qualifications]] as const).filter(([, v]) => v).map(([title, v]) => (
              <div key={title} className="mt-5">
                <p className="text-sm font-bold">{title}</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-ink-2">{v}</p>
              </div>
            ))}
            {open.link && <a href={open.link} target="_blank" rel="noopener noreferrer" className="mt-5 inline-block text-sm font-bold underline">See their page</a>}
          </div>
        </div>
      )}
    </section>
  );
}
