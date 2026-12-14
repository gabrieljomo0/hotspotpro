"use client";

// Agent page -> Application details: who the agent is, how to reach them, and (for people who applied
// on the captive portal) the ID photos and selfie they sent, a short check list and the decision.
// Everything here is the agent's own saved data; nothing is made up.

import { useState } from "react";
import { CheckCircle2, Mail, MapPin, MessageCircle, Phone, XCircle } from "lucide-react";

import type { AgentProfile, ApprovalRequest } from "../../shared/types";
import { reviewApplication, type ApplicationFiles } from "./applicationReview";
import { AgentNotesCard } from "../detail/AgentNotesCard";

const digits = (v: string) => v.replace(/[^0-9]/g, "").replace(/^0/, "233");

function Card({ title, note, children, testId }: { title: string; note?: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <section className="rounded-2xl border border-line bg-surface" data-testid={testId}>
      <header className="border-b border-line-soft px-5 py-3">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {note && <p className="text-xs text-muted">{note}</p>}
      </header>
      {children}
    </section>
  );
}

function Contact({ icon, label, value, href }: { icon: React.ReactNode; label: string; value?: string | null; href?: string }) {
  const has = !!value && value.trim() !== "";
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-soft text-ink-2">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted">{label}</span>
        <span className={`block truncate text-sm ${has ? "font-semibold text-ink" : "text-faint"}`}>{has ? value : "Not given"}</span>
      </span>
      {has && href && (
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink-2 hover:bg-soft">
          Open
        </a>
      )}
    </li>
  );
}

function Photo({ label, image, onZoom }: { label: string; image?: string; onZoom: (src: string, label: string) => void }) {
  return (
    <figure data-testid={`photo-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      {image ? (
        <button type="button" onClick={() => onZoom(image, label)} className="block w-full overflow-hidden rounded-xl border border-line" aria-label={`Enlarge ${label}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt={label} className="h-40 w-full object-cover" />
        </button>
      ) : (
        <div className="grid h-40 place-items-center rounded-xl border border-dashed border-line bg-soft-2 px-3 text-center text-xs text-muted">No picture</div>
      )}
      <figcaption className="mt-1.5 text-xs font-semibold text-ink-2">{label}</figcaption>
    </figure>
  );
}

export function AgentApplicationTab({
  agent,
  everyone,
  files,
  appliedFrom,
  lookedAfterBy,
  pending,
  decided,
  onDecide,
  onSaveNotes,
}: {
  agent: AgentProfile;
  everyone: AgentProfile[];
  files?: ApplicationFiles;
  appliedFrom: string | null;
  lookedAfterBy: string | null;
  pending?: ApprovalRequest;
  decided?: ApprovalRequest;
  onDecide: (id: string, status: "Approved" | "Rejected", reason: string) => void;
  onSaveNotes: (notes: string) => void;
}) {
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const [reason, setReason] = useState("");
  const applied = !!agent.appliedViaPortal;
  const review = applied ? reviewApplication(agent, everyone) : null;
  const initials = agent.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]" data-testid="application-tab">
      <div className="space-y-5">
        {/* Who they are */}
        <section className="rounded-2xl border border-line bg-surface p-5" data-testid="agent-profile">
          <div className="mb-4 flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary text-lg font-black text-on-primary">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-ink">{agent.name}</p>
              <p className="truncate text-sm text-muted">
                <span className="font-mono">{agent.username}</span> · {agent.agentCode}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line-soft pt-4 text-sm sm:grid-cols-4" data-testid="agent-facts">
            {[
              [applied ? "Applied" : "Added", agent.createdAt || "—"],
              ["How", applied ? "Portal sign-up" : "Added by admin"],
              ["Router", appliedFrom ?? "Not set"],
              ["Looked after by", lookedAfterBy ?? "You (owner)"],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="truncate font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* What they sent (portal applicants only) */}
        {applied && (
          <Card title="ID and selfie" note="Compare the face on the ID with the selfie. Click a picture to enlarge it." testId="identity">
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              <Photo label="ID front" image={files?.idFront} onZoom={(src, label) => setZoom({ src, label })} />
              <Photo label="ID back" image={files?.idBack} onZoom={(src, label) => setZoom({ src, label })} />
              <Photo label="Selfie" image={files?.face} onZoom={(src, label) => setZoom({ src, label })} />
            </div>
          </Card>
        )}

        {review && (
          <Card title="Checks" note={`${review.passed} of ${review.total} look right. Your own look at the pictures is the real check.`} testId="verification-checklist">
            <ul className="grid gap-x-6 px-5 py-3 sm:grid-cols-2">
              {review.checks.map((c) => (
                <li key={c.key} data-testid={`check-${c.key}`} data-ok={c.ok} className="flex items-start gap-2 py-1.5 text-sm">
                  {c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />}
                  <span className={c.ok ? "text-ink-2" : "font-semibold text-ink"}>
                    {c.label}
                    {!c.ok && <span className="block text-xs font-normal text-red-600">{c.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <AgentNotesCard notes={agent.notes ?? ""} onSave={onSaveNotes} />
      </div>

      <div className="space-y-5">
        {pending ? (
          <section className="rounded-2xl border-2 border-amber-300 bg-surface p-5" data-testid="application-decision">
            <p className="text-sm font-bold text-amber-800">Waiting for your decision</p>
            <p className="mb-3 text-xs text-amber-700">Sent {pending.createdAt}</p>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, if you reject (optional)" className="mb-3 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => onDecide(pending.id, "Approved", reason)} className="h-10 rounded-lg bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700">Approve</button>
              <button type="button" onClick={() => onDecide(pending.id, "Rejected", reason)} className="h-10 rounded-lg border border-red-200 text-sm font-bold text-red-600 hover:bg-red-50">Reject</button>
            </div>
          </section>
        ) : decided ? (
          <section className={`rounded-2xl border px-5 py-4 ${decided.status === "Approved" ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
            <p className={`text-sm font-bold ${decided.status === "Approved" ? "text-emerald-800" : "text-red-800"}`}>{decided.status}</p>
            <p className="text-xs text-muted">by {decided.decidedBy} on {decided.decidedAt}</p>
            {decided.reason && <p className="mt-1 text-xs italic text-muted">&ldquo;{decided.reason}&rdquo;</p>}
          </section>
        ) : null}

        <Card title="Contact">
          <ul className="divide-y divide-line-soft" data-testid="agent-contact">
            <Contact icon={<Phone size={15} />} label="Phone" value={agent.phone} href={agent.phone ? `tel:${agent.phone.replace(/\s/g, "")}` : undefined} />
            <Contact icon={<MessageCircle size={15} />} label="WhatsApp" value={agent.whatsapp} href={agent.whatsapp ? `https://wa.me/${digits(agent.whatsapp)}` : undefined} />
            <Contact icon={<Mail size={15} />} label="Email" value={agent.email} href={agent.email ? `mailto:${agent.email}` : undefined} />
            <Contact icon={<MapPin size={15} />} label="Area" value={agent.location} />
          </ul>
        </Card>
        <p className="px-1 text-xs text-muted">Last signed in: <span className="font-semibold text-ink-2">{agent.lastLogin || "Never"}</span></p>
      </div>

      {zoom && (
        <div role="dialog" aria-label={`${zoom.label} enlarged`} className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-6" onClick={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.src} alt={zoom.label} className="max-h-full max-w-full rounded-lg" />
          <button type="button" aria-label="Close picture" className="absolute right-5 top-5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-ink" onClick={() => setZoom(null)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}
