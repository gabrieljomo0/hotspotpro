"use client";

// Settings → Site blocking: one switch against torrents, pirated downloads and adult sites (for a line such as
// Starlink), and below it the websites the business's WiFi customers may not open. Every router of the business picks the list up at its next check-in (about a minute).
// While HotspotPro does not charge for it, it is free; once it does, it runs during the free days and
// then while paid (Paystack, like the subscription).

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Ban, Globe, Plus, Search, ShieldAlert, ShieldCheck, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { billingMoney, useBilling } from "@/components/dashboard/shared/useBilling";
import { PaystackRenew } from "@/components/dashboard/settings/PaystackRenew";
import { Toggle } from "@/components/dashboard/settings/SettingsFormControls";

type View = {
  protect: boolean;
  adult: boolean;
  domains: string[];
  max: number;
  access: { active: boolean; mode: "free" | "trial" | "paid" | "expired"; untilMs: number | null };
  plan: { charging: boolean; price: number; freeDays: number; currency: string; payOnline: boolean };
};

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-6";
// Sites owners most often ask to block (they use a lot of data). Only offered, never added by themselves.
const QUICK = ["telegram.org", "tiktok.com", "youtube.com", "netflix.com", "facebook.com", "instagram.com", "bet9ja.com", "sportybet.com"];

const day = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** "https://www.x.com/page" -> "x.com" (the server checks again). */
function clean(raw: string) {
  const d = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^\*\./, "").replace(/^www\./, "").replace(/\.$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : "";
}

export function SiteBlockingPanel() {
  const { showToast } = useDashboard();
  const billing = useBilling();
  const [view, setView] = useState<View | null>(null);
  const [text, setText] = useState("");
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const checked = useRef(false);

  const load = useCallback(() => {
    fetch("/api/site-blocking", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: View | null) => v && setView(v))
      .catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  // Back from Paystack's card page: confirm the payment once.
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference) return;
    window.history.replaceState(null, "", window.location.pathname);
    fetch(`/api/billing/verify?reference=${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: (await r.json().catch(() => ({}))) as { message?: string } }))
      .then(({ ok, body }) => {
        showToast(ok ? body.message ?? "Payment received." : body.message ?? "Could not confirm the payment.");
        load();
      })
      .catch(() => showToast("Could not confirm the payment. If money left your account it will be added shortly."));
  }, [showToast, load]);

  async function save(patch: { protect?: boolean; adult?: boolean; domains?: string[] }, done: string) {
    setBusy(true);
    const r = await fetch("/api/site-blocking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).catch(() => null);
    const body = (await r?.json().catch(() => ({}))) as View & { message?: string };
    setBusy(false);
    if (!r?.ok) return showToast(body?.message || "Could not save. Try again.");
    setView(body);
    showToast(done);
  }

  function add(event?: FormEvent, only?: string) {
    event?.preventDefault();
    if (!view) return;
    const raw = only ? [only] : text.split(/[\s,;]+/).filter(Boolean);
    const bad = raw.filter((d) => !clean(d));
    if (bad.length) return showToast(`Not a website address: ${bad[0]}`);
    const fresh = raw.map(clean).filter((d) => !view.domains.includes(d));
    if (!fresh.length) return showToast(raw.length ? "Already blocked." : "Type a website address first.");
    const domains = [...new Set([...fresh, ...view.domains])];
    if (domains.length > view.max) return showToast(`At most ${view.max} sites.`);
    void save({ domains }, fresh.includes("telegram.org") ? "Telegram is blocked: the whole app, messages too." : fresh.length === 1 ? `${fresh[0]} is blocked.` : `${fresh.length} sites blocked.`).then(() => setText(""));
  }

  if (!view) return <div className={card}><p className="text-sm text-muted">Loading…</p></div>;

  const { access, plan } = view;
  const shown = find ? view.domains.filter((d) => d.includes(find.trim().toLowerCase())) : view.domains;
  const status =
    access.mode === "free"
      ? { text: "Free for now", tone: "#059669", bg: "#ecfdf5" }
      : access.mode === "trial"
        ? { text: `Free until ${day(access.untilMs)}`, tone: "#059669", bg: "#ecfdf5" }
        : access.mode === "paid"
          ? { text: `Paid until ${day(access.untilMs)}`, tone: "#059669", bg: "#ecfdf5" }
          : { text: "Not active: subscribe to switch it on", tone: "#dc2626", bg: "#fef2f2" };

  return (
    <div className="space-y-4" data-testid="site-blocking">
      <article className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-soft-2 text-ink">
              <Ban size={20} />
            </div>
            <div>
              <h3 className="flex items-center gap-1.5 text-lg font-bold text-ink">
                Site blocking
                <InfoTip label="How site blocking works">
                  People on your WiFi cannot open the sites listed here, or any page under them (blocking x.com also blocks m.x.com). Your routers pick up changes within about a minute. Phones set to their own DNS are covered too. A VPN app can still get around it. It works on MikroTik routers; other gateways do not take this list.
                </InfoTip>
              </h3>
              <p className="text-sm text-muted">Applies to every router on this account.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="site-block-status" className="rounded-full px-3 py-1 text-xs font-bold" style={{ color: status.tone, background: status.bg }}>
              {status.text}
            </span>
            {plan.charging && plan.payOnline && billing && (
              <button
                type="button"
                data-testid="site-block-pay"
                onClick={() => setPaying(true)}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-600"
              >
                {access.mode === "paid" ? "Add months" : `Subscribe · ${billingMoney(plan.price, plan.currency)}/month`}
              </button>
            )}
          </div>
        </div>
        {!access.active && (
          <p className="mt-4 text-sm text-muted">
            Your list is kept, but your routers are not blocking anything until you subscribe.
            {plan.payOnline ? "" : " Contact HotspotPro support to pay."}
          </p>
        )}
      </article>

      <article className={card}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck size={20} className="shrink-0 text-ink" />
            <div>
              <p className="flex items-center gap-1.5 font-bold text-ink">
                Block torrents, pirated downloads and adult sites
                <InfoTip label="What this switch blocks">
                  Known torrent and free-film sites and their copies, torrent apps, adult and harmful sites, and the private DNS that phones use to get around it. A phone that runs a torrent app loses the ports torrents need for ten minutes; browsing and WhatsApp carry on. A phone with its own Private DNS address has to set that back to Automatic. New sites appear every day and a VPN can still get past, so add any you find below.
                </InfoTip>
              </p>
              <p className="text-sm text-muted">One switch to help keep your internet line, such as Starlink, within its rules.</p>
            </div>
          </div>
          <Toggle label="Block torrents, pirated downloads and adult sites" checked={view.protect} onChange={() => !busy && void save({ protect: !view.protect }, view.protect ? "Torrents and pirated downloads are allowed again." : "Torrents, pirated downloads and adult sites are blocked.")} />
        </div>
        {!view.protect && (
        <div className="mt-4 flex items-center justify-between gap-4 border-t border-line-soft pt-4">
          <div className="flex items-center gap-3">
            <ShieldAlert size={20} className="shrink-0 text-ink" />
            <div>
              <p className="flex items-center gap-1.5 font-bold text-ink">
                Block adult sites only
                <InfoTip label="About the adult filter">
                  Uses Cloudflare&apos;s family filter, which keeps an up-to-date list of adult and harmful sites. You do not need to type them in.
                </InfoTip>
              </p>
              <p className="text-sm text-muted">Pornography and other adult content, plus known harmful sites.</p>
            </div>
          </div>
          <Toggle label="Adult filter" checked={view.adult} onChange={() => !busy && void save({ adult: !view.adult }, view.adult ? "Adult filter is off." : "Adult sites are blocked.")} />
        </div>
        )}
      </article>

      <article className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 font-bold text-ink">
            <Globe size={18} />
            Blocked sites
            <span className="text-sm font-semibold text-muted">
              {view.domains.length} of {view.max}
            </span>
          </p>
          {view.domains.length > 8 && (
            <label className="flex h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm">
              <Search size={14} className="text-faint" />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a site" className="w-40 bg-transparent outline-none" />
            </label>
          )}
        </div>

        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input
            data-testid="site-block-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. tiktok.com (add several with commas)"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-emerald-500"
          />
          <button type="submit" data-testid="site-block-add" disabled={busy} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-bold text-surface disabled:opacity-60">
            <Plus size={16} />
            Block
          </button>
        </form>

        {QUICK.some((d) => !view.domains.includes(d)) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-faint">Quick add:</span>
            {QUICK.filter((d) => !view.domains.includes(d)).map((d) => (
              <button key={d} type="button" disabled={busy} onClick={() => add(undefined, d)} className="rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-2 hover:bg-soft-2">
                + {d === "telegram.org" ? "Telegram" : d}
              </button>
            ))}
          </div>
        )}

        {view.domains.length === 0 ? (
          <p className="mt-5 text-sm text-muted">No sites blocked yet.</p>
        ) : (
          <ul className="mt-5 flex flex-wrap gap-2" data-testid="site-block-list">
            {shown.map((d) => (
              <li key={d} className="inline-flex items-center gap-1.5 rounded-full bg-soft-2 py-1 pl-3 pr-1.5 text-sm font-semibold text-ink">
                {d}
                <button
                  type="button"
                  aria-label={`Unblock ${d}`}
                  disabled={busy}
                  onClick={() => void save({ domains: view.domains.filter((x) => x !== d) }, `${d} is unblocked.`)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-muted hover:bg-line hover:text-ink"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="text-sm text-muted">No blocked site matches “{find}”.</li>}
          </ul>
        )}
      </article>

      {paying && billing && (
        <PaystackRenew
          billing={billing}
          onClose={() => setPaying(false)}
          addon={{
            product: "siteblock",
            title: "Site blocking",
            monthlyFee: plan.price,
            intro:
              access.mode === "paid" || access.mode === "trial"
                ? `Active until ${day(access.untilMs)}. The months you pay for are added after that.`
                : "Paying switches site blocking back on from today.",
            onPaid: load,
          }}
        />
      )}
    </div>
  );
}
