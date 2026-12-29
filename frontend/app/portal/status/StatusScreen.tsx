"use client";

// "You're connected": the page a customer lands on after a successful login on the WiFi. It shows what
// their voucher gives (days, data or both), what is left, and when and how the WiFi will end.
// The router's success page sends them here as /portal/status?rt=<router token>#u=<voucher code>.
// The code is read from after the # so it never reaches a server log.

import { dataText as size } from "@/lib/dataSize";
import { Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { PortalLoading } from "@/components/portal/PortalLoading";
import { CalendarClock, CheckCircle2, Database, Gauge, Info, Loader2, Smartphone, Timer, Wifi } from "lucide-react";

import { PortalAnnouncement, PortalBrandingContext, PortalFooter, PortalHeader } from "@/components/portal/PortalHeader";
import { RunningOut } from "@/components/portal/RunningOut";
import { setPayCountry } from "@/components/portal/payCountry";
import { PORTAL_THEME_CSS, themeVars, themeWithOverrides } from "@/lib/portalThemes";
import type { PortalBranding } from "@/lib/portalBranding";
import { applyBusinessCurrency } from "@/components/dashboard/shared/currency";
import { portalText, type PortalTextKey } from "@/lib/portalText";

type Status = {
  ok: true;
  code: string;
  packageName: string;
  speedDownMbps: number | null;
  speedUpMbps: number | null;
  devices: number;
  limitBy: "days" | "data" | "both";
  countFrom: "signin" | "usage";
  durationSeconds: number | null;
  dataCapBytes: number | null;
  bytesUsed: number;
  bytesLeft: number | null;
  secondsLeft: number | null;
  endsAtMs: number | null;
  activatedAtMs: number | null;
  finished: boolean;
  /** More than one package on this voucher: what each gave. */
  parts?: { name: string | null; seconds: number | null; bytes: number | null; at: number | null }[] | null;
  /** Speed after the data is used up; null: the internet stops then. */
  slowMbps?: number | null;
  /** Shown only on the phone that has the voucher: lets the customer take it to a new phone. */
  moveCode?: string | null;
};


function span(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts = [d && `${d} day${d === 1 ? "" : "s"}`, h && `${h} hr${h === 1 ? "" : "s"}`, (m || (!d && !h)) && `${m} min`].filter(Boolean);
  return parts.slice(0, 2).join(" ");
}

type Part = { seconds: number | null; bytes: number | null };
/** "2 days · 5 GB": what a package gives, or all of them together. */
const gives = (p: Part) => [p.seconds ? span(p.seconds) : "", p.bytes ? size(p.bytes) : ""].filter(Boolean).join(" · ");
const total = (parts: Part[]): Part => parts.reduce((sum: Part, p) => ({ seconds: (sum.seconds ?? 0) + (p.seconds ?? 0), bytes: (sum.bytes ?? 0) + (p.bytes ?? 0) }), { seconds: 0, bytes: 0 });

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${d ? `${d}d ` : ""}${hh}:${mm}:${ss}`;
}

function when(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** In plain words: how this WiFi will end. */
function endingNote(st: Status): string {
  const cap = st.dataCapBytes !== null ? size(st.dataCapBytes) : null;
  const total = st.durationSeconds !== null ? span(st.durationSeconds) : null;
  const ends = st.endsAtMs ? when(st.endsAtMs) : null;
  const byTime =
    st.limitBy === "data"
      ? null
      : st.countFrom === "usage"
        ? `when you have been online for ${total} in total (time only counts while you are connected)`
        : `on ${ends} (the clock keeps running even when you are not connected)`;
  const slow = cap && st.slowMbps ? st.slowMbps : null;
  if (byTime && slow) return `Your WiFi ends ${byTime}. After ${cap} of data it goes on, at up to ${slow} Mbps.`;
  const byData = cap ? `when your ${cap} of data is used up` : null;
  if (byTime && byData) return `Your WiFi ends ${byTime}, or ${byData}, whichever comes first.`;
  if (byTime) return `Your WiFi ends ${byTime}. There is no data limit.`;
  if (byData) return `Your WiFi ends ${byData}. There is no time limit.`;
  return "Your WiFi has no time or data limit.";
}

function Row({ icon: Icon, label, value, sub }: { icon: typeof Timer; label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: "var(--pt-accent-soft, #eff6ff)", color: "var(--pt-accent)" }}>
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-muted">{label}</p>
        <p className="text-base font-black text-ink">{value}</p>
        {sub && <p className="text-xs text-muted">{sub}</p>}
      </div>
    </div>
  );
}

type LoadedConfig = { design?: Partial<PortalBranding> & { template: string }; currency?: unknown; customersGroupLink?: string | null; runningOut?: boolean; payCountry?: unknown };

function StatusInner({ initial }: { initial: LoadedConfig | null }) {
  const searchParams = useSearchParams();
  const token = searchParams.get("rt") ?? "";
  const added = searchParams.get("added") === "1";
  const [code, setCode] = useState<string | null>(null);
  const [mac, setMac] = useState("");
  const [design, setDesign] = useState<(Partial<PortalBranding> & { template: string }) | null>(typeof initial?.design?.template === "string" ? initial.design : null);
  const [loaded, setLoaded] = useState(!!initial || !token);
  const [st, setSt] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [groupLink, setGroupLink] = useState<string | null>(initial?.customersGroupLink ?? null);

  const [runningOut, setRunningOut] = useState(false);
  const [topUps, setTopUps] = useState(0);

  // The voucher code from after the #, then drop it from the address bar.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const u = (hash.get("u") ?? "").trim();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hash only exists in the browser
    setCode(u);
    const m = (hash.get("m") ?? "").trim();
    const phone = /^[0-9A-Fa-f:.-]{12,17}$/.test(m) ? m : "";
    if (u) setMac(phone);
    if (u) {
      try {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
        window.sessionStorage.setItem("hp-status-code", u);
        window.sessionStorage.setItem("hp-status-mac", phone);
      } catch {
        /* ignore */
      }
    } else {
      try {
        setCode(window.sessionStorage.getItem("hp-status-code") ?? "");
        setMac(window.sessionStorage.getItem("hp-status-mac") ?? "");
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    const waited = initial ? 0 : window.setTimeout(() => setLoaded(true), 8000);
    (initial ? Promise.resolve(initial) : fetch(`/api/portal/config?rt=${encodeURIComponent(token)}`).then((r) => (r.ok ? r.json() : null)))
      .then((config) => {
        if (config?.design && typeof config.design.template === "string") setDesign(config.design);
        applyBusinessCurrency(config?.currency);
        setPayCountry(config?.payCountry);
        setRunningOut(config?.runningOut === true);
        if (typeof config?.customersGroupLink === "string") setGroupLink(config.customersGroupLink);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
    return () => window.clearTimeout(waited);
  }, [token, initial]);

  useEffect(() => {
    if (code === null) return;
    if (!code || !token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing to look up
      setError("You are connected. Your voucher details could not be shown on this page.");
      return;
    }
    let stop = false;
    const load = async () => {
      try {
        const response = await fetch("/api/portal/voucher-status", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-hsp-rt": token },
          body: JSON.stringify({ username: code, mac: mac || undefined }),
        });
        const data = (await response.json().catch(() => ({}))) as Status | { ok: false; message?: string };
        if (stop) return;
        if (response.ok && data.ok) {
          setSt(data);
          setError("");
          setLoadedAt(Date.now());
        } else setError(("message" in data && data.message) || "Your voucher details could not be loaded.");
      } catch {
        if (!stop) setError("Your voucher details could not be loaded. Check again in a moment.");
      }
    };
    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [code, token, mac, topUps]);

  // A live countdown between the minute-by-minute refreshes (calendar vouchers only).
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const secondsLeft = useMemo(() => {
    if (!st || st.secondsLeft === null) return null;
    if (st.countFrom === "signin" && st.endsAtMs) return Math.max(0, Math.floor((st.endsAtMs - (now || loadedAt)) / 1000));
    return st.secondsLeft;
  }, [st, now, loadedAt]);

  if (!loaded) return <PortalLoading />;

  const theme = { ...themeWithOverrides(design?.template, design?.accent, { page: design?.page, header: design?.header, ink: design?.ink, corner: design?.corner }) };
  if (design?.backgroundImage) theme.pageBg = `url("${design.backgroundImage}") center / cover no-repeat fixed, ${theme.pageBg}`;
  const buyUrl = token ? `/portal?rt=${encodeURIComponent(token)}${mac ? `&mac=${encodeURIComponent(mac)}` : ""}` : "/portal";
  const t = (key: PortalTextKey) => portalText(design?.language, key);
  // More than one voucher added up: the total has its own box.
  const summed = (st?.parts?.length ?? 0) > 1;
  const usedPct = st?.dataCapBytes ? Math.min(100, Math.round((st.bytesUsed / st.dataCapBytes) * 100)) : 0;

  return (
    <main
      data-testid="portal-status"
      className="min-h-screen bg-tint px-3 py-4 text-[#1e3a8a] sm:py-8"
      data-pt={theme.key}
      data-pt-style={theme.cardStyle}
      {...(theme.dark ? { "data-pt-dark": "" } : {})}
      {...(design?.header ? { "data-pt-own-header": "" } : {})}
      style={{
        ...(themeVars(theme) as CSSProperties),
        ...(design?.font && design.font !== "Work Sans" ? { ["--pt-font" as string]: `"${design.font}", ${theme.font}` } : {}),
      }}
    >
      <style>{PORTAL_THEME_CSS}</style>
      <PortalBrandingContext.Provider value={design ?? {}}>
        <PortalAnnouncement />
        <div className="pt-card mx-auto w-full max-w-md overflow-hidden rounded-[28px] border border-line bg-surface shadow-[0_20px_60px_rgba(26,26,26,0.12)]">
          <PortalHeader businessName={design?.businessName} />
          <div className="space-y-4 p-5 sm:p-6">
            <div className={`flex items-center gap-3 rounded-2xl border p-4 ${st?.finished ? "border-[#fecdca] bg-[#fef3f2]" : "border-[#abefc6] bg-[#ecfdf3]"}`}>
              <CheckCircle2 size={28} className={st?.finished ? "text-[#b42318]" : "text-[#067647]"} />
              <div>
                <p className={`text-base font-black ${st?.finished ? "text-[#b42318]" : "text-[#067647]"}`}>{st?.finished ? t("statusFinished") : added ? t("joined") : t("statusConnected")}</p>
                <p className="text-xs text-ink-2">{st?.finished ? t("statusFinishedHelp") : added ? t("joinedHelp") : t("statusIntro")}</p>
              </div>
            </div>

            {!st && !error && (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
                <Loader2 size={18} className="animate-spin" /> {t("loadingVoucher")}
              </div>
            )}
            {error && !st && <p className="rounded-xl bg-soft-2 p-4 text-sm text-ink-2">{error}</p>}

            {st && (
              <>
                <div className="rounded-2xl border border-line p-4">
                  <p className="text-xs font-semibold text-muted">{t("yourPackage")}</p>
                  <p data-testid="status-package" className="text-xl font-black text-ink">{st.packageName}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!summed && st.durationSeconds !== null && (
                      <span className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink">
                        {span(st.durationSeconds)} {st.countFrom === "usage" ? "of online time" : ""}
                      </span>
                    )}
                    {!summed && st.dataCapBytes !== null && <span className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink">{size(st.dataCapBytes)} data</span>}
                    {st.dataCapBytes === null && <span className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink">{t("unlimitedData")}</span>}
                    {st.durationSeconds === null && <span className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink">{t("noTimeLimit")}</span>}
                    {st.speedDownMbps && <span className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink">Up to {st.speedDownMbps} Mbps</span>}
                  </div>
                  <p className="mt-2 text-xs text-muted">Voucher {st.code}</p>
                </div>

                {summed && st.parts && (
                  <div data-testid="status-total" className="rounded-2xl border border-line p-4 text-sm">
                    <p className="text-xs font-semibold text-muted">{t("yourTotal")}</p>
                    <p data-testid="status-total-value" className="text-2xl font-black text-ink">{gives(total(st.parts))}</p>
                    <ul className="mt-2 divide-y divide-line-soft">
                      {st.parts.map((p, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                          <span className="min-w-0"><b className="block truncate text-ink">{p.name ?? t("extra")}</b>{p.at && <span className="block text-xs text-muted">{when(p.at)}</span>}</span>
                          <b className="shrink-0 text-ink">{i ? "+ " : ""}{gives(p)}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="divide-y divide-line-soft rounded-2xl border border-line px-4">
                  {secondsLeft !== null && (
                    <Row
                      icon={Timer}
                      label={st.countFrom === "usage" ? t("onlineTimeLeft") : t("timeLeft")}
                      value={st.countFrom === "usage" ? span(secondsLeft) : clock(secondsLeft)}
                      sub={st.countFrom === "usage" ? t("onlyWhileConnected") : undefined}
                    />
                  )}
                  {st.bytesLeft !== null && st.dataCapBytes !== null && (
                    <div className="py-3">
                      <Row icon={Database} label={t("dataLeft")} value={size(st.bytesLeft)} sub={`${size(st.bytesUsed)} used of your ${size(st.dataCapBytes)} data cap`} />
                      <div className="ml-12 h-2 overflow-hidden rounded-full bg-soft">
                        <div className="h-full rounded-full" style={{ width: `${100 - usedPct}%`, background: "var(--pt-accent)" }} />
                      </div>
                    </div>
                  )}
                  {st.dataCapBytes === null && st.bytesUsed > 0 && <Row icon={Gauge} label="Data used so far" value={size(st.bytesUsed)} sub="No data limit on this package." />}
                  {st.endsAtMs && st.limitBy !== "data" && st.countFrom === "signin" && <Row icon={CalendarClock} label={t("endsOn")} value={when(st.endsAtMs)} />}
                </div>

                {st.moveCode && (
                  <div data-testid="status-move-code" className="rounded-2xl border border-line p-4">
                    <p className="flex items-center justify-between gap-3 text-sm font-semibold text-ink"><span className="flex items-center gap-2"><Smartphone size={16} /> {t("moveCodeTitle")}</span><b className="text-lg tabular-nums tracking-widest">{st.moveCode}</b></p>
                    <p className="mt-1 text-xs text-muted">{t("moveCodeHelp")}</p>
                  </div>
                )}

                <div data-testid="status-note" className="flex items-start gap-2 rounded-2xl border border-tint-line bg-tint p-4 text-sm text-[#1e3a8a]">
                  <Info size={16} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold">{t("howItEnds")}</p>
                    <p className="mt-1">{endingNote(st)}</p>
                    <p className="mt-1 text-xs text-[#3b82f6]">{t("endsNote")}</p>
                  </div>
                </div>
              </>
            )}

            {st && code && runningOut && <RunningOut token={token} code={code} inline onBuyMore={() => window.location.assign(buyUrl)} onAdded={() => setTopUps((n) => n + 1)} />}

            <a href={design?.browseUrl || "https://www.google.com/"} data-testid="status-browse" className="pt-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold" style={{ background: "var(--pt-accent)", color: "var(--pt-on-accent)" }}>
              <Wifi size={16} /> {design?.browseText || t("startBrowsing")}
            </a>
            {groupLink && (
              <a href={groupLink} target="_blank" rel="noopener noreferrer" data-testid="status-whatsapp" className="block w-full rounded-xl bg-[#16a34a] px-4 py-3 text-center text-sm font-bold text-white">
                Join our WhatsApp group for offers
              </a>
            )}
            <a href={buyUrl} className="block w-full rounded-xl border border-line-strong px-4 py-3 text-center text-sm font-bold text-ink">
              {t("buyMore")}
            </a>
          </div>
        </div>
        <PortalFooter />
      </PortalBrandingContext.Provider>
    </main>
  );
}

export default function StatusScreen({ initial }: { initial: Record<string, unknown> | null }) {
  return (
    <Suspense
      fallback={
        <PortalLoading />
      }
    >
      <StatusInner initial={initial as LoadedConfig | null} />
    </Suspense>
  );
}
