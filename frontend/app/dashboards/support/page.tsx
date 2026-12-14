"use client";

// Business dashboard → Help & Support. The HotspotPro support team and how to reach them, exactly as
// the super admin set them under Super admin → Support team (teams marked for business dashboards).

import { useEffect, useState } from "react";
import { Clock, Mail, MessageCircle, Phone } from "lucide-react";

import { TicketDesk } from "@/components/chat/TicketDesk";
import { TeamGrid, telLink, waNumber, type Support, type Team } from "@/components/support/TeamCards";

export default function SupportPage() {
  const [data, setData] = useState<{ teams: Team[]; support: Support } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/support-team", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((body) => {
        if (!cancelled) setData({ teams: Array.isArray(body.teams) ? body.teams : [], support: body.support ?? {} });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const s = data?.support ?? {};
  const contacts = [
    s.whatsapp && { icon: MessageCircle, label: "WhatsApp", value: s.whatsapp, href: `https://wa.me/${waNumber(s.whatsapp)}`, external: true },
    s.phone && { icon: Phone, label: "Call", value: s.phone, href: telLink(s.phone), external: false },
    s.email && { icon: Mail, label: "Email", value: s.email, href: `mailto:${s.email}`, external: false },
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href: string; external: boolean }[];

  return (
    <section className="space-y-6" data-testid="support-page">
      <div>
        <h1 className="text-3xl font-black text-ink">Help &amp; Support</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">The HotspotPro support team. Reach out any time you need help with your routers, payments or vouchers.</p>
      </div>

      <div data-testid="help-tickets">
        <h2 className="mb-1 text-xl font-black text-ink">Your help tickets</h2>
        <p className="mb-3 text-sm text-muted">Write to the HotspotPro team here: add screenshots or a voice note, and start a video call if you need to show them something. Replies show here.</p>
        <TicketDesk side="owner" />
      </div>

      {failed && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">Could not load the support team. Check your connection and try again.</p>}
      {!data && !failed && <p className="text-sm text-muted">Loading…</p>}

      {data && (contacts.length > 0 || s.hours) && (
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-base font-bold text-ink">Contact support</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {contacts.map((c) => (
              <a
                key={c.label}
                href={c.href}
                {...(c.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink hover:bg-soft"
              >
                <c.icon size={16} /> {c.label}: {c.value}
              </a>
            ))}
          </div>
          {s.hours && (
            <p className="mt-3 flex items-center gap-2 text-sm text-muted">
              <Clock size={14} /> {s.hours}
            </p>
          )}
        </div>
      )}

      {data?.teams.map((team) => (
        <div key={team.id} data-testid="support-team">
          <h2 className="mb-4 text-xl font-black text-ink">{team.name}</h2>
          <TeamGrid team={team} />
        </div>
      ))}

      {data && data.teams.length === 0 && contacts.length === 0 && (
        <p className="text-sm text-muted">Support details will appear here soon.</p>
      )}
    </section>
  );
}
