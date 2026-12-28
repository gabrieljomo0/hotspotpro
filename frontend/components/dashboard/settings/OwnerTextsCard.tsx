"use client";

// Settings → Messages & alerts → Texts to you: what the owner is texted about their own business. The server sends
// them (backend server/ownerTexts.ts); each switch is saved at once.

import { useCallback, useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import { Toggle } from "./SettingsFormControls";

type View = {
  phone: string; own: boolean; canBuy: boolean; routersFree: boolean;
  texts: { key: string; label: string; about: string; on: boolean; free: boolean }[];
};

export function useOwnerTexts() {
  const [data, setData] = useState<View | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/owner-texts", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<View>) : null))
      .then((v) => { if (live && v) setData(v); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  const flip = useCallback(async (key: string, on: boolean) => {
    const r = await fetch("/api/owner-texts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, on }) });
    const v = (await r.json().catch(() => null)) as (View & { message?: string }) | null;
    if (!r.ok || !v) throw new Error(v?.message ?? "Could not save. Try again.");
    setData(v);
  }, []);
  return { data, flip };
}

export function OwnerTextsCard() {
  const { showToast } = useDashboard();
  const { data, flip } = useOwnerTexts();
  const [busy, setBusy] = useState("");
  if (!data) return null;
  const { own, canBuy, phone } = data;

  async function change(key: string, on: boolean) {
    setBusy(key);
    try {
      await flip(key, on);
    } catch (e) {
      showToast((e as Error).message);
    }
    setBusy("");
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="owner-texts-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
          <MessageSquareText size={18} /> Texts to you
          <InfoTip label="About these texts">
            They go to your own phone, the one on your account. With your own SMS gateway switched on, that one sends them. Without it, HotspotPro sends them for you.
          </InfoTip>
        </h3>
        <p className={`text-sm ${phone ? "text-muted" : "font-semibold text-amber-700"}`}>{phone ? `Sent to ${phone}` : "No phone number yet: add one under “When a router goes off”."}</p>
      </div>
      <div className="mt-3 grid gap-x-10 md:grid-cols-2">
        {data.texts.map((t) => (
          <div key={t.key} className="flex items-center justify-between gap-3 border-b border-line-soft py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{t.label}</p>
              <p className="text-xs text-muted">{own || canBuy || t.free ? t.about : "Needs your own SMS gateway"}</p>
            </div>
            <Toggle label={t.label} checked={t.on} onChange={() => { if (!busy) void change(t.key, !t.on); }} />
          </div>
        ))}
      </div>
    </article>
  );
}
