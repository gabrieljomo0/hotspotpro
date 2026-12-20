"use client";

// Super admin → New features. Every new feature starts here switched off: only the super admin sees it, in their own
// dashboard, in a business opened with "Open its dashboard", and in agent views opened from there. Test it, then
// release it to every business with its switch. Switching it off again takes it back to super admin only.

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, FlaskConical } from "lucide-react";

import { FEATURE_SECTION_GROUPS } from "@/components/dashboard/data/dashboard-data";
import { FEATURES, setOwnerPreview, useOwnerPreview, type FeatureKey } from "@/components/dashboard/shared/features";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Badge, Card, Loading, ago, api, useApi } from "../ui";
import { Toggle } from "../Toggle";

type State = { released: boolean; at?: string; by?: string; checks?: string[] };
type Data = { features: Record<FeatureKey, State> };

export default function NewFeaturesPage() {
  const { data, error, reload } = useApi<Data>("/api/super/features");
  const [busy, setBusy] = useState<FeatureKey | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const ownerPreview = useOwnerPreview();

  if (!data) return <Loading error={error} />;

  async function tick(key: FeatureKey, check: string, done: boolean) {
    try {
      await api("/api/super/features", { method: "POST", body: JSON.stringify({ key, check, done }) });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
  }

  async function flip(key: FeatureKey, released: boolean, name: string, left: number) {
    const ok = window.confirm(
      released
        ? `${left > 0 ? `You haven't ticked ${left} of its test steps yet. ` : ""}Release ${name} to every business? Owners, their staff and agents will see it straight away.`
        : `Take ${name} back? Businesses stop seeing it; only you can open it again until you release it.`,
    );
    if (!ok) return;
    setBusy(key);
    setNote(null);
    try {
      await api("/api/super/features", { method: "POST", body: JSON.stringify({ key, released }) });
      setNote({ ok: true, text: released ? `${name} is now live for every business.` : `${name} is back to testing: only you see it.` });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <h1 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight">
        <FlaskConical size={26} /> New features
      </h1>
      <p className="mb-6 text-sm text-muted">
        A new feature stays here until you release it. While it is off only you see it, tagged &quot;Testing&quot;: in your own dashboard, in any business you open
        with &quot;Open its dashboard&quot;, and in agent views opened from there. Switch it on to give it to every business; switch it off to take it back while you fix it.
      </p>
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3" data-testid="owner-preview-row">
        <Toggle on={ownerPreview} onChange={(v) => setOwnerPreview(v)} label="See it as owners will" testId="owner-preview-toggle" />
        <span className="text-sm font-semibold text-ink">See it as owners will</span>
        <InfoTip label="About the preview">
          Hides the Testing tags and notes in your dashboard, on this browser only, so you see a feature exactly as owners will once you release it. Nothing changes for anyone else.
        </InfoTip>
      </div>
      {note && (
        <p className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${note.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`} data-testid="features-note">
          {note.text}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {FEATURES.map((f) => {
          const st = data.features[f.key] ?? { released: false };
          const ticked = new Set(st.checks ?? []);
          const left = f.steps.filter((x) => !ticked.has(x.id)).length;
          const pages = FEATURE_SECTION_GROUPS.find((g) => f.sections?.includes(g.title))?.items ?? [];
          return (
            <Card key={f.key} title={f.name} subtitle={f.about}>
              <div className="flex flex-wrap items-center gap-3" data-testid={`feature-${f.key}`}>
                <Toggle on={st.released} onChange={(v) => !busy && void flip(f.key, v, f.name, left)} label={`Release ${f.name}`} testId={`feature-toggle-${f.key}`} />
                {st.released ? <Badge tone="green">Live for every business</Badge> : <Badge tone="amber">Testing: only you</Badge>}
                {st.at && <span className="text-xs text-muted">{st.released ? "Released" : "Taken back"} {ago(st.at)}{st.by ? ` by ${st.by}` : ""}</span>}
                <Link href={f.tryHref} className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:underline" data-testid={`feature-try-${f.key}`}>
                  Open to test <ExternalLink size={14} />
                </Link>
              </div>
              <div className="mt-4 border-t border-line-soft pt-3" data-testid={`feature-steps-${f.key}`}>
                <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                  Try it yourself
                  <span className="text-xs font-semibold text-muted">{f.steps.length - left} of {f.steps.length} done</span>
                  {f.checkedOnTestCopy && (
                    <InfoTip label="Checked on the test copy">
                      <span className="mb-1 block font-semibold">Already checked on the test copy, before it went live (hidden):</span>
                      {f.checkedOnTestCopy.map((c) => (
                        <span key={c} className="flex gap-1.5"><CheckCircle2 size={13} className="mt-0.5 shrink-0" /> {c}</span>
                      ))}
                    </InfoTip>
                  )}
                </p>
                <ul className="space-y-1.5">
                  {f.steps.map((step) => (
                    <li key={step.id} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={ticked.has(step.id)}
                        onChange={(e) => void tick(f.key, step.id, e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
                        aria-label={step.text}
                        data-testid={`step-${f.key}-${step.id}`}
                      />
                      <span className={ticked.has(step.id) ? "text-muted line-through" : "text-ink-2"}>
                        {step.text}
                        {step.href && (
                          <Link href={step.href} className="ml-1 font-semibold text-ink underline">Open</Link>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {pages.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {pages.map((item) => (
                    <Link key={item.href} href={item.href ?? "#"} className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold text-ink-2 hover:text-ink">
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
