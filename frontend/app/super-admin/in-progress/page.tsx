"use client";

// Super admin → New features. Every new feature starts here switched off: it shows only in the super admin's own
// business and in testing accounts (a business's page → Controls → Testing account). Test it, then
// release it to every business with its switch. Switching it off again takes it back to super admin only.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink } from "lucide-react";

import { FEATURE_SECTION_GROUPS } from "@/components/dashboard/data/dashboard-data";
import { FEATURES, setOwnerPreview, useOwnerPreview, type FeatureKey } from "@/components/dashboard/shared/features";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Badge, Card, Loading, ago, api, inputClass, useApi, PageInfo } from "../ui";
import { Toggle } from "../Toggle";

type State = { released: boolean; at?: string; by?: string; checks?: string[]; tenants?: string[] };
type Business = { id: string; name: string };
type Data = { features: Record<FeatureKey, State> };

export default function NewFeaturesPage() {
  const { data, error, reload } = useApi<Data>("/api/super/features");
  const [busy, setBusy] = useState<FeatureKey | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const ownerPreview = useOwnerPreview();
  const { data: tenantData } = useApi<{ tenants: Business[] }>("/api/super/tenants", 0);

  if (!data) return <Loading error={error} />;

  async function tick(key: FeatureKey, check: string, done: boolean) {
    try {
      await api("/api/super/features", { method: "POST", body: JSON.stringify({ key, check, done }) });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
  }

  async function saveEarly(key: FeatureKey, tenants: string[], name: string) {
    setNote(null);
    try {
      await api("/api/super/features", { method: "POST", body: JSON.stringify({ key, tenants }) });
      setNote({ ok: true, text: tenants.length ? `${name}: ${tenants.length} business${tenants.length === 1 ? " has" : "es have"} it early.` : `${name}: no business has it early now.` });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
  }

  async function flip(key: FeatureKey, released: boolean, name: string, left: number) {
    const ok = await askConfirm(
      released
        ? `${left > 0 ? `You haven't ticked ${left} of its test steps yet. ` : ""}Release ${name} to every business? Owners, their staff and agents will see it straight away.`
        : `Take ${name} back? Businesses stop seeing it; only your own business and testing accounts have it until you release it.`,
    );
    if (!ok) return;
    setBusy(key);
    setNote(null);
    try {
      await api("/api/super/features", { method: "POST", body: JSON.stringify({ key, released }) });
      setNote({ ok: true, text: released ? `${name} is now live for every business.` : `${name} is back to testing: businesses no longer see it.` });
      await reload();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageInfo>A new feature stays here until you release it. While it is off it shows only in your own business and in accounts you marked as a testing account (open the business, then Controls), tagged &quot;Testing&quot;. A real business you open shows only what its owner sees. Use Early access to give it to a few businesses first. Switch it on to give it to every business; switch it off to take it back while you fix it.</PageInfo>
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
                {st.released ? (
                  <Badge tone="green">Live for every business</Badge>
                ) : st.tenants?.length ? (
                  <Badge tone="blue">Testing: you and {st.tenants.length} business{st.tenants.length === 1 ? "" : "es"}</Badge>
                ) : (
                  <Badge tone="amber">Testing: only you</Badge>
                )}
                {st.at && <span className="text-xs text-muted">{st.released ? "Released" : "Taken back"} {ago(st.at)}{st.by ? ` by ${st.by}` : ""}</span>}
                <Link href={f.tryHref} className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:underline" data-testid={`feature-try-${f.key}`}>
                  Open to test <ExternalLink size={14} />
                </Link>
              </div>
              {!st.released && (
                <EarlyAccess
                  featureKey={f.key}
                  businesses={tenantData?.tenants ?? []}
                  chosen={st.tenants ?? []}
                  onSave={(ids) => saveEarly(f.key, ids, f.name)}
                />
              )}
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

/** Give a feature to a few chosen businesses before releasing it to everyone. */
function EarlyAccess({ featureKey, businesses, chosen, onSave }: { featureKey: FeatureKey; businesses: Business[]; chosen: string[]; onSave: (ids: string[]) => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const picked = new Set(chosen);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...businesses]
      .sort((a, b) => Number(picked.has(b.id)) - Number(picked.has(a.id)) || a.name.localeCompare(b.name))
      .filter((b) => !q || b.name.toLowerCase().includes(q))
      .slice(0, 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- picked is rebuilt from chosen
  }, [businesses, query, chosen]);
  async function toggle(id: string, on: boolean) {
    setSaving(true);
    const next = on ? [...chosen, id] : chosen.filter((x) => x !== id);
    await onSave(next).finally(() => setSaving(false));
  }
  return (
    <details className="mt-4 rounded-xl border border-line-soft px-3 py-2" data-testid={`early-${featureKey}`}>
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-ink">
        Early access
        <span className="text-xs font-semibold text-muted">{chosen.length ? `${chosen.length} business${chosen.length === 1 ? "" : "es"}` : "none"}</span>
        <InfoTip label="About early access">
          Tick a business to give it this feature now, before you release it to everyone. Its owner, staff and agents see it as a normal part of their dashboard. Untick to take it away.
        </InfoTip>
      </summary>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search businesses" className={`${inputClass} mt-2`} data-testid={`early-search-${featureKey}`} />
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
        {shown.map((b) => (
          <li key={b.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-soft">
              <input
                type="checkbox"
                disabled={saving}
                checked={picked.has(b.id)}
                onChange={(e) => void toggle(b.id, e.target.checked)}
                className="h-4 w-4 accent-[var(--color-primary)]"
                data-testid={`early-${featureKey}-${b.id}`}
              />
              <span className="truncate text-ink-2">{b.name}</span>
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-2 py-1 text-sm text-muted">No business matches.</li>}
      </ul>
    </details>
  );
}
