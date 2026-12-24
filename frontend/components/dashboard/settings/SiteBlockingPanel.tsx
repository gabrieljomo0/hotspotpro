"use client";

// Site blocking, set for each router on its own.
//   SiteBlockingPanel   a router's Site blocking tab: one switch against torrents, pirated downloads and adult sites
//                       (for a line such as Starlink), and below it the websites its customers may not open.
//                       The router picks changes up at its next check-in (about a minute).
//   SiteBlockingRouters the routers of a site with what each one blocks (the site's own page).
//   SiteBlockingOverview Settings → Site blocking: paying for it, and every router.
// While HotspotPro does not charge for it, it is free; once it does, it runs during the free days and
// then while paid (Paystack, like the subscription).

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Ban, ChevronRight, Globe, Plus, Search, ShieldAlert, ShieldCheck, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { sendInOrder } from "@/components/dashboard/shared/backgroundSave";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { billingMoney, useBilling } from "@/components/dashboard/shared/useBilling";
import { PaystackRenew } from "@/components/dashboard/settings/PaystackRenew";
import { Toggle } from "@/components/dashboard/settings/SettingsFormControls";

type RouterRow = { ip: string; name: string; siteId: string | null; protect: boolean; adult: boolean; count: number };
type Overview = {
  routers: RouterRow[];
  max: number;
  access: { active: boolean; mode: "free" | "trial" | "paid" | "expired"; untilMs: number | null };
  plan: { charging: boolean; price: number; freeDays: number; currency: string; payOnline: boolean };
};
type View = Overview & { protect: boolean; adult: boolean; domains: string[] };

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-6";
// Sites owners most often ask to block (they use a lot of data). Only offered, never added by themselves.
const QUICK = ["telegram.org", "tiktok.com", "youtube.com", "netflix.com", "facebook.com", "instagram.com", "bet9ja.com", "sportybet.com"];

const day = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** "https://www.x.com/page" -> "x.com" (the server checks again). */
function clean(raw: string) {
  const d = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^\*\./, "").replace(/^www\./, "").replace(/\.$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : "";
}

export function SiteBlockingPanel({ routerIp }: { routerIp: string }) {
  const { showToast } = useDashboard();
  const [view, setView] = useState<View | null>(null);
  const [text, setText] = useState("");
  const [find, setFind] = useState("");
  const latest = useRef(0);
  const [problem, setProblem] = useState("");

  const url = `/api/site-blocking?router=${encodeURIComponent(routerIp)}`;
  useEffect(() => {
    fetch(url, { cache: "no-store" })
      .then(async (r) => (r.ok ? setView((await r.json()) as View) : setProblem(r.status === 401 ? "Only the business owner can change this." : "Could not load this. Refresh the page.")))
      .catch(() => setProblem("Could not load this. Refresh the page."));
  }, [url]);

  async function save(patch: { protect?: boolean; adult?: boolean; domains?: string[] }, done: string) {
    // Shown at once; put back if the server did not take it. Only the newest answer is drawn.
    const before = view;
    const turn = (latest.current += 1);
    setView((v) => (v ? { ...v, ...patch } : v));
    const r = await sendInOrder("site-blocking", "/api/site-blocking", "POST", { ...patch, router: routerIp });
    if (turn === latest.current) setView(r.ok ? (r.data as unknown as View) : before);
    showToast(r.ok ? done : `NOT saved. ${r.data.message || "Try again."}`);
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
    void save({ domains }, fresh.includes("telegram.org") ? "Telegram is blocked: the whole app, messages too." : fresh.length === 1 ? `${fresh[0]} is blocked.` : `${fresh.length} sites blocked.`);
    if (!only) setText("");
  }

  if (!view) return <div className={card}><p className="text-sm text-muted">{problem || "Loading…"}</p></div>;

  const shown = find ? view.domains.filter((d) => d.includes(find.trim().toLowerCase())) : view.domains;
  return (
    <div className="space-y-4" data-testid="site-blocking">
      {!view.access.active && (
        <p className="rounded-xl border border-line bg-soft px-4 py-3 text-sm text-ink-2">
          This list is kept, but nothing is blocked until you subscribe.{" "}
          <Link href="/dashboards/settings/site-blocking" className="font-bold text-ink underline">Open Site blocking in Settings</Link>
        </p>
      )}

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
          <Toggle label="Block torrents, pirated downloads and adult sites" checked={view.protect} onChange={() => void save({ protect: !view.protect }, view.protect ? "Torrents and pirated downloads are allowed again." : "Torrents, pirated downloads and adult sites are blocked.")} />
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
          <Toggle label="Adult filter" checked={view.adult} onChange={() => void save({ adult: !view.adult }, view.adult ? "Adult filter is off." : "Adult sites are blocked.")} />
        </div>
        )}
      </article>

      <article className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 font-bold text-ink">
            <Globe size={18} />
            Blocked sites
            <InfoTip label="How site blocking works">
              People on this router cannot open the sites listed here, or any page under them (blocking x.com also blocks m.x.com). Your other routers are not affected. The router picks up changes within about a minute. Phones set to their own DNS are covered too. A VPN app can still get around it.
            </InfoTip>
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
          <button type="submit" data-testid="site-block-add" className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-bold text-surface disabled:opacity-60">
            <Plus size={16} />
            Block
          </button>
        </form>

        {QUICK.some((d) => !view.domains.includes(d)) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-faint">Quick add:</span>
            {QUICK.filter((d) => !view.domains.includes(d)).map((d) => (
              <button key={d} type="button" onClick={() => add(undefined, d)} className="rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-2 hover:bg-soft-2">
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
    </div>
  );
}

const href = (ip: string) => `/dashboards/configuration/routers/${encodeURIComponent(ip)}?tab=site-blocking`;
const summary = (r: RouterRow) =>
  [r.protect ? "Torrents, piracy and adult sites" : r.adult ? "Adult sites" : "", r.count ? `${r.count} site${r.count === 1 ? "" : "s"} of yours` : ""].filter(Boolean).join(" + ") || "Nothing blocked";

function useOverview() {
  const [view, setView] = useState<Overview | null>(null);
  const load = useCallback(() => {
    fetch("/api/site-blocking", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: Overview | null) => v && setView(v))
      .catch(() => undefined);
  }, []);
  useEffect(load, [load]);
  return { view, load };
}

function RouterRows({ rows }: { rows: RouterRow[] }) {
  return (
    <ul className="divide-y divide-line-soft">
      {rows.map((r) => (
        <li key={r.ip}>
          <Link href={href(r.ip)} data-testid="site-block-router" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-soft">
            <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
              <span className="block truncate font-semibold text-ink sm:w-1/3">{r.name.split(" (")[0]}</span>
              <span className="block text-xs text-ink-2">{summary(r)}</span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One site's routers and what each blocks. Nothing shows for people who may not change it, or with no MikroTik router. */
export function SiteBlockingRouters({ siteId }: { siteId: string }) {
  const { view } = useOverview();
  const rows = view?.routers.filter((r) => r.siteId === siteId) ?? [];
  if (!rows.length) return null;
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="site-block-routers">
      <header className="flex items-center gap-2 border-b border-line px-5 py-3">
        <Ban size={16} className="text-ink-2" />
        <h2 className="text-sm font-bold text-ink">Site blocking</h2>
        <InfoTip label="About site blocking">Websites and downloads customers cannot open here. Each router has its own switches and list.</InfoTip>
      </header>
      <RouterRows rows={rows} />
    </article>
  );
}

export function SiteBlockingOverview() {
  const { showToast } = useDashboard();
  const billing = useBilling();
  const { view, load } = useOverview();
  const [paying, setPaying] = useState(false);
  const checked = useRef(false);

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

  if (!view) return <div className={card}><p className="text-sm text-muted">Loading…</p></div>;

  const { access, plan } = view;
  const status =
    access.mode === "free"
      ? { text: "Free for now", tone: "#059669", bg: "#ecfdf5" }
      : access.mode === "trial"
        ? { text: `Free until ${day(access.untilMs)}`, tone: "#059669", bg: "#ecfdf5" }
        : access.mode === "paid"
          ? { text: `Paid until ${day(access.untilMs)}`, tone: "#059669", bg: "#ecfdf5" }
          : { text: "Not active: subscribe to switch it on", tone: "#dc2626", bg: "#fef2f2" };

  return (
    <div className="space-y-4" data-testid="site-blocking-overview">
      <article className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-soft-2 text-ink">
              <Ban size={20} />
            </div>
            <div>
              <h3 className="flex items-center gap-1.5 text-lg font-bold text-ink">
                Site blocking
                <InfoTip label="About site blocking">
                  Each router has its own switches and its own list, so you can block a site at one place and leave it open at another. Open a router below to choose. It works on MikroTik routers.
                </InfoTip>
              </h3>
              <p className="text-sm text-muted">Set for each router on its own.</p>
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
            Your lists are kept, but your routers are not blocking anything until you subscribe.
            {plan.payOnline ? "" : " Contact HotspotPro support to pay."}
          </p>
        )}
      </article>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface">
        {view.routers.length ? <RouterRows rows={view.routers} /> : <p className="px-5 py-8 text-center text-sm text-muted">No MikroTik router yet. Add one to block sites on it.</p>}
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
