"use client";

// Super admin → Landing menu. Which items show in the landing page menu (and their sections), the
// Shop address, and extra menu items for pages still to come. Saves only these settings.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { Card, Loading, api, inputClass, primaryButton, quietButton, useApi } from "../ui";
import { Toggle } from "../Toggle";

type CustomNav = { id?: string; label: string; url: string; show: boolean; comingSoon: boolean };
type Site = {
  nav: Record<string, boolean>;
  navItems: { key: string; label: string }[];
  customNav: CustomNav[];
  shopUrl: string;
};

export default function LandingMenuPage() {
  const { data, error, reload } = useApi<Site>("/api/super/site", 60000);
  const [nav, setNav] = useState<Record<string, boolean>>({});
  const [custom, setCustom] = useState<CustomNav[]>([]);
  const [shopUrl, setShopUrl] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!data || loaded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the form once from the server
    setNav(data.nav);
    setCustom(data.customNav);
    setShopUrl(data.shopUrl ?? "");
    setLoaded(true);
  }, [data, loaded]);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/site", { method: "POST", body: JSON.stringify({ action: "save", nav, customNav: custom, shopUrl }) });
      setMessage({ ok: true, text: "Saved. The landing page shows the change the next time it opens." });
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const moveCustom = (i: number, d: -1 | 1) =>
    setCustom((list) => {
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  if (!data || !loaded) return <Loading error={error} />;

  return (
    <div className="space-y-6">
      {message && <p className={`rounded-lg px-4 py-3 text-sm ${message.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`}>{message.text}</p>}

      <Card title="Landing page menu" subtitle="Home, Features, About, Pricing, Devices, FAQ and Contact are always on the landing page. These switches show or hide the other pages. Press Save to apply.">
        <ul className="divide-y divide-line">
          {data.navItems.map((item) => (
            <li key={item.key} className="flex items-center justify-between py-2">
              <span className="text-sm font-semibold text-ink">{item.label}</span>
              <Toggle on={nav[item.key] !== false} onChange={(v) => setNav((n) => ({ ...n, [item.key]: v }))} label={`Show ${item.label}`} testId={`nav-${item.key}`} />
            </li>
          ))}
        </ul>

        <div className="mt-6 border-t border-line pt-5">
          <label className="block max-w-xl text-sm font-semibold text-ink">
            Shop address
            <span className="block text-xs font-normal text-muted">Leave empty to use the HotspotPro Shop (/shop), with items and orders under Super admin → Shop. Or enter your own e-commerce site, e.g. https://shop.yoursite.com.</span>
            <input className={`${inputClass} mt-1`} placeholder="https://…" value={shopUrl} onChange={(e) => setShopUrl(e.target.value)} data-testid="shop-url" />
          </label>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <p className="text-sm font-semibold text-ink">More menu items</p>
          <p className="text-xs text-muted">
            For pages still to come (Shop, Book us, Support…) or any link. With no address, or with &quot;Coming soon&quot; ticked, it shows a &quot;Soon&quot; tag and does not open anything.
          </p>
          <div className="mt-3 space-y-2">
            {custom.map((c, i) => (
              <div key={c.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3" data-testid="custom-nav">
                <input className={`${inputClass} w-40`} placeholder="Name, e.g. Shop" maxLength={30} value={c.label} onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input className={`${inputClass} min-w-[200px] flex-1`} placeholder="Address: /shop or https://… (empty = coming soon)" value={c.url} onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={c.comingSoon} onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, comingSoon: e.target.checked } : x)))} />
                  Coming soon
                </label>
                <span className="flex items-center gap-1.5 text-sm">
                  Show <Toggle on={c.show} onChange={(v) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, show: v } : x)))} label={`Show ${c.label || "link"}`} />
                </span>
                <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => moveCustom(i, -1)}><ArrowUp size={14} /></button>
                <button type="button" className={quietButton} aria-label="Move down" disabled={i === custom.length - 1} onClick={() => moveCustom(i, 1)}><ArrowDown size={14} /></button>
                <button type="button" className={quietButton} aria-label="Remove" onClick={() => confirmThen(`Remove ${c.label || "this link"} from the menu? It is gone once you save.`, "Remove", () => setCustom((l) => l.filter((_, j) => j !== i)))}><Trash2 size={14} /></button>
              </div>
            ))}
            {custom.length < 12 && (
              <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setCustom((l) => [...l, { label: "", url: "", show: true, comingSoon: true }])} data-testid="add-custom-nav">
                <Plus size={14} /> Add a menu item
              </button>
            )}
          </div>
        </div>
      </Card>

      <div className="flex items-center gap-3">
        <button type="button" className={primaryButton} disabled={busy} onClick={save} data-testid="menu-save">Save landing menu</button>
      </div>
    </div>
  );
}
