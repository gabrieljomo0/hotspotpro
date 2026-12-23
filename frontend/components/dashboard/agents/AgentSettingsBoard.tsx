"use client";

// Agents -> Agent Settings -> Settings, for all agents or one agent (picked on the left).
// How they get vouchers, what they may do, alerts to you, and the weekly / monthly sales summary sent to them.

import { useEffect, useState } from "react";
import { MessageCircle, Send } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import type { AgentSettings } from "../shared/types";
import { DEFAULT_AGENT_SETTINGS, settingsOf } from "./agentSettings";
import { ALL } from "./AgentPermissionsBoard";

type Summary = { id: string; agentId: string; agentName: string; phone: string; channel: "sms" | "whatsapp"; period: string; text: string; status: string; at: string };

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="relative h-6 w-11 shrink-0 rounded-full transition"
      style={{ background: on ? "#10b981" : "var(--hp-line-strong, #d4d4d4)" }}
    >
      <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
    </button>
  );
}

function Row({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {title}
        {help && <InfoTip label={title}>{help}</InfoTip>}
      </p>
      {children}
    </div>
  );
}

function Choice<T extends string>({ value, options, onChange, testId }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="inline-flex rounded-lg bg-soft p-1" role="radiogroup" data-testid={testId}>
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold ${value === v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-xl border border-line px-4">
    <p className="border-b border-line-soft py-2.5 text-[11px] font-bold uppercase tracking-wider text-faint">{title}</p>
    <div className="divide-y divide-line-soft">{children}</div>
  </section>
);

export function AgentSettingsBoard({ who, onPick }: { who: string; onPick: (who: string) => void }) {
  const { agents, settingsDefaults, saveDefaultAgentSettings, setOwnAgentSettings, followDefaultAgentSettings } = useDashboard();
  const people = agents.filter((a) => !a.isDefault);
  const own = new Set(settingsDefaults?.own ?? []);
  const agent = who === ALL ? undefined : people.find((a) => a.id === who);
  const saved = who === ALL
    ? { settings: settingsDefaults?.settings ?? { ...DEFAULT_AGENT_SETTINGS }, prepaid: settingsDefaults?.prepaid ?? true }
    : { settings: settingsOf(agent), prepaid: agent?.requiresWalletFunding ?? true };
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const [draftFor, setDraftFor] = useState(who);
  if (draftFor !== who) {
    setDraftFor(who);
    setDraft(null);
  }
  const shown = draft ?? saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const set = <K extends keyof AgentSettings>(key: K, value: AgentSettings[K]) =>
    setDraft((d) => {
      const base = d ?? saved;
      return { ...base, settings: { ...base.settings, [key]: value } };
    });
  const following = people.filter((a) => !own.has(a.id)).length;


  function save() {
    if (who === ALL) saveDefaultAgentSettings(shown.settings, shown.prepaid);
    else if (agent) setOwnAgentSettings(agent.id, shown.settings, shown.prepaid);
    setDraft(null);
  }

  const s = shown.settings;
  return (
    <div className="space-y-4" data-testid="agent-settings-board">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {who === ALL ? (
          <span>Applies to {following} agent{following === 1 ? "" : "s"} and every new agent. Each agent keeps their own alert phone, email and payout notes.</span>
        ) : agent && own.has(agent.id) ? (
          <>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">Own settings</span>
            <button type="button" data-testid="settings-follow-all" onClick={() => { followDefaultAgentSettings(agent.id); setDraft(null); }} className="font-semibold text-ink hover:underline">
              Use the settings for all agents again
            </button>
          </>
        ) : agent ? (
          <span className="rounded-full bg-soft px-2 py-0.5 font-semibold text-ink-2">Follows all agents. Saving here gives {agent.name} their own.</span>
        ) : null}
        {who === ALL && own.size > 0 && (
          <span>
            Own settings:{" "}
            {people.filter((a) => own.has(a.id)).map((a, i) => (
              <span key={a.id}>
                {i > 0 && ", "}
                <button type="button" onClick={() => onPick(a.id)} className="font-semibold text-ink hover:underline">{a.name}</button>
              </span>
            ))}
          </span>
        )}
      </div>

      <Section title="Vouchers">
        <Row title="How they get vouchers" help="Paid up front: they buy vouchers from their wallet. Given to sell: you give them vouchers and they pay you after selling.">
          <Choice testId="settings-voucher-mode" value={shown.prepaid ? "prepaid" : "given"} options={[["prepaid", "Paid up front"], ["given", "Given to sell"]]} onChange={(v) => setDraft((d) => ({ ...(d ?? saved), prepaid: v === "prepaid" }))} />
        </Row>
        <Row title="Create their own vouchers"><Switch label="Create their own vouchers" on={s.allowCreateVouchers} onChange={(v) => set("allowCreateVouchers", v)} /></Row>
        <Row title="Choose their own voucher codes"><Switch label="Choose their own voucher codes" on={s.allowCustomVoucherCredentials} onChange={(v) => set("allowCustomVoucherCredentials", v)} /></Row>
      </Section>

      <Section title="What they can see">
        <Row title="Their sales and commission"><Switch label="Their sales and commission" on={s.allowViewSalesCommission} onChange={(v) => set("allowViewSalesCommission", v)} /></Row>
        <Row title="Routers they are on"><Switch label="Routers they are on" on={s.allowViewAssignedRouters} onChange={(v) => set("allowViewAssignedRouters", v)} /></Row>
      </Section>

      <Section title="Sales summary to the agent">
        <Row title="Send them their sales" help="After each week (Monday morning) or month (the 1st): vouchers sold, sales, their commission, and for vouchers pushed to them, what they still owe. Goes to their phone number.">
          <Choice testId="settings-summary" value={(s.salesSummary || "off") as SummaryKind} options={SUMMARY_OPTIONS} onChange={(v) => set("salesSummary", v)} />
        </Row>
        {s.salesSummary === "date" && (
          <Row title="On this date" help="Sent once that morning, with their sales since their last summary (or the 30 days before).">
            <input type="date" value={s.summaryDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => set("summaryDate", e.target.value)} aria-label="Summary date" className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" />
          </Row>
        )}
        {s.salesSummary !== "off" && (
          <Row title="Send by" help="SMS goes out by itself through Settings → SMS. WhatsApp sending is not connected yet, so WhatsApp summaries wait below for you to send with one click.">
            <Choice testId="settings-summary-channel" value={(s.summaryChannel || "sms") as "sms" | "whatsapp" | "both"} options={[["sms", "SMS"], ["whatsapp", "WhatsApp"], ["both", "Both"]]} onChange={(v) => set("summaryChannel", v)} />
          </Row>
        )}
      </Section>

      <Section title="Alerts to you">
        <Row title="When they create vouchers"><Switch label="Alert when they create vouchers" on={s.notifyOnVoucherGeneration} onChange={(v) => set("notifyOnVoucherGeneration", v)} /></Row>
        {s.notifyOnVoucherGeneration && (
          <Row title="Alert by">
            <div className="flex items-center gap-4 text-sm text-ink-2">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={s.notifyByEmail} onChange={(e) => set("notifyByEmail", e.target.checked)} /> Email</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={s.notifyBySms} onChange={(e) => set("notifyBySms", e.target.checked)} /> SMS</label>
            </div>
          </Row>
        )}
      </Section>

      <div className="flex justify-end gap-2">
        <button type="button" disabled={!dirty} onClick={() => setDraft(null)} className="rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">Cancel</button>
        <button type="button" disabled={!dirty} onClick={save} data-testid="settings-save" className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          {who === ALL ? "Save for all agents" : `Save for ${agent?.name ?? "agent"}`}
        </button>
      </div>

      <SalesSummaryLog agentId={agent?.id} agentName={agent?.name} period={s.salesSummary as SummaryKind} />
    </div>
  );
}

// Sales summaries sent by SMS, or waiting to be sent on WhatsApp. For one agent (with "send now"), or all.
export type SummaryKind = "off" | "weekly" | "monthly" | "yearly" | "date";
export const SUMMARY_OPTIONS = [["off", "Off"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"], ["date", "On a date"]] as const;
const SEND_NOW_LABEL: Record<string, string> = { monthly: "last month", yearly: "last year", date: "sales since the last summary", weekly: "last week" };

export function SalesSummaryLog({ agentId, agentName, period }: { agentId?: string; agentName?: string; period: SummaryKind | string }) {
  const { showToast } = useDashboard();
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let stop = false;
    fetch("/api/reports/agent-summary", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { summaries?: Summary[] } | null) => !stop && setSummaries(d?.summaries ?? []))
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [reload]);
  const mine = summaries.filter((s) => !agentId || s.agentId === agentId).slice(0, 8);

  async function sendNow() {
    if (!agentId) return;
    const r = await fetch("/api/reports/agent-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId, period: period === "off" ? "weekly" : period }) }).catch(() => null);
    const body = (await r?.json().catch(() => null)) as { message?: string; summaries?: Summary[] } | null;
    if (!r?.ok) return showToast(body?.message ?? "Could not send.");
    const sms = body?.summaries?.find((x) => x.channel === "sms");
    showToast(sms ? (sms.status === "sent" ? `Summary texted to ${agentName}.` : "The SMS did not go through. Check Settings → SMS.") : "Summary ready to send on WhatsApp below.");
    setReload((n) => n + 1);
  }

  return (
    <section className="rounded-xl border border-line" data-testid="summary-log">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4 py-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-faint">Summaries and messages sent</p>
        {agentId && (
          <button type="button" onClick={() => void sendNow()} data-testid="summary-send-now" className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft">
            <Send size={13} /> Send {agentName} {SEND_NOW_LABEL[period] ?? "last week"} now
          </button>
        )}
      </div>
      {mine.length === 0 ? (
        <p className="px-4 py-4 text-sm text-faint">None yet.</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {mine.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="text-ink-2">
                <strong className="text-ink">{x.agentName}</strong> · {x.period} · {x.channel === "sms" ? "SMS" : "WhatsApp"}
                <span className="ml-1.5 text-xs text-muted">{new Date(x.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </span>
              {x.channel === "whatsapp" ? (
                <a
                  href={`https://wa.me/${x.phone.replace(/[^0-9]/g, "").replace(/^0/, "233")}?text=${encodeURIComponent(x.text)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                  style={{ background: "#16a34a" }}
                >
                  <MessageCircle size={13} /> Send on WhatsApp
                </a>
              ) : (
                <span className={`text-xs font-semibold ${x.status === "sent" ? "text-emerald-700" : "text-red-600"}`}>{x.status === "sent" ? "Sent" : "Not sent"}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
