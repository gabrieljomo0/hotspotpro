"use client";

// Super admin → New features. Every new feature starts here switched off: only the super admin sees it, in their own
// dashboard, in a business opened with "Open its dashboard", and in agent views opened from there. Test it, then
// release it to every business with its switch. Switching it off again takes it back to super admin only.

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, FlaskConical } from "lucide-react";

import { FEATURE_SECTION_GROUPS } from "@/components/dashboard/data/dashboard-data";
import { FEATURES, type FeatureKey } from "@/components/dashboard/shared/features";
import { Badge, Card, Loading, ago, api, useApi } from "../ui";
import { Toggle } from "../Toggle";

type State = { released: boolean; at?: string; by?: string };
type Data = { features: Record<FeatureKey, State> };

export default function NewFeaturesPage() {
  const { data, error, reload } = useApi<Data>("/api/super/features");
  const [busy, setBusy] = useState<FeatureKey | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (!data) return <Loading error={error} />;

  async function flip(key: FeatureKey, released: boolean, name: string) {
    const ok = window.confirm(
      released
        ? `Release ${name} to every business? Owners, their staff and agents will see it straight away.`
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
      {note && (
        <p className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${note.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`} data-testid="features-note">
          {note.text}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {FEATURES.map((f) => {
          const st = data.features[f.key] ?? { released: false };
          const pages = FEATURE_SECTION_GROUPS.find((g) => f.sections?.includes(g.title))?.items ?? [];
          return (
            <Card key={f.key} title={f.name} subtitle={f.about}>
              <div className="flex flex-wrap items-center gap-3" data-testid={`feature-${f.key}`}>
                <Toggle on={st.released} onChange={(v) => !busy && void flip(f.key, v, f.name)} label={`Release ${f.name}`} testId={`feature-toggle-${f.key}`} />
                {st.released ? <Badge tone="green">Live for every business</Badge> : <Badge tone="amber">Testing: only you</Badge>}
                {st.at && <span className="text-xs text-muted">{st.released ? "Released" : "Taken back"} {ago(st.at)}{st.by ? ` by ${st.by}` : ""}</span>}
                <Link href={f.tryHref} className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:underline" data-testid={`feature-try-${f.key}`}>
                  Open to test <ExternalLink size={14} />
                </Link>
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
