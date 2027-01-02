"use client";

// Business dashboard → Help & Support. Every way to reach the HotspotPro team in one row (AI support,
// a help ticket to the HotspotPro team, WhatsApp, call, email, guides), then your tickets, then the
// support team as set by the super admin under Super admin → Support team (teams marked for business
// dashboards). Contact details that are not filled in are not shown.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Clock, Mail, MessageCircle, MessagesSquare, Phone, Sparkles } from "lucide-react";

import { usePortal } from "@/components/shared/portalView";
import { TicketDesk } from "@/components/chat/TicketDesk";
import { AiSupportChat } from "@/components/support/AiSupportChat";
import { TeamPicker, telLink, waNumber, type Support, type Team } from "@/components/support/TeamCards";
import { useMe } from "@/components/dashboard/shared/useMe";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

type Way = { key: string; icon: typeof Phone; title: string; detail: string; href?: string; external?: boolean; onClick?: () => void };

function WayTile({ way }: { way: Way }) {
  const body: ReactNode = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft text-primary">
        <way.icon size={19} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">{way.title}</span>
        <span className="block truncate text-xs text-muted">{way.detail}</span>
      </span>
    </>
  );
  const cls = "flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left transition hover:border-primary hover:bg-soft";
  if (way.onClick) {
    return (
      <button type="button" onClick={way.onClick} className={cls} data-testid={`help-way-${way.key}`}>
        {body}
      </button>
    );
  }
  if (way.href?.startsWith("/") || way.href?.startsWith("#")) {
    return (
      <Link href={way.href} className={cls} data-testid={`help-way-${way.key}`}>
        {body}
      </Link>
    );
  }
  return (
    <a href={way.href} {...(way.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cls} data-testid={`help-way-${way.key}`}>
      {body}
    </a>
  );
}

export default function SupportPage() {
  const [data, setData] = useState<{ teams: Team[]; support: Support } | null>(null);
  const [failed, setFailed] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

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

  // An agent: their own tickets; the guides and the client ID are the business's.
  const portal = usePortal();
  const businessId = useMe()?.clientId;
  const clientId = portal ? undefined : businessId;
  const s = data?.support ?? {};
  const teams = (data?.teams ?? []).filter((t) => t.members.length > 0);
  const ways = [
    { key: "ai", icon: Sparkles, title: "Ask AI support", detail: "Instant answers on how things work", onClick: () => setAiOpen(true) },
    { key: "ticket", icon: MessagesSquare, title: "Open a help ticket", detail: "Goes straight to the HotspotPro team", href: "#tickets" },
    s.whatsapp && { key: "whatsapp", icon: MessageCircle, title: "WhatsApp", detail: s.whatsapp, href: `https://wa.me/${waNumber(s.whatsapp)}`, external: true },
    s.phone && { key: "call", icon: Phone, title: "Call us", detail: s.phone, href: telLink(s.phone) },
    s.email && { key: "email", icon: Mail, title: "Email", detail: s.email, href: `mailto:${s.email}` },
    !portal && { key: "guides", icon: BookOpen, title: "Guides", detail: "Step-by-step documentation", href: "/dashboards/documentation" },
  ].filter(Boolean) as Way[];

  return (
    <section className="space-y-8" data-testid="support-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-ink">Help &amp; Support</h1>
          <p className="mt-1 text-sm text-muted">Get help from AI support or the HotspotPro team.</p>
          {clientId && <p className="mt-2 text-sm text-ink-2" data-testid="client-id">Your client ID: <b className="select-all font-mono text-ink">{clientId}</b> <InfoTip label="About your client ID">Give it to the HotspotPro team when you need help, so they find your business at once. It is not a password.</InfoTip></p>}
        </div>
        {s.hours && (
          <p className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-sm text-muted" data-testid="support-hours">
            <Clock size={14} /> {s.hours}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6" data-testid="help-ways">
        {ways.map((w) => (
          <WayTile key={w.key} way={w} />
        ))}
      </div>

      <div id="tickets" className="scroll-mt-6" data-testid="help-tickets">
        <h2 className="mb-3 flex items-center gap-1.5 text-xl font-black text-ink">
          Your help tickets
          <InfoTip label="About help tickets">
            Write to the HotspotPro team here. You can add screenshots or a voice note, and start a video call if you need to show them something. Replies show here.
          </InfoTip>
        </h2>
        <TicketDesk url={portal ? `/api/support?agentId=${encodeURIComponent(portal.agent.id)}` : undefined} />
      </div>

      {failed && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">Could not load the support team. Check your connection and try again.</p>}
      {!data && !failed && <p className="text-sm text-muted">Loading…</p>}

      {teams.length > 0 && (
        <div data-testid="support-team-section">
          <h2 className="mb-3 text-xl font-black text-ink">Support team</h2>
          <TeamPicker teams={teams} />
        </div>
      )}

      {aiOpen && <AiSupportChat onClose={() => setAiOpen(false)} />}
    </section>
  );
}
