"use client";

// The people of one support team, as cards: photo (or initials), name, role, a few words about them,
// and buttons to reach them (WhatsApp, call, email). Used on the public Team & Support page and on
// every business dashboard's Help & Support page. The super admin fills them in under Super admin →
// Support team; empty fields are not shown.

import { Mail, MessageCircle, Phone } from "lucide-react";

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
