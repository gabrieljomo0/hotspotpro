"use client";

// Settings -> Sites: the business's web address name, e.g. <this site>/b/jnetwifi.
// The owner can always choose it. The address opens a public page only once HotspotPro switches public pages on.

import { useEffect, useState } from "react";
import { Copy, Globe2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";

export function WebAddressCard() {
  const { showToast } = useDashboard();
  const [saved, setSaved] = useState("");
  const [handle, setHandle] = useState("");
  const [pagesOn, setPagesOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    let stop = false;
    fetch("/api/business/handle", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { handle?: string; pagesOn?: boolean } | null) => {
        if (stop) return;
        setOrigin(window.location.origin);
        if (!d) return;
        setSaved(d.handle ?? "");
        setHandle(d.handle ?? "");
        setPagesOn(d.pagesOn === true);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const clean = handle.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const dirty = clean !== saved;
  const address = `${origin}/b/${saved}`;

  async function save() {
    setBusy(true);
    setError("");
    const r = await fetch("/api/business/handle", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handle: clean }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { handle?: string; pagesOn?: boolean; message?: string };
    setBusy(false);
    if (!r?.ok) return setError(d.message ?? "Could not save.");
    setSaved(d.handle ?? "");
    setHandle(d.handle ?? "");
    showToast(d.handle ? "Web address saved." : "Web address removed.");
  }

  return (
    <article className="mb-6 rounded-2xl border border-line bg-surface p-6 md:p-8" data-testid="web-address">
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <Globe2 size={18} /> Your web address
        <InfoTip label="About your web address">
          Choose a short name for your business, like your business name or username. It becomes your own web address on HotspotPro, to put on flyers and
          share on WhatsApp. Letters, numbers and dashes only.
        </InfoTip>
      </h3>

      <div className="mt-4 flex max-w-xl items-stretch overflow-hidden rounded-xl border border-line-strong focus-within:border-focus">
        <span className="flex items-center bg-soft px-3 text-sm text-muted">{origin.replace(/^https?:\/\//, "")}/b/</span>
        <input
          data-testid="web-address-input"
          value={handle}
          maxLength={30}
          onChange={(e) => {
            setHandle(e.target.value);
            setError("");
          }}
          placeholder="your-business"
          className="min-w-0 flex-1 bg-surface px-3 py-2.5 text-sm outline-none"
        />
      </div>
      {error && <p className="mt-2 text-sm font-semibold text-red-600">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {saved && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(address);
              showToast("Address copied.");
            }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:underline"
          >
            <Copy size={14} /> Copy address
          </button>
        )}
        <span className="flex-1" />
        <button type="button" disabled={!dirty || busy} onClick={() => setHandle(saved)} className="rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" data-testid="web-address-save" disabled={!dirty || busy} onClick={() => void save()} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>

      <p className="mt-4 rounded-xl bg-soft px-4 py-3 text-xs text-muted" data-testid="web-address-status">
        {pagesOn
          ? "Your address opens your public page: your packages, contact numbers and WhatsApp group."
          : "Your name is saved and kept for you. The page behind the address is not open yet: HotspotPro will switch business pages on soon."}
      </p>
    </article>
  );
}
