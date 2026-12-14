"use client";

// Everything an applicant entered on the captive-portal form, laid out for an
// admin to check: who they are, how to reach them, their ID and selfie (as
// pictures you can enlarge), and a checklist of what looks right and what
// needs a second look.

import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";

import type { AgentProfile } from "../../shared/types";
import { reviewApplication, type ApplicationFiles } from "./applicationReview";

function Field({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-soft py-2 last:border-0">
      <dt className="shrink-0 text-xs text-muted">{label}</dt>
      <dd className={`min-w-0 truncate text-right text-sm font-semibold text-ink ${mono ? "font-mono" : ""}`}>
        {value && value.trim() !== "" ? value : <span className="font-normal text-faint">—</span>}
      </dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-3">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-faint">{title}</p>
      <dl>{children}</dl>
    </div>
  );
}

function Photo({
  label,
  fileName,
  image,
  onZoom,
}: {
  label: string;
  fileName: string | null;
  image?: string;
  onZoom: (src: string, label: string) => void;
}) {
  return (
    <figure className="min-w-0" data-testid={`photo-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <figcaption className="mb-1.5 text-xs font-semibold text-muted">{label}</figcaption>
      {image ? (
        <button
          type="button"
          onClick={() => onZoom(image, label)}
          className="block w-full overflow-hidden rounded-lg border border-line"
          aria-label={`Enlarge ${label}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt={label} className="h-32 w-full object-cover" />
        </button>
      ) : fileName ? (
        <div className="flex h-32 flex-col items-center justify-center rounded-lg bg-soft-2 px-3 text-center">
          <p className="text-xs font-semibold text-muted">Picture not available</p>
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg bg-soft-2 text-xs font-semibold text-faint">
          Not sent
        </div>
      )}
    </figure>
  );
}

export function ApplicationDetails({
  agent,
  everyone,
  files,
  appliedFrom,
  lookedAfterBy,
}: {
  agent: AgentProfile;
  everyone: AgentProfile[];
  files?: ApplicationFiles;
  // The router/site name they applied from, if known.
  appliedFrom?: string | null;
  lookedAfterBy?: string | null;
}) {
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const review = reviewApplication(agent, everyone);
  const portal = !!agent.appliedViaPortal;

  return (
    <div className="space-y-4" data-testid="application-details">
      <section className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="agent-facts">
        <div className="grid divide-y divide-line-soft md:grid-cols-3 md:divide-x md:divide-y-0">
          <Group title="Who">
            <Field label="Full name" value={agent.name} />
            <Field label="Username" value={agent.username} mono />
            <Field label="Agent code" value={agent.agentCode} mono />
          </Group>
          <Group title="Contact">
            <Field label="Phone" value={agent.phone} />
            <Field label="WhatsApp" value={agent.whatsapp} />
            <Field label="Email" value={agent.email} />
            <Field label="Area" value={agent.location} />
          </Group>
          <Group title={portal ? "Application" : "Added"}>
            <Field label={portal ? "Applied on" : "Added on"} value={agent.createdAt} />
            <Field label="How" value={portal ? "Portal sign-up" : "Added by an admin"} />
            <Field label="Router" value={appliedFrom ?? undefined} />
            <Field label="Looked after by" value={lookedAfterBy ?? undefined} />
            <Field label="Last login" value={agent.lastLogin || undefined} />
          </Group>
        </div>
      </section>

      {portal && (
        <section className="rounded-2xl border border-line bg-surface p-5" data-testid="verification-checklist">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-ink">ID and selfie</p>
            <span
              data-testid="checks-summary"
              className={`rounded-full px-3 py-1 text-xs font-bold ${review.passed === review.total ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
            >
              {review.passed} of {review.total} checks passed
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Photo label="ID front" fileName={agent.idFrontFileName} image={files?.idFront} onZoom={(src, label) => setZoom({ src, label })} />
            <Photo label="ID back" fileName={agent.idBackFileName} image={files?.idBack} onZoom={(src, label) => setZoom({ src, label })} />
            <Photo label="Selfie" fileName={agent.faceCaptureFileName} image={files?.face} onZoom={(src, label) => setZoom({ src, label })} />
          </div>
          <details className="group mt-4 rounded-xl bg-soft-2 px-4 py-2.5">
            <summary className="cursor-pointer list-none text-xs font-semibold text-ink-2">
              <span className="group-open:hidden">Show the checks</span>
              <span className="hidden group-open:inline">Hide the checks</span>
            </summary>
            <ul className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {review.checks.map((check) => (
                <li key={check.key} data-testid={`check-${check.key}`} data-ok={check.ok} className="flex items-start gap-2 text-xs">
                  {check.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={14} className="mt-0.5 shrink-0 text-red-500" />}
                  <span>
                    <span className={check.ok ? "text-ink-2" : "font-semibold text-ink"}>{check.label}</span>
                    {!check.ok && <span className="block text-red-600">{check.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      {zoom && (
        <div
          role="dialog"
          aria-label={`${zoom.label} enlarged`}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-6"
          onClick={() => setZoom(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.src} alt={zoom.label} className="max-h-full max-w-full rounded-lg" />
          <button
            type="button"
            aria-label="Close picture"
            className="absolute right-5 top-5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-ink"
            onClick={() => setZoom(null)}
          >
            Close
          </button>
        </div>
      )}
    </div>
  );
}
