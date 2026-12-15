"use client";

// The people of one support team, as cards: photo (or initials), name, role, a few words about them,
// and buttons to reach them (WhatsApp, call, email). Used on the public Team & Support page and on
// every business dashboard's Help & Support page. The super admin fills them in under Super admin →
// Support team; empty fields are not shown.

import { useState } from "react";
import { Mail, MessageCircle, Phone } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export type TeamMember = { id: string; name: string; role: string; photoUrl?: string; bio?: string; phone?: string; email?: string; whatsapp?: string };
export type Team = { id: string; name: string; members: TeamMember[] };
export type Support = { whatsapp?: string; email?: string; phone?: string; hours?: string };

const digits = (n: string) => n.replace(/[^0-9+]/g, "");
/** A Ghana number written 024… becomes 23324… for WhatsApp links. */
export function waNumber(n: string) {
  const d = digits(n).replace(/^\+/, "");
  return d.startsWith("0") ? `233${d.slice(1)}` : d;
}
export const telLink = (n: string) => `tel:${digits(n)}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

const contactClass = "inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft";

export function MemberCard({ m }: { m: TeamMember }) {
  return (
    <article className="flex flex-col rounded-lg border border-line bg-surface p-6 text-center" data-testid="team-card">
      {m.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded photo or any web address the super admin pastes
        <img src={m.photoUrl} alt="" className="mx-auto h-24 w-24 rounded-full object-cover" loading="lazy" />
      ) : (
        <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-primary text-2xl font-black text-on-primary">{initials(m.name)}</span>
      )}
      <h3 className="mt-4 text-lg font-bold text-ink">{m.name}</h3>
      {m.role && <p className="text-sm font-semibold text-muted">{m.role}</p>}
      {m.bio && <p className="mt-2 text-sm leading-6 text-muted">{m.bio}</p>}
      {(m.whatsapp || m.phone || m.email) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {m.whatsapp && (
            <a href={`https://wa.me/${waNumber(m.whatsapp)}`} target="_blank" rel="noopener noreferrer" className={contactClass}>
              <MessageCircle size={13} /> WhatsApp
            </a>
          )}
          {m.phone && (
            <a href={telLink(m.phone)} className={contactClass}>
              <Phone size={13} /> {m.phone}
            </a>
          )}
          {m.email && (
            <a href={`mailto:${m.email}`} className={contactClass}>
              <Mail size={13} /> Email
            </a>
          )}
        </div>
      )}
    </article>
  );
}

export function TeamGrid({ team }: { team: Team }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {team.members.map((m) => (
        <MemberCard key={m.id} m={m} />
      ))}
    </div>
  );
}

const iconButton = "inline-flex h-8 w-8 items-center justify-center rounded-full border border-line text-ink hover:bg-soft";

/** One person in a small horizontal row: photo, name and role, and icon buttons to reach them. */
export function MemberRow({ m }: { m: TeamMember }) {
  return (
    <article className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5" data-testid="team-card">
      {m.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded photo or any web address the super admin pastes
        <img src={m.photoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" loading="lazy" />
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-black text-on-primary">{initials(m.name)}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-sm font-bold text-ink">
          <span className="truncate">{m.name}</span>
          {m.bio && <InfoTip label={`About ${m.name}`}>{m.bio}</InfoTip>}
        </p>
        {m.role && <p className="truncate text-xs text-muted">{m.role}</p>}
      </div>
      <div className="flex shrink-0 gap-1.5">
        {m.whatsapp && (
          <a href={`https://wa.me/${waNumber(m.whatsapp)}`} target="_blank" rel="noopener noreferrer" className={iconButton} title={`WhatsApp ${m.name}`} aria-label={`WhatsApp ${m.name}`}>
            <MessageCircle size={14} />
          </a>
        )}
        {m.phone && (
          <a href={telLink(m.phone)} className={iconButton} title={`Call ${m.phone}`} aria-label={`Call ${m.name}`}>
            <Phone size={14} />
          </a>
        )}
        {m.email && (
          <a href={`mailto:${m.email}`} className={iconButton} title={`Email ${m.email}`} aria-label={`Email ${m.name}`}>
            <Mail size={14} />
          </a>
        )}
      </div>
    </article>
  );
}

/** Every team behind a row of buttons: pick a team, see its people as small rows. */
export function TeamPicker({ teams }: { teams: Team[] }) {
  const [picked, setPicked] = useState(teams[0]?.id ?? "");
  const team = teams.find((t) => t.id === picked) ?? teams[0];
  if (!team) return null;
  return (
    <div data-testid="support-teams">
      {teams.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Support teams">
          {teams.map((t) => {
            const on = t.id === team.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setPicked(t.id)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${on ? "border-primary bg-primary text-on-primary" : "border-line text-ink hover:bg-soft"}`}
                data-testid="support-team-tab"
              >
                {t.name} <span className={on ? "opacity-80" : "text-muted"}>· {t.members.length}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="support-team">
        {team.members.map((m) => (
          <MemberRow key={m.id} m={m} />
        ))}
      </div>
    </div>
  );
}
