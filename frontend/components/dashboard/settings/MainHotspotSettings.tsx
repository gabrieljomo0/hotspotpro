"use client";

// Main hotspot settings: account-wide rules for every router (voucher codes, devices & sessions,
// agents, PPPoE sign-up, tethering). Shown on Settings → Hotspot and on each router's Hotspot tab
// next to that router's own settings. Changes are a draft until Save; Discard puts them back.
// Settings tagged "Live on routers" reach every router on its next check-in (~10 seconds).

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Copy, KeyRound, RotateCcw, Save, ShieldAlert, Smartphone, Ticket, UserPlus, Users } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import type { HotspotPolicySettings } from "../shared/types";
import { Toggle } from "./SettingsFormControls";

type SectionId = "vouchers" | "devices" | "agents" | "pppoe" | "tethering";

const SECTIONS: { id: SectionId; label: string; icon: ReactNode; blurb: string }[] = [
  { id: "vouchers", label: "Voucher codes", icon: <Ticket size={16} />, blurb: "How new codes look" },
  { id: "devices", label: "Devices & sessions", icon: <Smartphone size={16} />, blurb: "Reconnect and clean-up" },
  { id: "agents", label: "Agents", icon: <Users size={16} />, blurb: "Portal and reselling" },
  { id: "pppoe", label: "PPPoE sign-up", icon: <UserPlus size={16} />, blurb: "Online registration" },
  { id: "tethering", label: "Tethering", icon: <ShieldAlert size={16} />, blurb: "Connection sharing" },
];

const select = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-focus sm:w-64";
const input = select;

function LiveTag() {
  return (
    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
      Live on routers
    </span>
  );
}

/** One setting: what it is on the left, the control on the right. */
function Row({ title, help, live, children }: { title: string; help: string; live?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line-soft py-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 sm:max-w-md">
        <p className="flex flex-wrap items-center gap-1 text-sm font-semibold text-ink">
          {title}
          <InfoTip label={`About ${title}`}>{help}</InfoTip>
          {live && <LiveTag />}
        </p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function MainHotspotSettings({ compact = false }: { compact?: boolean }) {
  const { hotspotPolicySettings, updateHotspotPolicySettings, showToast } = useDashboard();
  const [form, setForm] = useState<HotspotPolicySettings>(hotspotPolicySettings);
  const [saved, setSaved] = useState<HotspotPolicySettings>(hotspotPolicySettings);
  const [section, setSection] = useState<SectionId>("vouchers");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setOrigin(window.location.origin), 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Saved settings arrive just after the first render (and when another screen saves them).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSaved(hotspotPolicySettings);
      setForm((current) => (JSON.stringify(current) === JSON.stringify(saved) ? hotspotPolicySettings : current));
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotspotPolicySettings]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  function set<K extends keyof HotspotPolicySettings>(key: K, value: HotspotPolicySettings[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function save() {
    updateHotspotPolicySettings(form);
    setSaved(form);
    showToast("Main hotspot settings saved. Routers pick up the router settings within ~10 seconds.");
  }

  const portalUrl = `${origin}/agent-portal`;

  return (
    <div data-testid="main-hotspot-settings" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft bg-gradient-to-r from-[#fafafa] to-white px-5 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary">
          <KeyRound size={18} />
        </div>
        <div>
          <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
            Main hotspot settings
            <InfoTip>One set of rules for every router and site on this account.</InfoTip>
          </h3>
        </div>
      </div>

      <div className={`grid ${compact ? "md:grid-cols-[200px_1fr]" : "md:grid-cols-[230px_1fr]"}`}>
        {/* Section rail */}
        <nav className="flex gap-1 overflow-x-auto border-b border-line-soft p-3 md:flex-col md:border-b-0 md:border-r" aria-label="Hotspot setting sections">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              data-testid={`main-hotspot-tab-${s.id}`}
              className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                section === s.id ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"
              }`}
            >
              {s.icon}
              <span>
                <span className="block text-sm font-semibold">{s.label}</span>
                <span className={`hidden text-[11px] md:block ${section === s.id ? "text-white/70" : "text-faint"}`}>{s.blurb}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="p-5">
          {section === "vouchers" && (
            <div>
              <Row title="Printed voucher length" help="Starting length on Create Vouchers. You can still change it per batch.">
                <select className={select} value={form.printedVoucherDefaultLength} onChange={(e) => set("printedVoucherDefaultLength", Number(e.target.value))}>
                  {[4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>{n} characters</option>
                  ))}
                </select>
              </Row>
              <Row title="Printed voucher characters" help="Starting character set on Create Vouchers.">
                <select className={select} value={form.printedVoucherDefaultFormat} onChange={(e) => set("printedVoucherDefaultFormat", e.target.value as HotspotPolicySettings["printedVoucherDefaultFormat"])}>
                  <option>Alphanumeric (A-Z, 0-9)</option>
                  <option>Numeric (0-9)</option>
                  <option>Letters (A-Z)</option>
                </select>
              </Row>
              <Row title="Code prefix" help="Optional single letter put in front of every new code (A → A3K7N).">
                <input className={input} value={form.voucherCodePrefix} placeholder="None" onChange={(e) => set("voucherCodePrefix", e.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase())} />
              </Row>
              <Row title="Mobile-money voucher length" help="Codes made when a customer pays on the portal. At least 8 characters." live>
                <select className={select} value={Math.max(8, form.mobileMoneyVoucherCodeLength)} onChange={(e) => set("mobileMoneyVoucherCodeLength", Number(e.target.value))}>
                  {[8, 10, 12, 14, 16].map((n) => (
                    <option key={n} value={n}>{n} characters</option>
                  ))}
                </select>
              </Row>
              <Row title="Voucher screen" help="Which Generate Vouchers screen your team uses. Printed batches stay reprintable either way.">
                <select className={select} value={form.voucherGenerationStyle} onChange={(e) => set("voucherGenerationStyle", e.target.value as HotspotPolicySettings["voucherGenerationStyle"])}>
                  <option>Voucher Studio (new)</option>
                  <option>Classic</option>
                </select>
              </Row>
              <Row title="Customer ID prefix" help="Letters in front of each customer's ID on the Users list and customer page (HS → HS-482913).">
                <input className={input} value={form.customerIdPrefix} onChange={(e) => set("customerIdPrefix", e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6))} />
              </Row>
            </div>
          )}

          {section === "devices" && (
            <div>
              <Row title="Remember devices for" help="A phone that leaves and comes back within this time is logged in again by itself, while its voucher is still valid." live>
                <select className={select} value={form.deviceRememberDurationDays} onChange={(e) => set("deviceRememberDurationDays", Number(e.target.value))}>
                  {[7, 14, 30, 60, 90].map((n) => (
                    <option key={n} value={n}>{n} days{n === 30 ? " (recommended)" : ""}</option>
                  ))}
                </select>
              </Row>
              <Row title="Reconnect method" help="MAC cookie keeps every customer under the hotspot (visible in Active, time and data counted). IP binding is not available with vouchers: it skips the hotspot, so time and data could not be counted.">
                <select className={select} value="MAC-Cookie (Recommended)" onChange={() => set("autoReconnectMethod", "MAC-Cookie (Recommended)")}>
                  <option>MAC-Cookie (Recommended)</option>
                  <option disabled>IP Binding (not available with vouchers)</option>
                </select>
              </Row>
              <Row title="Prune inactive users after" help="Starting value for each router's Clean-up → Prune inactive users (users who logged in once and never came back).">
                <select className={select} value={form.pruneInactiveUsersAfterDays} onChange={(e) => set("pruneInactiveUsersAfterDays", Number(e.target.value))}>
                  {[3, 7, 14, 30, 60, 90].map((n) => (
                    <option key={n} value={n}>{n} days</option>
                  ))}
                </select>
              </Row>
              <div className="mt-2 rounded-xl bg-soft-2 p-3 text-xs text-ink-2">
                Always on every router: a phone silent for <b>3 minutes</b> (screen off) or out of range for <b>20 minutes</b> is signed out and logged
                straight back in when it returns. A finished voucher brings the login page up by itself.
              </div>
            </div>
          )}

          {section === "agents" && (
            <div>
              <Row title="Agent portal" help="Agents with access can log in to see their sales and vouchers.">
                <Toggle checked={form.agentPortalEnabled} onChange={() => set("agentPortalEnabled", !form.agentPortalEnabled)} />
              </Row>
              <Row title="Agents can see voucher codes" help="Off hides the codes in the agent portal (agents still see counts and sales).">
                <Toggle checked={form.allowAgentsToViewVoucherCodes} onChange={() => set("allowAgentsToViewVoucherCodes", !form.allowAgentsToViewVoucherCodes)} />
              </Row>
              <Row title="Agent portal link" help="Share it with your agents.">
                <div className="flex w-full items-center overflow-hidden rounded-lg border border-line-strong sm:w-80">
                  <span className="flex-1 truncate px-3 py-2 font-mono text-xs text-ink-2">{portalUrl}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(portalUrl);
                      showToast("Agent portal link copied.");
                    }}
                    className="inline-flex items-center gap-1 border-l border-line-strong px-3 py-2 text-xs font-bold text-ink hover:bg-soft"
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
              </Row>
              <Row title="Agent voucher reselling" help="Agents get a Buy Vouchers page and pay with mobile money.">
                <Toggle checked={form.agentResellingEnabled} onChange={() => set("agentResellingEnabled", !form.agentResellingEnabled)} />
              </Row>
              {form.agentResellingEnabled && (
                <div className="ml-0 space-y-0 rounded-xl border border-line-soft px-4 pt-4 sm:ml-6">
                  <Row title="Pricing model" help="How an agent's price is worked out.">
                    <select className={select} value={form.agentPricingModel} onChange={(e) => set("agentPricingModel", e.target.value as HotspotPolicySettings["agentPricingModel"])}>
                      <option>Per Package — Set a custom agent price on each package</option>
                      <option>Percentage Discount</option>
                      <option>Fixed Markup</option>
                    </select>
                  </Row>
                  {form.agentPricingModel.startsWith("Per Package") && (
                    <p className="-mt-1 mb-3 text-xs text-muted">Agents pay each package&apos;s <b>Agent price</b> (set on the package). Packages without one are charged at the normal price.</p>
                  )}
                  {form.agentPricingModel === "Percentage Discount" && (
                    <Row title="Agent discount" help="Agents pay the normal price less this percentage.">
                      <div className="flex items-center gap-2">
                        <input data-testid="agent-discount" type="number" min={0} max={100} className="h-10 w-24 rounded-lg border border-line-strong px-2 text-center text-sm" value={form.agentDiscountPercent ?? 10} onChange={(e) => set("agentDiscountPercent", Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
                        <span className="text-xs text-muted">% off · e.g. a 5.00 package costs the agent {(5 * (1 - (form.agentDiscountPercent ?? 10) / 100)).toFixed(2)}</span>
                      </div>
                    </Row>
                  )}
                  {form.agentPricingModel === "Fixed Markup" && (
                    <Row title="Agent markup per voucher" help="The amount an agent keeps on each voucher: they pay the normal price less this.">
                      <div className="flex items-center gap-2">
                        <input data-testid="agent-markup" type="number" min={0} step="0.5" className="h-10 w-24 rounded-lg border border-line-strong px-2 text-center text-sm" value={form.agentFixedMarkup ?? 1} onChange={(e) => set("agentFixedMarkup", Math.max(0, Number(e.target.value) || 0))} />
                        <span className="text-xs text-muted">off each voucher · e.g. a 5.00 package costs the agent {Math.max(0, 5 - (form.agentFixedMarkup ?? 1)).toFixed(2)}</span>
                      </div>
                    </Row>
                  )}
                  <Row title="Vouchers per purchase" help="Smallest and largest number an agent can buy at once.">
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} className="h-10 w-24 rounded-lg border border-line-strong px-2 text-center text-sm" value={form.voucherMinQuantity} onChange={(e) => set("voucherMinQuantity", Math.max(1, Number(e.target.value) || 1))} />
                      <span className="text-xs text-muted">to</span>
                      <input type="number" min={1} className="h-10 w-24 rounded-lg border border-line-strong px-2 text-center text-sm" value={form.voucherMaxQuantity} onChange={(e) => set("voucherMaxQuantity", Math.max(1, Number(e.target.value) || 1))} />
                    </div>
                  </Row>
                  <Row title="Sell vouchers by SMS" help="Agents get a Send by SMS button on their vouchers. It texts the code to the customer through Settings → SMS.">
                    <Toggle checked={form.smsVoucherSalesEnabled} onChange={() => set("smsVoucherSalesEnabled", !form.smsVoucherSalesEnabled)} />
                  </Row>
                </div>
              )}
            </div>
          )}

          {section === "pppoe" && (
            <div>
              <Row title="Online PPPoE registration" help="A public page where new customers apply for PPPoE service. You review and activate each one.">
                <Toggle checked={form.pppoeSelfRegistrationEnabled} onChange={() => set("pppoeSelfRegistrationEnabled", !form.pppoeSelfRegistrationEnabled)} />
              </Row>
              {form.pppoeSelfRegistrationEnabled && (
                <p className="mt-2 rounded-xl bg-soft-2 p-3 text-xs text-ink-2">
                  The page is at <code className="rounded bg-surface px-1">{origin}/pppoe/register</code>.
                </p>
              )}
            </div>
          )}

          {section === "tethering" && (
            <div>
              <Row title="Tethering protection" help="Stops a customer from sharing their hotspot connection with other devices through their phone's own hotspot." live>
                <Toggle checked={form.tetheringProtectionEnabled} onChange={() => set("tetheringProtectionEnabled", !form.tetheringProtectionEnabled)} />
              </Row>
              {form.tetheringProtectionEnabled && (
                <Row title="When sharing is detected" help="Block: shared devices get no internet. Log only: the router notes it (log entries 'hp-tether') but allows it." live>
                  <select className={select} value={form.tetheringAction} onChange={(e) => set("tetheringAction", e.target.value as HotspotPolicySettings["tetheringAction"])}>
                    <option>Block Connection</option>
                    <option>Log Only</option>
                  </select>
                </Row>
              )}
            </div>
          )}
        </div>
      </div>

      {dirty && (
        <div data-testid="main-hotspot-savebar" className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-focus bg-primary px-5 py-3 text-on-primary">
          <p className="text-sm">You have unsaved changes to the main hotspot settings.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setForm(saved)} data-testid="main-hotspot-discard" className="inline-flex items-center gap-1.5 rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10">
              <RotateCcw size={14} /> Discard
            </button>
            <button type="button" onClick={save} data-testid="main-hotspot-save" className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-4 py-2 text-sm font-bold text-ink hover:bg-soft">
              <Save size={14} /> Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
