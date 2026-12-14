"use client";

// Settings for ONE agent: whether they can sign in, what they may see and do
// on top of their permissions, and how you want to hear about what they do.
// Everything here applies to this agent only.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Bell, Eye, MessageSquare, Send, ShoppingCart, StickyNote, Ticket } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { Choice, Panel, Row, SaveBar, Toggle } from "./ui";

import { ApplyToAgentsButton } from "./ApplyToAgentsButton";
import { SalesSummaryLog, SUMMARY_OPTIONS, type SummaryKind } from "../AgentSettingsBoard";
import { useDashboard } from "../../context/DashboardContext";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import type { AgentProfile } from "../../shared/types";
import {
  isCustomerPurchaseAvailable,
  resolveVoucherAlertDeliveries,
  settingsOf,
  validateAgentSettings,
  VOUCHER_MODES,
  voucherModeOf,
  type AgentSettings,
  type AgentVoucherMode,
} from "../agentSettings";

const SHORT_MODE: Record<string, string> = {
  self: "Free, as many as they need.",
  prepaid: "Paid from their wallet.",
  admin: "You send them their vouchers.",
};

export function AgentSettingsPanel({ agent }: { agent: AgentProfile }) {
  const { updateAgentSettings, voucherAlertLog, paymentSettings, momoSettings, branding, toggleWalletFundingRequirement, hotspotPolicySettings } =
    useDashboard();

  const saved = settingsOf(agent);
  const [draft, setDraft] = useState<AgentSettings>(saved);
  const [sentCount, setSentCount] = useState(0);

  // Follow the saved settings when they load or change elsewhere.
  const savedKey = `${agent.id}:${JSON.stringify(saved)}`;
  const [draftFor, setDraftFor] = useState(savedKey);
  if (draftFor !== savedKey) {
    setDraftFor(savedKey);
    setDraft(saved);
  }

  const mode = voucherModeOf(agent);
  // Saved straight away: "Create vouchers" lives in the settings, "pays first" is the wallet-funding switch.
  function setMode(next: AgentVoucherMode) {
    if (next === mode) return;
    const create = next !== "admin";
    if (create !== saved.allowCreateVouchers) {
      updateAgentSettings(agent.id, { ...saved, allowCreateVouchers: create });
      setDraft((current) => ({ ...current, allowCreateVouchers: create }));
    }
    if ((next === "prepaid") !== agent.requiresWalletFunding) toggleWalletFundingRequirement(agent.id);
  }

  function change<K extends keyof AgentSettings>(key: K, value: AgentSettings[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const errors = validateAgentSettings(draft);
  const hasErrors = Object.keys(errors).length > 0;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const purchaseAvailable = isCustomerPurchaseAvailable(paymentSettings, momoSettings);
  const deliveries = resolveVoucherAlertDeliveries(draft, {
    supportEmail: branding.supportEmail,
    supportNumber: branding.supportNumber,
  });
  const myAlerts = voucherAlertLog.filter((entry) => entry.agentId === agent.id);

  const isOwner = agent.isDefault;

  const inputClass = "h-10 w-full rounded-lg border bg-surface px-3 text-sm outline-none focus:border-focus";
  const summary = (draft.salesSummary || "off") as SummaryKind;

  return (
    <section className="w-full space-y-4" data-testid="agent-settings-panel">

      {!isOwner && (
        <Panel
          title="How they get vouchers"
          icon={Ticket}
          note="Saved as soon as you pick."
          testId="voucher-mode-panel"
          info={
            <span className="block space-y-1.5">
              {VOUCHER_MODES.map((m) => (
                <span key={m.value} className="block"><strong>{m.label}:</strong> {m.description}</span>
              ))}
            </span>
          }
        >
          <div className="flex flex-wrap items-center gap-3 py-3">
            <div role="radiogroup" aria-label="How this agent gets vouchers" className="grid flex-1 gap-2 md:grid-cols-3" data-testid="agent-voucher-mode">
              {VOUCHER_MODES.map((m) => (
                <label key={m.value} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-2.5 ${mode === m.value ? "border-focus bg-tint" : "border-line hover:bg-soft"}`}>
                  <input
                    type="radio"
                    name={`voucher-mode-${agent.id}`}
                    checked={mode === m.value}
                    onChange={() => setMode(m.value)}
                    className="h-4 w-4 shrink-0 accent-focus"
                    data-testid={`voucher-mode-${m.value}`}
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink">{m.label}</span>
                    <span className="block text-xs text-muted">{SHORT_MODE[m.value]}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-3 rounded-xl border border-line px-4 py-2.5">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Own voucher codes
                <InfoTip label="Own voucher codes">{draft.allowCreateVouchers ? "They choose their own codes; otherwise codes are made for them." : "Only when they make their own vouchers."}</InfoTip>
              </span>
              <Toggle label="Choose their own voucher codes" on={draft.allowCustomVoucherCredentials} disabled={!draft.allowCreateVouchers} onChange={(v) => change("allowCustomVoucherCredentials", v)} />
            </label>
          </div>
        </Panel>
      )}

      <Panel title="What they can see" icon={Eye} info="On top of their permissions. For finer control use the Permissions tab.">
        <div className="grid gap-3 py-3 md:grid-cols-3" data-testid="what-they-see">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 hover:bg-soft">
            <span>
              <span className="block text-sm font-semibold text-ink">Their sales and commission</span>
              <span className="block text-xs text-muted">{draft.allowViewSalesCommission ? "They can see it" : "Hidden from them"}</span>
            </span>
            <Toggle label="Their sales and commission" on={draft.allowViewSalesCommission} onChange={(v) => change("allowViewSalesCommission", v)} />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 hover:bg-soft">
            <span>
              <span className="block text-sm font-semibold text-ink">Routers they are on</span>
              <span className="block text-xs text-muted">{draft.allowViewAssignedRouters ? "They can see them" : "Hidden from them"}</span>
            </span>
            <Toggle label="Routers they are on" on={draft.allowViewAssignedRouters} onChange={(v) => change("allowViewAssignedRouters", v)} />
          </label>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3" data-testid="purchase-for-customer-note">
            <span>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Take mobile money from customers
                <InfoTip label="Take mobile money">
                  {purchaseAvailable ? (
                    "Your payment gateway is set up, but agent payments aren't switched on yet."
                  ) : (
                    <>
                      Needs Hubtel in{" "}
                      <Link href="/dashboards/settings/payments" className="underline hover:text-ink">
                        Payment Settings
                      </Link>
                      .
                    </>
                  )}
                </InfoTip>
              </span>
              <span className="block text-xs text-muted">Not available yet</span>
            </span>
          </div>
        </div>
      </Panel>

      {!isOwner && (
        <Panel
          title="Portal & reselling"
          icon={ShoppingCart}
          testId="agent-portal-rules"
          info="Whether they see voucher codes, buy vouchers to resell and at what price, and sell by SMS. Off: they follow Settings → Hotspot → Agents, like everyone else."
          action={
            <label className="flex items-center gap-2 text-sm font-semibold text-ink">
              Their own rules
              <Toggle
                label="Use their own portal and reselling rules"
                on={draft.ownPortalRules}
                onChange={(v) =>
                  setDraft((d) =>
                    v && !d.ownPortalRules
                      ? {
                          ...d,
                          ownPortalRules: true,
                          // Start from the business rules so nothing changes until you change it.
                          seeVoucherCodes: hotspotPolicySettings.allowAgentsToViewVoucherCodes !== false,
                          resellingEnabled: hotspotPolicySettings.agentResellingEnabled !== false,
                          pricingModel: hotspotPolicySettings.agentPricingModel,
                          discountPercent: hotspotPolicySettings.agentDiscountPercent ?? 10,
                          fixedMarkup: hotspotPolicySettings.agentFixedMarkup ?? 1,
                          minQty: hotspotPolicySettings.voucherMinQuantity || 1,
                          maxQty: hotspotPolicySettings.voucherMaxQuantity || 100,
                          smsSales: hotspotPolicySettings.smsVoucherSalesEnabled === true,
                        }
                      : { ...d, ownPortalRules: v },
                  )
                }
              />
            </label>
          }
        >
          {!draft.ownPortalRules ? (
            <p className="py-3 text-sm text-ink-2" data-testid="portal-rules-business">
              Following your business rules:{" "}
              <span className="font-semibold text-ink">
                codes {hotspotPolicySettings.allowAgentsToViewVoucherCodes !== false ? "shown" : "hidden"} · reselling {hotspotPolicySettings.agentResellingEnabled ? "on" : "off"} · SMS sales{" "}
                {hotspotPolicySettings.smsVoucherSalesEnabled ? "on" : "off"}
              </span>
              .{" "}
              <Link href="/dashboards/configuration/routers?settings=agents" className="font-semibold text-ink underline">
                Change them for everyone
              </Link>
            </p>
          ) : (
            <div className="grid gap-3 py-3 md:grid-cols-2 xl:grid-cols-4" data-testid="portal-rules-own">
              {([
                ["seeVoucherCodes", "Can see voucher codes", "Off shows codes masked in their portal."],
                ["resellingEnabled", "Buy vouchers to resell", "A Buy Vouchers page, paid from their wallet or MoMo."],
                ["smsSales", "Sell vouchers by SMS", "A Send by SMS button on their vouchers."],
              ] as const).map(([key, label, help]) => (
                <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 hover:bg-soft">
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      {label}
                      <InfoTip label={label}>{help}</InfoTip>
                    </span>
                    <span className="block text-xs text-muted">{draft[key] ? "On" : "Off"}</span>
                  </span>
                  <Toggle label={label} on={draft[key]} onChange={(v) => change(key, v)} />
                </label>
              ))}
              {draft.resellingEnabled && (
                <>
                  <label className="block rounded-xl border border-line px-4 py-3">
                    <span className="mb-1 block text-xs font-semibold text-ink-2">Their price</span>
                    <select
                      value={draft.pricingModel}
                      onChange={(e) => change("pricingModel", e.target.value)}
                      aria-label="Pricing model"
                      className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus"
                    >
                      <option value="Per Package — Set a custom agent price on each package">Each package&apos;s agent price</option>
                      <option value="Percentage Discount">A % off the price</option>
                      <option value="Fixed Markup">A fixed amount off</option>
                    </select>
                  </label>
                  {draft.pricingModel === "Percentage Discount" && (
                    <label className="block rounded-xl border border-line px-4 py-3">
                      <span className="mb-1 block text-xs font-semibold text-ink-2">Discount (%)</span>
                      <input type="number" min={0} max={100} value={draft.discountPercent} aria-label="Agent discount" onChange={(e) => change("discountPercent", Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className={`${inputClass} border-line`} />
                    </label>
                  )}
                  {draft.pricingModel === "Fixed Markup" && (
                    <label className="block rounded-xl border border-line px-4 py-3">
                      <span className="mb-1 block text-xs font-semibold text-ink-2">Amount off each voucher</span>
                      <input type="number" min={0} step="0.5" value={draft.fixedMarkup} aria-label="Agent markup" onChange={(e) => change("fixedMarkup", Math.max(0, Number(e.target.value) || 0))} className={`${inputClass} border-line`} />
                    </label>
                  )}
                  <div className="rounded-xl border border-line px-4 py-3">
                    <span className="mb-1 block text-xs font-semibold text-ink-2">Vouchers per purchase</span>
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} value={draft.minQty} aria-label="Fewest vouchers per purchase" onChange={(e) => change("minQty", Math.max(1, Number(e.target.value) || 1))} className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-center text-sm outline-none focus:border-focus" />
                      <span className="text-xs text-muted">to</span>
                      <input type="number" min={1} value={draft.maxQty} aria-label="Most vouchers per purchase" onChange={(e) => change("maxQty", Math.max(1, Number(e.target.value) || 1))} className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-center text-sm outline-none focus:border-focus" />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </Panel>
      )}

      {!isOwner && (
        <Panel title={`Messages to ${agent.name}`} icon={MessageSquare} info="The numbers their sales summaries and your messages go to. Leave a number empty to use their phone.">
          <div className="grid items-end gap-4 py-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-2">SMS number</span>
              <input value={draft.summarySms} onChange={(e) => change("summarySms", e.target.value)} placeholder={agent.phone || "024 000 0000"} aria-label="SMS number for messages" data-testid="summary-sms" className={`${inputClass} border-line`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-2">WhatsApp number</span>
              <input value={draft.summaryWhatsapp} onChange={(e) => change("summaryWhatsapp", e.target.value)} placeholder={draft.summarySms || agent.phone || "024 000 0000"} aria-label="WhatsApp number for messages" data-testid="summary-whatsapp" className={`${inputClass} border-line`} />
            </label>
            <div data-testid="agent-summary-options" className="xl:col-span-2">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                Send them their sales
                <InfoTip label="About sales summaries">
                  Weekly (Monday morning), monthly (the 1st), yearly (1 January), or once on a date you pick (their sales since the last summary, or the 30 days before). It has vouchers sold, sales, their commission and what they still owe. SMS sends by itself; WhatsApp ones wait for you to send with one click.
                </InfoTip>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Choice label="Send sales summary" value={summary} options={SUMMARY_OPTIONS} onChange={(v) => change("salesSummary", v)} />
                {summary === "date" && (
                  <input
                    type="date"
                    value={draft.summaryDate}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => change("summaryDate", e.target.value)}
                    aria-label="Date to send the summary"
                    data-testid="summary-date"
                    className={`h-10 rounded-lg border bg-surface px-3 text-sm outline-none focus:border-focus ${!draft.summaryDate ? "border-red-400" : "border-line"}`}
                  />
                )}
                {errors.summaryDate && <span className="text-xs font-semibold text-red-600">{errors.summaryDate}</span>}
              </div>
            </div>
            {summary !== "off" && (
              <div className="xl:col-span-4">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Send by</span>
                <Choice label="Send by" value={(draft.summaryChannel || "sms") as "sms" | "whatsapp" | "both"} options={[["sms", "SMS"], ["whatsapp", "WhatsApp"], ["both", "Both"]] as const} onChange={(v) => change("summaryChannel", v)} />
              </div>
            )}
          </div>
        </Panel>
      )}

      <Panel title="Alerts to you" icon={Bell} info={`A short note to you when ${agent.name} makes vouchers. Email and SMS alerts aren't sent yet; each one is recorded here instead.`}>
        <div className="grid gap-x-8 py-1 lg:grid-cols-2">
          <div>
            <Row label="When they make vouchers">
              <Toggle label={`Get notifications when ${agent.name} generates vouchers`} on={draft.notifyOnVoucherGeneration} onChange={(v) => change("notifyOnVoucherGeneration", v)} />
            </Row>
            {draft.notifyOnVoucherGeneration && (
              <div data-testid="alert-options">
                <Row label="Send by">
                  <div className="flex items-center gap-4 text-sm text-ink-2">
                    <label className="flex items-center gap-1.5"><input id="notify-email" type="checkbox" checked={draft.notifyByEmail} onChange={(e) => change("notifyByEmail", e.target.checked)} className="accent-focus" /> Email</label>
                    <label className="flex items-center gap-1.5"><input id="notify-sms" type="checkbox" checked={draft.notifyBySms} onChange={(e) => change("notifyBySms", e.target.checked)} className="accent-focus" /> SMS</label>
                  </div>
                </Row>
                {errors.notifyChannels && <p className="pb-2 text-xs font-semibold text-red-600">{errors.notifyChannels}</p>}
                {(draft.notifyByEmail || draft.notifyBySms) && (
                  <div className="grid gap-3 py-3 sm:grid-cols-2">
                    {draft.notifyByEmail && (
                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-ink-2">Email (empty: yours)</span>
                        <input value={draft.notifyEmailOverride} onChange={(e) => change("notifyEmailOverride", e.target.value)} placeholder={branding.supportEmail || "alerts@yourbusiness.com"} aria-label="Alert email override" className={`${inputClass} ${errors.notifyEmailOverride ? "border-red-400" : "border-line"}`} />
                        {errors.notifyEmailOverride && <span className="mt-1 block text-xs font-semibold text-red-600">{errors.notifyEmailOverride}</span>}
                      </label>
                    )}
                    {draft.notifyBySms && (
                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-ink-2">Phone (empty: yours)</span>
                        <input value={draft.notifyPhoneOverride} onChange={(e) => change("notifyPhoneOverride", e.target.value)} placeholder={branding.supportNumber || "024 000 0000"} aria-label="Alert phone override" className={`${inputClass} ${errors.notifyPhoneOverride ? "border-red-400" : "border-line"}`} />
                        {errors.notifyPhoneOverride && <span className="mt-1 block text-xs font-semibold text-red-600">{errors.notifyPhoneOverride}</span>}
                      </label>
                    )}
                  </div>
                )}
                <div className="mb-3 rounded-lg bg-soft px-3 py-2 text-xs text-ink-2" data-testid="alert-destinations">
                  {deliveries.length === 0
                    ? "Pick at least one way to be told."
                    : deliveries.map((d) => (
                        <p key={d.channel}>
                          <span className="font-semibold">{d.channel}</span> → {d.to ? <>{d.to}{!d.usingOverride && <span className="text-faint"> (yours)</span>}</> : <span className="font-semibold text-amber-700">nowhere yet: add one above or in System Settings</span>}
                        </p>
                      ))}
                </div>
              </div>
            )}
          </div>
          <div className="pb-3" data-testid="alert-log">
            <p className="py-3 text-xs font-bold uppercase tracking-wider text-faint">Recent alerts</p>
            {myAlerts.length === 0 ? (
              <p className="text-sm text-faint">None yet.</p>
            ) : (
              <ul className="space-y-2">
                {myAlerts.slice(0, 3).map((entry) => (
                  <li key={entry.id} className="text-sm">
                    <p className="text-ink">{entry.message}</p>
                    <p className="text-xs text-faint">
                      {entry.channel} → {entry.to ?? "no destination"} · {entry.sentAt} · {entry.status === "Logged" ? "recorded, not sent" : "no destination"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Payout notes" icon={StickyNote} info={`Only you and your team see this, never ${agent.name}.`}>
        <textarea value={draft.payoutNotes} onChange={(e) => change("payoutNotes", e.target.value)} rows={2} aria-label="Payout notes" className="my-3 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-focus" />
      </Panel>

      <SaveBar
        dirty={dirty}
        disabled={hasErrors}
        onSave={() => !hasErrors && updateAgentSettings(agent.id, draft)}
        onCancel={() => setDraft(saved)}
        extra={!dirty ? <ApplyToAgentsButton from={agent} what="settings" disabled={dirty} /> : null}
      />

      {!isOwner && <QuickMessage agentId={agent.id} agentName={agent.name} dirty={dirty} onSent={() => setSentCount((n) => n + 1)} />}

      {!isOwner && <SalesSummaryLog key={sentCount} agentId={agent.id} agentName={agent.name} period={saved.salesSummary} />}
    </section>
  );
}

/** Whether the agent can sign in at all (Active vs Suspended). Shown on the Access tab. */
export function AgentSignInRow({ agent }: { agent: AgentProfile }) {
  const { setAgentStatus } = useDashboard();
  const [confirmOff, setConfirmOff] = useState(false);
  const isOwner = agent.isDefault;
  const accessOn = agent.status === "Active";
  const canToggle = !isOwner && agent.status !== "Pending";
  const [now] = useState(() => Date.now());
  const ended = agent.accessType === "Temporary" && !!agent.accessUntilMs && agent.accessUntilMs <= now;
  return (
    <>
      <Row
        testId="access-section"
        label="Can sign in"
        sub={
          isOwner
            ? "The owner can always sign in."
            : agent.status === "Pending"
              ? "Approve their application first."
              : accessOn && ended
                ? `Their temporary access ended, so they can't sign in. Give access again under "Give access".`
              : accessOn
                ? `${agent.name} can sign in to the agent portal.`
                : `${agent.name} can't sign in; they're told to contact you.`
        }
      >
        <Toggle label={`Access for ${agent.name}`} on={accessOn} disabled={!canToggle} onChange={() => (accessOn ? setConfirmOff(true) : setAgentStatus(agent.id, "Active"))} />
      </Row>
      <ConfirmDialog
        open={confirmOff}
        title={`Turn off access for ${agent.name}?`}
        subtitle={agent.name}
        confirmLabel="Yes, turn access off"
        points={[
          `${agent.name} can't sign in to the agent portal any more.`,
          "If they try, they're told to contact admin to reactivate their access.",
          "Their vouchers, sales and collection history are all kept, and you can turn access back on any time.",
        ]}
        onCancel={() => setConfirmOff(false)}
        onConfirm={() => {
          setAgentStatus(agent.id, "Suspended");
          setConfirmOff(false);
        }}
      />
    </>
  );
}

/** Type a short message and send it to the agent by SMS and/or WhatsApp (to the numbers above). */
function QuickMessage({ agentId, agentName, dirty, onSent }: { agentId: string; agentName: string; dirty: boolean; onSent: () => void }) {
  const { showToast } = useDashboard();
  const [text, setText] = useState("");
  const [channel, setChannel] = useState<"none" | "sms" | "whatsapp" | "both">("none");
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    // Always into their dashboard's Messages (and bell); SMS / WhatsApp as well if chosen.
    const r1 = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId, text }) }).catch(() => null);
    let note = r1?.ok ? `Sent to ${agentName}'s dashboard.` : "Could not post it to their dashboard.";
    if (channel !== "none") {
      const r = await fetch("/api/reports/agent-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId, message: text, channel }) }).catch(() => null);
      const body = (await r?.json().catch(() => null)) as { message?: string; summaries?: { channel: string; status: string }[] } | null;
      const sms = body?.summaries?.find((x) => x.channel === "sms");
      note += !r?.ok ? ` ${body?.message ?? "The SMS / WhatsApp could not be sent."}` : sms ? (sms.status === "sent" ? " Texted too." : " The SMS did not go through: check Settings → SMS.") : " WhatsApp is ready below.";
      onSent();
    }
    setBusy(false);
    showToast(note);
    if (r1?.ok) setText("");
  }
  return (
    <Panel
      title={`Send ${agentName} a message`}
      icon={Send}
      info="It shows in their dashboard's Messages and on their bell. Add SMS or WhatsApp to reach their phone too."
      action={<button type="button" onClick={() => window.dispatchEvent(new Event("hp-open-agent-chat"))} className="text-xs font-semibold text-ink hover:underline">Open the chat</button>}
      testId="quick-message"
    >
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 640))} rows={3} placeholder={`Hi ${agentName.split(" ")[0]}, please send this week's sales by Friday.`} aria-label="Message" data-testid="quick-message-text" className="mt-3 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-focus" />
      <div className="flex flex-wrap items-center gap-2 py-3">
        <Choice label="Also send by" value={channel} options={[["none", "Dashboard only"], ["sms", "+ SMS"], ["whatsapp", "+ WhatsApp"], ["both", "+ Both"]] as const} onChange={setChannel} testId="quick-message-channel" />
        <span className="text-xs text-faint">{text.length}/640</span>
        {dirty && <span className="text-xs text-amber-700">Save your changes first if you changed their numbers.</span>}
        <button type="button" disabled={!text.trim() || busy} onClick={() => void send()} data-testid="quick-message-send" className="ml-auto h-9 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40">
          {busy ? "Sending…" : "Send"}
        </button>
      </div>
    </Panel>
  );
}
