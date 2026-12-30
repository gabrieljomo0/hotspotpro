"use client";

import { askConfirm, confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Toggle } from "../../Toggle";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { ArrowLeft, CalendarPlus, ExternalLink, KeyRound, LifeBuoy, Megaphone, PauseCircle, PlayCircle, Trash2 } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { platformMoney } from "@/lib/platformMoney";
import { dayText } from "@/lib/dates";
import { PoweredByCard } from "./PoweredByCard";
import { AccountHelpCard } from "./AccountHelpCard";
import { SitesView, type SiteView } from "./SitesView";
import { PeriodPicker, newPeriod, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { firstDay, parseWhen, sumDays, within, type SalesDays } from "../../period";
import { ClientBusinesses, type ClientList } from "../../installers/ClientBusinesses";
import { openDashboard } from "../../openDashboard";
import {
  Badge, Card, ContactLinks, Loading, Stat, SubscriptionBadge, Table, Td, ago, api, bytes, dangerButton, day, inputClass, money, primaryButton, quietButton, useApi, when,
  type HelpReason, type Owner, type Subscription,
} from "../../ui";

const DAY_MS = 86400000;
/** A date as the business's own pages saved it, in the one date style. */
const nice = (v: string) => { const ms = parseWhen(v); return ms ? when(new Date(ms).toISOString()) : v || "—"; };

type Detail = {
  tenant: {
    id: string; tag: string; name: string; status: "active" | "suspended"; plan?: "Standard" | "Pro"; poweredByOverride?: { show: boolean; name: string } | null; createdAt: string; suspendedAt?: string; suspendedReason?: string; notes?: string;
    owner: Owner;
    subscription: Subscription;
    freeAccess?: { at: string; by: string } | null;
    testing?: { at: string; by: string } | null;
    pay: { plan: "percent" | "flat"; due: number; extras: { key: string; label: string; owned: boolean }[] };
    billing: { autoRenew: boolean; method: string | null; lastAttemptAt: string | null; lastResult: string | null; lastRenewalFailed: boolean; paidCount: number; lastPaidAt: string | null };
    referredBy: { id: string; name: string } | null;
    help: HelpReason[];
    voucherSales?: Record<string, { n: number; on: number; m: Record<string, number> }>;
    stats: {
      routers: number; routersOnline: number; vouchers: number; vouchersUsed: number; agents: number; installers: number; packages: number;
      activeUsers: number; sessionsLive: number; paymentsPaid: number; paymentsPending: number; dataBytes: number; lastActivityAt: string | null;
      revenue: Record<string, number>; revenueToday: Record<string, number>; revenue30d: Record<string, number>;
    };
  };
  accounts: { id: string; email: string; name: string; role: string; createdAt: string; lastLoginAt: string | null }[];
  routers: { name: string; ip: string; status: string; disconnected: boolean; location: string; hasToken: boolean }[];
  agents?: { id: string; code: string; name: string; email: string; phone: string; role: string; status: string; isDefault: boolean; wallet: number; lastLogin: string; routers: string[] }[];
  payments: { id: string; status: string; amount: number; currency: string; phone: string; packageName: string; gateway: string; createdAt: string }[];
  sms: { id: string; to: string; text: string; status: string; createdAt: string }[];
  activity: { id: string; at: string; type: string; text: string }[];
  data: { key: string; updatedAt: string; updatedBy: string; rev: number; items: number | null }[];
  routersLive?: {
    name: string; ip: string; vendor: string; model: string; site: string; live: "online" | "offline" | "disabled"; group: "active" | "pending" | "archived";
    provisioningStatus: string; loginMode: string; clients: number; cpu: number; memory: number; lastCheckInAt: string | null; lastUsedAt: string | null;
    lastError: string | null; activity: { at: string; text: string }[];
  }[];
  setups?: { token: string; vendor: string; name: string; stage: "details" | "command"; site: string; updatedAtMs: number }[];
  sites?: { id: string; name: string; createdAt: string; enabled: boolean; routers: number; online: number }[];
  packages?: { name: string; price: string; validity: string; speed: string; status: string }[];
  voucherCounts?: Record<string, number>;
  vouchers?: { code: string; packageName: string; status: string; saleType: string; generatedAt: string; redeemerPhone: string }[];
  activeUsers?: { voucher: string; phone: string; package: string; router: string; timeLeft: string; dataUsed: string; status: string; device: string; ip: string }[];
  systemUsers?: { name: string; email: string; phone: string; role: string; isOwner: boolean; allSites: boolean; createdAt: string }[];
  dashboardActivity?: { at: string; category: string; text: string }[];
  ownPoweredBy?: { where: string; show: boolean; name: string; businessName: string }[];
  siteView?: SiteView[];
  salesDays?: SalesDays;
};

type TabId = "overview" | "sites" | "routers" | "users" | "vouchers" | "agents" | "money" | "team" | "activity" | "data";
const TABS: [TabId, string][] = [
  ["overview", "Overview"],
  ["sites", "Sites and people"],
  ["routers", "Routers and sites"],
  ["users", "Users online"],
  ["vouchers", "Vouchers"],
  ["agents", "Agents"],
  ["money", "Payments and SMS"],
  ["team", "Team"],
  ["activity", "Activity"],
  ["data", "Saved data"],
];

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const asked = useSearchParams().get("tab");
  const { data, error, reload } = useApi<Detail>(`/api/super/tenants/${id}`);
  const [notes, setNotes] = useState("");
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [reason, setReason] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [showDanger, setShowDanger] = useState(false);
  const [temporary, setTemporary] = useState<string | null>(null);
  const [untilDate, setUntilDate] = useState("");
  const [tab, setTab] = useState<TabId>(() => TABS.find(([key]) => key === asked)?.[0] ?? "overview");
  const built = useApi<ClientList>("/api/super/installer-clients", 30000);
  const [openRouter, setOpenRouter] = useState<string | null>(null);
  // Money and Activity tabs: which period they show (this month / this week to start).
  const [moneyPeriod, setMoneyPeriod] = useState<PeriodSel>(() => newPeriod("month"));
  const [activityPeriod, setActivityPeriod] = useState<PeriodSel>(() => newPeriod("week"));
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    if (data && !notesLoaded) {
      setNotes(data.tenant.notes ?? "");
      setNotesLoaded(true);
    }
  }, [data, notesLoaded]);

  if (!data) return <Loading error={error} />;
  const t = data.tenant;

  async function run(label: string, action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (done) setMessage({ tone: "ok", text: done });
      await reload();
    } catch (e) {
      setMessage({ tone: "bad", text: `${label}: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  // Give or change subscription time (e.g. a free month while they sort out payment).
  function setUntil(untilMs: number, done: string) {
    return run("Could not change the subscription", () => api(`/api/super/tenants/${id}/access`, { method: "POST", body: JSON.stringify({ untilMs }) }), done);
  }
  const sub = t.subscription;
  // Voucher sales, counted like the business's own dashboard and the Businesses list (cash and online).
  const startOfToday = new Date(nowMs).setHours(0, 0, 0, 0);
  const soldFrom = (start: number) => sumDays(t.voucherSales, start, nowMs + DAY_MS);
  const sold30 = soldFrom(startOfToday - 29 * DAY_MS);
  const soldToday = soldFrom(startOfToday);
  const soldAll = soldFrom(0);
  // What this business sells in.
  const currency = Object.keys(soldAll.m)[0] ?? Object.keys(t.stats.revenue)[0] ?? "GHS";
  const addDays = (days: number) => run("Could not change the subscription", () => api(`/api/super/tenants/${id}/access`, { method: "POST", body: JSON.stringify({ days }) }), `Added ${days === 30 ? "1 month" : `${days} days`}.`);

  async function openAsBusiness(path = "/dashboards") {
    await run("Could not open the dashboard", () => openDashboard(t.id, path));
  }
  // An agent's portal: open this business as super admin, then go to that agent's portal page.
  const openAgentPortal = (agentId: string) => openAsBusiness(`/agent-portal/${encodeURIComponent(agentId)}`);

  return (
    <>
      <Link href="/super-admin/businesses" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-ink"><ArrowLeft size={15} /> All businesses</Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
            {t.name} <Badge tone={t.status === "active" ? "green" : "red"}>{t.status === "active" ? "Active" : "Suspended"}</Badge>{t.testing && <Badge tone="amber">Testing account</Badge>}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {t.owner ? `${t.owner.name || "Owner"} · ${t.owner.email} · last signed in ${ago(t.owner.lastLoginAt)}` : "No owner account"} · joined {when(t.createdAt)}
          </p>
          {t.status === "suspended" && (
            <p className="mt-2 text-sm text-ink">Suspended {when(t.suspendedAt)}{t.suspendedReason ? `: ${t.suspendedReason}` : ""}. Its owner, agents and customers are locked out.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/super-admin/announcements?business=${encodeURIComponent(t.id)}`} className={quietButton} data-testid="send-notice">
            <span className="inline-flex items-center gap-2"><Megaphone size={15} /> Send a notice</span>
          </Link>
          <button type="button" disabled={busy} onClick={() => openAsBusiness()} className={primaryButton}>
            <span className="inline-flex items-center gap-2"><ExternalLink size={15} /> Open its dashboard</span>
          </button>
        </div>
      </div>

      {message && (
        <p className={`mb-4 rounded-lg p-3 text-sm ${message.tone === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-tint text-ink"}`}>{message.text}</p>
      )}
      {temporary && (
        <p className="mb-4 rounded-lg border border-line-strong bg-surface p-3 text-sm text-ink">
          New temporary password for {t.owner?.email}: <code className="rounded bg-soft px-2 py-1 font-bold">{temporary}</code>. Send it to them now; it is not shown again.
        </p>
      )}

      {t.help.length > 0 && (
        <div data-testid="help-reasons" className={`mb-6 rounded-2xl border px-5 py-4 ${t.help.some((h) => h.urgent) ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          <p className="mb-1 flex items-center gap-2 text-sm font-bold text-ink"><LifeBuoy size={16} /> This business may need help</p>
          <ul className="ml-6 list-disc text-sm text-ink-2">
            {t.help.map((h) => <li key={h.code}>{h.text}</li>)}
          </ul>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="business-strip">
        <Stat label="Routers online" value={`${(data.routersLive ?? []).filter((r) => r.live === "online").length} / ${(data.routersLive ?? []).length}`} />
        <Stat label="Users online" value={data.activeUsers?.length ?? t.stats.activeUsers} />
        <Stat label="Sites" value={data.sites?.length ?? 0} />
        <Stat label="Vouchers" value={t.stats.vouchers} hint={`${t.stats.vouchersUsed} used`} />
        <Stat label="Voucher sales, 30 days" value={money(sold30.m)} hint={`${sold30.n} sold`} />
        <Stat label="Team" value={t.stats.agents + t.stats.installers} hint={`${t.stats.agents} agent${t.stats.agents === 1 ? "" : "s"} · ${t.stats.installers} installer${t.stats.installers === 1 ? "" : "s"}`} />
      </div>

      <div className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" data-testid="business-tabs">
        {TABS.map(([tid, label]) => (
          <button
            key={tid}
            type="button"
            role="tab"
            aria-selected={tab === tid}
            onClick={() => setTab(tid)}
            className={`shrink-0 border-b-2 px-2.5 py-2 text-sm font-semibold ${tab === tid ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (<>
      {built.data?.clients.some((c) => c.id === t.id) && (
        <div className="mb-6" data-testid="built-by">
          <ClientBusinesses only={t.id} list={built.data} error={built.error} query="" reload={built.reload} say={(m) => setMessage(m && { tone: m.ok ? "ok" : "bad", text: m.text })} />
        </div>
      )}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Owner and contact">
          <div data-testid="owner-contact" className="space-y-3 p-5 text-sm">
            <dl className="grid grid-cols-[120px_1fr] gap-y-2">
              <dt className="text-muted">Name</dt><dd className="font-semibold text-ink">{t.owner?.name || "—"}</dd>
              <dt className="text-muted">Email</dt><dd>{t.owner?.email || "—"}</dd>
              <dt className="text-muted">Phone</dt><dd>{t.owner?.phone || "—"}</dd>
              <dt className="text-muted">WhatsApp</dt><dd>{t.owner?.whatsapp || "—"}</dd>
              <dt className="text-muted">Signed in</dt><dd>{t.owner?.passwordPending ? "Has not set a password yet" : ago(t.owner?.lastLoginAt)}</dd>
              <dt className="text-muted">Client ID</dt><dd className="font-mono text-xs">{t.tag.toUpperCase()}</dd>
              <dt className="text-muted">Referred by</dt>
              <dd>{t.referredBy ? <Link href={`/super-admin/businesses/${t.referredBy.id}`} className="font-semibold underline">{t.referredBy.name}</Link> : "—"}</dd>
            </dl>
            <ContactLinks owner={t.owner} />
          </div>
        </Card>

        <Card title="Subscription">
          <div data-testid="tenant-subscription" className="space-y-4 p-5 text-sm">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-4 py-3" data-testid="free-access">
              <span className="flex items-center gap-1 font-semibold text-ink">
                Free access, no subscription
                <InfoTip label="About free access">On: this business uses everything without paying the subscription, and nothing is ever switched off for payment. Off: it pays like the others, starting from the day you switch this off. One-time extras are separate.</InfoTip>
              </span>
              <Toggle
                on={!!t.freeAccess}
                label="Free access"
                testId="free-access-toggle"
                onChange={async (on) => {
                  if (busy || (!on && !(await askConfirm(`Take free access away from ${t.name}? It has to pay the subscription again.`, "Take it away")))) return;
                  void run("Could not change it", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ freeAccess: on }) }), on ? "Free access is on. This business does not pay a subscription." : "Free access is off. This business pays the subscription again.");
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SubscriptionBadge sub={sub} suspended={t.status === "suspended"} />
              <span className="text-ink-2">
                {sub.given ? <>You gave this business free access</> : sub.noRouters ? <>Pays for each router; it has none yet</> : sub.routers ? null : sub.mode === "free" ? <>Free: charging businesses is switched off (Super admin → Website)</> : <>{sub.mode === "trial" ? "Free trial until " : sub.mode === "paid" ? (t.pay.plan === "percent" ? "Next bill " : "Paid until ") : "Payment was due "}<strong>{day(sub.untilMs)}</strong>{t.pay.due > 0 && <> · owes {platformMoney(t.pay.due)} so far</>}</>}
                {sub.mode === "grace" && !sub.routers && <> · Wi-Fi switches off {day(sub.graceEndsMs)}</>}
              </span>
            </div>
            {sub.routers && sub.routers.length > 0 && (
              <ul data-testid="router-subscriptions" className="max-h-56 divide-y divide-line-soft overflow-y-auto rounded-xl border border-line-soft px-4">
                {sub.routers.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="truncate font-semibold text-ink">{r.name}</span>
                    <span className={r.locked ? "font-semibold text-red-600" : r.mode === "grace" ? "font-semibold text-amber-700" : "text-ink-2"}>
                      {r.locked ? `Off, was due ${day(r.untilMs)}` : r.mode === "grace" ? `Due, off on ${day(r.graceEndsMs)}` : `${r.mode === "trial" ? "Trial" : "Paid"} until ${day(r.untilMs)}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-ink-2">
              Automatic renewal: <strong>{t.billing.autoRenew ? `on (${t.billing.method})` : t.billing.method ? `off (${t.billing.method} saved)` : "no card saved"}</strong>
              {" · "}{t.billing.paidCount} Paystack payment{t.billing.paidCount === 1 ? "" : "s"}{t.billing.lastPaidAt ? `, last ${when(t.billing.lastPaidAt)}` : ""}
            </p>
            {t.billing.lastResult && <p className={`text-xs ${t.billing.lastRenewalFailed ? "text-red-600" : "text-muted"}`}>Last automatic try {when(t.billing.lastAttemptAt)}: {t.billing.lastResult}</p>}
            <div className="flex flex-wrap gap-2 border-t border-line-soft pt-4">
              <button type="button" disabled={busy} data-testid="give-week" onClick={() => addDays(7)} className={quietButton}>
                <span className="inline-flex items-center gap-2"><CalendarPlus size={15} /> +7 days free</span>
              </button>
              <button type="button" disabled={busy} data-testid="give-month" onClick={() => addDays(30)} className={quietButton}>
                <span className="inline-flex items-center gap-2"><CalendarPlus size={15} /> +1 month free</span>
              </button>
            </div>
            {t.pay.plan === "percent" && sub.mode !== "free" && <p className="text-xs text-muted">Free days on the share of sales: nothing sold up to the new date is charged.</p>}
            <div className="flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="mb-1 block text-xs text-muted">Or set the end date</span>
                <input type="date" value={untilDate} onChange={(e) => setUntilDate(e.target.value)} className={`${inputClass} w-auto`} />
              </label>
              <button type="button" disabled={busy || !untilDate} onClick={() => setUntil(Date.parse(`${untilDate}T23:59:59`), `Subscription now ends ${dayText(untilDate)}.`)} className={quietButton}>Set date</button>
            </div>
          </div>
        </Card>
      </div>

      {/* Routers, users online, vouchers, 30-day revenue and team are in the strip above. */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Voucher sales today" value={money(soldToday.m)} hint={`${soldToday.n} sold`} />
        <Stat label="Voucher sales, all time" value={money(soldAll.m)} hint={`${soldAll.n} sold · ${money(t.stats.revenue)} paid online`} />
        <Stat label="Data used" value={bytes(t.stats.dataBytes)} hint={`last activity ${ago(t.stats.lastActivityAt)}`} />
      </div>

      <Card title="Controls">
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-center gap-3" data-testid="plan-control">
            <span className="text-sm font-semibold text-ink">Plan</span>
            {(["Standard", "Pro"] as const).map((p) => {
              const current = (t.plan ?? "Standard") === p;
              return (
                <button
                  key={p}
                  type="button"
                  disabled={busy || current}
                  onClick={() => run("Could not change the plan", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ plan: p }) }), `Plan set to ${p}.`)}
                  className={current ? primaryButton : quietButton}
                >
                  {p}{current ? " (current)" : ""}
                </button>
              );
            })}
            <span className="text-xs text-muted">Pro lets the business hide &ldquo;Powered by Great PJ Enterprise&rdquo; on its captive portal.</span>
          </div>
          <div className="flex flex-wrap items-center gap-3" data-testid="testing-control">
            <span className="flex items-center gap-1 text-sm font-semibold text-ink">
              Testing account
              <InfoTip label="About testing accounts">Switch this on only for an account made for testing. It then shows the new features you have not released yet, tagged &quot;Testing&quot;. Real businesses never see them, and neither do you when you open a real business.</InfoTip>
            </span>
            <Toggle
              on={!!t.testing}
              label="Testing account"
              testId="testing-toggle"
              onChange={async (on) => {
                if (busy || (on && !(await askConfirm(`Make ${t.name} a testing account? Its owner, staff and agents will see every feature you have not released yet.`, "Make it a testing account", { calm: true })))) return;
                void run("Could not change it", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ testing: on }) }), on ? "This is now a testing account." : "This is an ordinary account again.");
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3" data-testid="pay-control">
            <span className="flex items-center gap-1 text-sm font-semibold text-ink">
              Pays by
              <InfoTip label="About how it pays">Businesses choose this themselves. Change it here for one that pays you another way. Moving to the flat fee drops the share of sales it has not paid yet.</InfoTip>
            </span>
            {(["percent", "flat"] as const).map((p) => {
              const current = t.pay.plan === p, name = p === "flat" ? "Flat fee" : "Share of sales";
              return (
                <button key={p} type="button" disabled={busy || current} onClick={() => run("Could not change it", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ billPlan: p }) }), `Now pays by ${name.toLowerCase()}.`)} className={current ? primaryButton : quietButton}>
                  {name}{current ? " (current)" : ""}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3" data-testid="extras-control">
            <span className="flex items-center gap-1 text-sm font-semibold text-ink">
              Extras
              <InfoTip label="About extras">What this business bought once, or you gave it. Taking one back stops it being switched on again; it does not refund anything.</InfoTip>
            </span>
            {t.pay.extras.map((e) => (
              <label key={e.key} className="inline-flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="h-4 w-4" checked={e.owned} disabled={busy} onChange={async () => { if (!e.owned || (await askConfirm(`Take ${e.label} back from ${t.name}? It cannot be switched on again and nothing is refunded.`, "Take it back"))) void run("Could not change it", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ extra: { key: e.key, on: !e.owned } }) }), `${e.label} ${e.owned ? "taken back" : "given"}.`); }} />
                {e.label}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {t.status === "active" ? (
              <>
                <div className="min-w-[240px] flex-1">
                  <label className="mb-1 block text-sm text-ink-2">Reason (shown in the log)</label>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. unpaid subscription" className={inputClass} />
                </div>
                <button type="button" disabled={busy} onClick={() => confirmThen(`Suspend ${t.name}? Its owner, agents and customers are locked out until you reactivate it.`, "Suspend", () => run("Suspend failed", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ status: "suspended", reason }) }), "Business suspended."))} className={dangerButton}>
                  <span className="inline-flex items-center gap-2"><PauseCircle size={15} /> Suspend</span>
                </button>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={() => run("Reactivate failed", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ status: "active" }) }), "Business reactivated.")} className={primaryButton}>
                <span className="inline-flex items-center gap-2"><PlayCircle size={15} /> Reactivate</span>
              </button>
            )}
            <button type="button" disabled={busy || !t.owner} onClick={() => confirmThen(`Give ${t.owner?.email} a new temporary password? The old one stops working at once.`, "Reset the password", () => run("Password reset failed", async () => { const r = await api<{ temporaryPassword: string }>(`/api/super/tenants/${id}/reset-password`, { method: "POST", body: "{}" }); setTemporary(r.temporaryPassword); }, "Temporary password created."))} className={quietButton}>
              <span className="inline-flex items-center gap-2"><KeyRound size={15} /> Reset owner password</span>
            </button>
          </div>

          <div>
            <label className="mb-1 block text-sm text-ink-2">Private notes (only you see these)</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} />
            <button type="button" disabled={busy} onClick={() => run("Saving notes failed", () => api(`/api/super/tenants/${id}`, { method: "PATCH", body: JSON.stringify({ notes }) }), "Notes saved.")} className={`${quietButton} mt-2`}>Save notes</button>
          </div>

          <div className="border-t border-line pt-4">
            <button type="button" onClick={() => setShowDanger((v) => !v)} className="text-sm font-semibold text-ink">{showDanger ? "Hide" : "Show"} delete option</button>
            {showDanger && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm text-red-700">Deleting removes this business, its owner and every router, voucher, payment and setting it has. This cannot be undone. Type <strong>{t.name}</strong> to confirm.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} className={`${inputClass} max-w-xs`} />
                  <button type="button" disabled={busy || confirmDelete !== t.name} onClick={() => run("Delete failed", async () => { await api(`/api/super/tenants/${id}`, { method: "DELETE", body: JSON.stringify({ confirm: confirmDelete }) }); window.location.assign("/super-admin/businesses"); })} className={dangerButton}>
                    <span className="inline-flex items-center gap-2"><Trash2 size={15} /> Delete forever</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      <AccountHelpCard tenantId={id} owner={t.owner} onDone={() => void reload()} />

      <PoweredByCard
        tenantId={id}
        businessName={t.name}
        plan={t.plan ?? "Standard"}
        override={t.poweredByOverride}
        own={data.ownPoweredBy ?? []}
        busy={busy}
        run={run}
      />

      </>)}

      {tab === "sites" && <SitesView sites={data.siteView ?? []} currency={currency} />}

      {tab === "routers" && (
        <div className="space-y-6">
          <Card title={`Routers (${data.routersLive?.length ?? 0})`} subtitle="Live from check-ins. Click a router for its details and recent activity.">
            <Table head={["Router", "Status", "Site", "Users", "Load", "Last check-in"]} empty={data.routersLive?.length ? undefined : "No routers added yet."}>
              {(data.routersLive ?? []).map((r) => {
                const isOpen = openRouter === r.ip;
                return (
                  <Fragment key={r.ip}>
                    <tr data-testid="business-router-row" className="cursor-pointer hover:bg-soft-2" onClick={() => setOpenRouter(isOpen ? null : r.ip)}>
                      <Td className="font-semibold text-ink">
                        {r.name}
                        <span className="block font-mono text-xs font-normal text-muted">{r.ip} · {r.vendor}{r.model ? ` ${r.model}` : ""}</span>
                      </Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          <Badge tone={r.live === "online" ? "green" : r.live === "offline" ? "red" : "grey"}>{r.live === "online" ? "Online" : r.live === "offline" ? "Offline" : "Disabled"}</Badge>
                          {r.group === "pending" && <Badge tone="amber">Pending</Badge>}
                          {r.group === "archived" && <Badge tone="grey">Archived</Badge>}
                          {r.lastError && <Badge tone="red">Error</Badge>}
                        </div>
                      </Td>
                      <Td>{r.site || "—"}</Td>
                      <Td>{r.live === "online" ? r.clients : "—"}</Td>
                      <Td className="text-xs text-muted">{r.live === "online" ? `CPU ${r.cpu}% · Mem ${r.memory}%` : "—"}</Td>
                      <Td className="text-xs">{r.lastCheckInAt ? ago(r.lastCheckInAt) : "Never"}</Td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={6} className="bg-soft-2 px-5 py-3 text-xs">
                          <div className="grid gap-4 sm:grid-cols-3">
                            <div className="space-y-1">
                              <p><span className="text-muted">Setup:</span> {r.provisioningStatus || "—"}</p>
                              <p><span className="text-muted">Logins:</span> {r.loginMode === "cloud" ? "Cloud RADIUS" : r.loginMode === "local" ? "Local" : "—"}</p>
                              <p><span className="text-muted">Last in use:</span> {r.lastUsedAt ? ago(r.lastUsedAt) : "—"}</p>
                              {r.lastError && <p className="text-[#dc2626]">{r.lastError}</p>}
                            </div>
                            <div className="sm:col-span-2">
                              <p className="mb-1 font-bold text-ink">Recent activity</p>
                              {r.activity.length ? r.activity.map((a, i) => (
                                <p key={i}><span className="mr-2 text-muted">{ago(a.at)}</span>{a.text}</p>
                              )) : <p className="text-faint">Nothing recorded yet.</p>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </Table>
          </Card>
          {(data.setups?.length ?? 0) > 0 && (
            <Card title={`Unfinished router adds (${data.setups?.length})`}>
              <Table head={["Router", "Brand", "Stopped at", "Site", "Last change"]}>
                {(data.setups ?? []).map((st) => (
                  <tr key={st.token}>
                    <Td className="font-semibold text-ink">{st.name || "No name yet"}</Td>
                    <Td>{st.vendor}</Td>
                    <Td><Badge tone="amber">{st.stage === "command" ? "Waiting for router" : "Filling in details"}</Badge></Td>
                    <Td>{st.site || "—"}</Td>
                    <Td>{st.updatedAtMs ? ago(new Date(st.updatedAtMs).toISOString()) : "—"}</Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          <Card title={`Sites (${data.sites?.length ?? 0})`}>
            <Table head={["Site", "Routers", "Online", "Status", "Created"]} empty={data.sites?.length ? undefined : "No sites yet."}>
              {(data.sites ?? []).map((st) => (
                <tr key={st.id}>
                  <Td className="font-semibold text-ink">{st.name}</Td><Td>{st.routers}</Td><Td>{st.online}</Td>
                  <Td><Badge tone={st.enabled ? "green" : "grey"}>{st.enabled ? "On" : "Off"}</Badge></Td><Td>{nice(st.createdAt)}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}

      {tab === "users" && (
        <Card title={`Users online now (${data.activeUsers?.length ?? 0})`}>
          <Table head={["Voucher", "Phone", "Package", "Router", "Time left", "Data used", "Device"]} empty={data.activeUsers?.length ? undefined : "Nobody is online right now."}>
            {(data.activeUsers ?? []).map((u, i) => (
              <tr key={`${u.voucher}-${i}`}>
                <Td className="font-mono text-xs font-semibold text-ink">{u.voucher || "—"}</Td><Td>{u.phone || "—"}</Td><Td>{u.package || "—"}</Td>
                <Td>{u.router || "—"}</Td><Td>{u.timeLeft || "—"}</Td><Td>{u.dataUsed || "—"}</Td>
                <Td className="text-xs">{[u.device, u.ip].filter(Boolean).join(" · ") || "—"}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {tab === "vouchers" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Object.entries(data.voucherCounts ?? {}).map(([k, v]) => <Stat key={k} label={k} value={v} />)}
          </div>
          <Card title={`Packages (${data.packages?.length ?? 0})`}>
            <Table head={["Package", "Price", "Validity", "Speed", "Status"]} empty={data.packages?.length ? undefined : "No packages yet."}>
              {(data.packages ?? []).map((p, i) => (
                <tr key={`${p.name}-${i}`}><Td className="font-semibold text-ink">{p.name}</Td><Td>{p.price}</Td><Td>{p.validity}</Td><Td>{p.speed || "—"}</Td><Td><Badge tone={p.status === "Active" ? "green" : "grey"}>{p.status}</Badge></Td></tr>
              ))}
            </Table>
          </Card>
          <Card title="Latest vouchers" subtitle="The 50 most recently made.">
            <Table head={["Code", "Package", "Status", "Sold as", "Made", "Used by"]} empty={data.vouchers?.length ? undefined : "No vouchers yet."}>
              {(data.vouchers ?? []).map((v, i) => (
                <tr key={`${v.code}-${i}`}>
                  <Td className="font-mono text-xs font-semibold text-ink">{v.code}</Td><Td>{v.packageName}</Td>
                  <Td><Badge tone={v.status === "Used" ? "blue" : v.status === "Expired" ? "grey" : "green"}>{v.status}</Badge></Td>
                  <Td>{v.saleType || "—"}</Td><Td className="whitespace-nowrap">{v.generatedAt ? when(v.generatedAt) : "—"}</Td><Td>{v.redeemerPhone || "—"}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}

      {tab === "team" && (<>
      <Card title="Accounts">
        <Table head={["Name", "Email", "Role", "Last signed in", "Created"]} empty={data.accounts.length ? undefined : "No accounts."}>
          {data.accounts.map((a) => (
            <tr key={a.id}><Td>{a.name || "—"}</Td><Td>{a.email}</Td><Td><Badge tone={a.role === "superadmin" ? "blue" : "grey"}>{a.role === "superadmin" ? "super admin" : "owner"}</Badge></Td><Td>{ago(a.lastLoginAt)}</Td><Td>{when(a.createdAt)}</Td></tr>
          ))}
        </Table>
      </Card>

      <div className="mt-6">
        <Card title={`System users (${data.systemUsers?.length ?? 0})`}>
          <Table head={["Name", "Email", "Phone", "Role", "Sites"]} empty={data.systemUsers?.length ? undefined : "No system users."}>
            {(data.systemUsers ?? []).map((u, i) => (
              <tr key={`${u.email}-${i}`}>
                <Td className="font-semibold text-ink">{u.name || "—"}{u.isOwner && <span className="ml-1"><Badge tone="grey">Owner</Badge></span>}</Td>
                <Td>{u.email || "—"}</Td><Td>{u.phone || "—"}</Td><Td>{u.role ? u.role.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase()) : "—"}</Td><Td>{u.isOwner || u.allSites ? "All sites" : "Chosen sites"}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
      </>)}

      {tab === "agents" && (
      <Card title={`Agents (${data.agents?.length ?? 0})`} subtitle="Open an agent's portal to see exactly what they see. You act as this business while you are there; exit the business view to come back.">
        <Table head={["Agent", "Contact", "Router", "Role", "Status", "Wallet", "Last sign-in", ""]} empty={data.agents?.length ? undefined : "This business has no agents."}>
          {(data.agents ?? []).map((a) => (
            <tr key={a.id} data-testid="agent-row">
              <Td className="font-semibold text-ink">{a.name || "—"}{a.code ? <span className="block text-xs font-normal text-muted">{a.code}</span> : null}</Td>
              <Td>{[a.email, a.phone].filter(Boolean).join(" · ") || "—"}</Td>
              <Td>{a.routers.join(", ") || "—"}</Td>
              <Td>{a.role || "—"}{a.isDefault ? <span className="ml-1"><Badge tone="grey">Main</Badge></span> : null}</Td>
              <Td><Badge tone={/^active$/i.test(a.status) ? "green" : "grey"}>{a.status || "—"}</Badge></Td>
              <Td>{money({ [currency]: a.wallet })}</Td>
              <Td>{nice(a.lastLogin)}</Td>
              <Td>
                <button type="button" className={`${quietButton} whitespace-nowrap`} disabled={busy} onClick={() => openAgentPortal(a.id)} data-testid="open-agent-portal">
                  <ExternalLink size={13} /> Open agent portal
                </button>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      )}

      {tab === "money" && (() => {
        const mAll = moneyPeriod.id === "all";
        const mRange = selBounds(moneyPeriod, nowMs, firstDay(data.salesDays) ?? nowMs);
        const sales = sumDays(data.salesDays, mRange.start, mRange.end);
        const vouchersSold = sumDays(t.voucherSales, mRange.start, mRange.end);
        const onlineSold = Object.entries(t.voucherSales ?? {}).reduce((n, [d, row]) => {
          const at = new Date(`${d}T00:00:00`).getTime();
          return at >= mRange.start && at < mRange.end ? n + row.on : n;
        }, 0);
        const pays = data.payments.filter((p) => within(parseWhen(p.createdAt), mRange.start, mRange.end, mAll));
        const smsIn = data.sms.filter((m) => within(parseWhen(m.createdAt), mRange.start, mRange.end, mAll));
        const pending = pays.filter((p) => p.status === "pending").length;
        const failed = pays.filter((p) => p.status !== "paid" && p.status !== "pending").length;
        return (<div className="space-y-6">
      <div className="flex justify-end">
        <PeriodPicker value={moneyPeriod} onChange={setMoneyPeriod} nowMs={nowMs} align="end" testId="business-money-period" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label={`Voucher sales · ${selLabel(moneyPeriod, nowMs)}`} value={money(vouchersSold.m)} hint={`${vouchersSold.n} sold · ${onlineSold} online, ${vouchersSold.n - onlineSold} walk-in`} />
        <Stat label={`Customer sales · ${selLabel(moneyPeriod, nowMs)}`} value={money(sales.m)} hint={`${sales.n} paid online`} />
        <Stat label="Payments in period" value={pays.length} hint="Latest 500 kept here" />
        <Stat label="Waiting" value={pending} hint="Started, not paid yet" />
        <Stat label="Failed or cancelled" value={failed} />
      </div>
      <Card title={`Payments · ${selLabel(moneyPeriod, nowMs)}`}>
        <Table head={["When", "Customer", "Package", "Amount", "Gateway", "Status"]} empty={pays.length ? undefined : "No payments in this period."}>
          {pays.map((p) => (
            <tr key={p.id}>
              <Td className="whitespace-nowrap">{when(p.createdAt)}</Td><Td>{p.phone}</Td><Td>{p.packageName}</Td><Td>{money({ [p.currency || "GHS"]: p.amount })}</Td><Td>{p.gateway}</Td>
              <Td><Badge tone={p.status === "paid" ? "green" : p.status === "pending" ? "amber" : "red"}>{p.status}</Badge></Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title={`SMS · ${selLabel(moneyPeriod, nowMs)}`} subtitle="From the latest 30 messages.">
        <Table head={["When", "To", "Message", "Status"]} empty={smsIn.length ? undefined : "No SMS in this period."}>
          {smsIn.map((m) => (
            <tr key={m.id}><Td className="whitespace-nowrap">{when(m.createdAt)}</Td><Td>{m.to}</Td><Td className="max-w-md truncate">{m.text}</Td><Td><Badge tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "grey"}>{m.status}</Badge></Td></tr>
          ))}
        </Table>
      </Card>

      </div>);
      })()}

      {tab === "activity" && (() => {
        const aAll = activityPeriod.id === "all";
        const aRange = selBounds(activityPeriod, nowMs, 0);
        const own = (data.dashboardActivity ?? []).filter((a) => within(parseWhen(a.at), aRange.start, aRange.end, aAll));
        const about = data.activity.filter((e) => within(parseWhen(e.at), aRange.start, aRange.end, aAll));
        return (<div className="space-y-6">
      <PeriodPicker value={activityPeriod} onChange={setActivityPeriod} nowMs={nowMs} align="end" testId="business-activity-period" />
      <Card title={`In the dashboard · ${selLabel(activityPeriod, nowMs)}`} subtitle="What the business itself did: vouchers, packages, routers, agents, users and settings (latest 300 kept).">
        <Table head={["When", "Area", "What happened"]} empty={own.length ? undefined : "Nothing recorded in this period."}>
          {own.map((a, i) => (
            <tr key={i}><Td className="whitespace-nowrap">{nice(a.at)}</Td><Td><Badge tone="grey">{a.category || "—"}</Badge></Td><Td>{a.text}</Td></tr>
          ))}
        </Table>
      </Card>
      <Card title={`Activity about this business · ${selLabel(activityPeriod, nowMs)}`} subtitle="Latest 300 kept.">
        <Table head={["When", "What happened"]} empty={about.length ? undefined : "Nothing recorded in this period."}>
          {about.map((e) => (
            <tr key={e.id}><Td className="whitespace-nowrap">{when(e.at)}</Td><Td><Badge tone="blue">{e.type}</Badge> <span className="ml-2">{e.text}</span></Td></tr>
          ))}
        </Table>
      </Card>

      </div>);
      })()}

      {tab === "data" && (
      <Card title="Saved data" subtitle="What this business has stored on the server (open its dashboard to see and edit it).">
        <Table head={["Name", "Items", "Version", "Last changed", "By"]} empty={data.data.length ? undefined : "Nothing saved yet."}>
          {data.data.map((d) => (
            <tr key={d.key}><Td className="font-mono text-xs">{d.key}</Td><Td>{d.items ?? "—"}</Td><Td>{d.rev}</Td><Td className="whitespace-nowrap">{when(d.updatedAt)}</Td><Td>{d.updatedBy}</Td></tr>
          ))}
        </Table>
      </Card>
      )}
    </>
  );
}
