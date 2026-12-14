"use client";

// Main hotspot settings: account-wide rules for every router (voucher codes, devices & sessions,
// agents, PPPoE sign-up, tethering). Shown on Settings → Hotspot and on each router's Hotspot tab
// next to that router's own settings. Changes are a draft until Save; Discard puts them back.
// Settings tagged "Live on routers" reach every router on its next check-in (~10 seconds).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CommissionSettingsPanel } from "./CommissionSettingsPanel";
import { Copy, RotateCcw, Save, ShieldAlert, Smartphone, Star, Ticket, Trash2, UserPlus, Users } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import type { HotspotPolicySettings } from "../shared/types";
import { InfoTip } from "../shared/InfoTip";
import { Toggle } from "./SettingsFormControls";
import { LoyaltySettingsPanel } from "./LoyaltySettingsPanel";
import { VoucherCleanupSettingsPanel } from "./VoucherCleanupSettingsPanel";

export type SectionId = "vouchers" | "devices" | "agents" | "pppoe" | "tethering" | "loyalty" | "cleanup";

const SECTIONS: { id: SectionId; label: string; icon: ReactNode; blurb: string }[] = [
  { id: "vouchers", label: "Voucher codes", icon: <Ticket size={16} />, blurb: "How new codes look" },
  { id: "devices", label: "Devices & sessions", icon: <Smartphone size={16} />, blurb: "Reconnect and clean-up" },
  { id: "agents", label: "Agents", icon: <Users size={16} />, blurb: "Portal and reselling" },
  { id: "pppoe", label: "PPPoE sign-up", icon: <UserPlus size={16} />, blurb: "Online registration" },
  { id: "tethering", label: "Tethering", icon: <ShieldAlert size={16} />, blurb: "Connection sharing" },
  // These two have their own form and Save button.
  { id: "loyalty", label: "Loyalty", icon: <Star size={16} />, blurb: "Rewards for returning customers" },
  { id: "cleanup", label: "Voucher cleanup", icon: <Trash2 size={16} />, blurb: "Clearing out old vouchers" },
];

const select = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-focus sm:w-64";
const input = select;

function LiveTag() {
  return (
    <span title="Reaches every router on its next check-in (about 10 seconds)" className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ background: "#16a34a1a", color: "#15803d" }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: "#16a34a" }} />
      Live
    </span>
  );
}

/** One setting: name and (i) on the left, the control on the right. */
function Row({ title, help, live, children }: { title: string; help: ReactNode; live?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line-soft py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink">
        {title}
        <InfoTip label={`About ${title}`}>{help}</InfoTip>
        {live && <LiveTag />}
      </p>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/**
 * The shared rules, on the Routers page ("Settings for all routers"). The Agents section is the
 * business-wide portal & reselling; an agent's own rules (their page -> Settings) take its place for them.
 */
export function MainHotspotSettings({ only, title = "Main hotspot settings", about, start }: { only?: SectionId[]; title?: string; about?: string; start?: SectionId }) {
  const sections = only ? SECTIONS.filter((s) => only.includes(s.id)) : SECTIONS;
  const { hotspotPolicySettings, updateHotspotPolicySettings, showToast } = useDashboard();
  const [form, setForm] = useState<HotspotPolicySettings>(hotspotPolicySettings);
  const [saved, setSaved] = useState<HotspotPolicySettings>(hotspotPolicySettings);
  const [section, setSection] = useState<SectionId>(start && sections.some((x) => x.id === start) ? start : sections[0]?.id ?? "vouchers");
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
    showToast(`${title} saved. Routers pick up router settings within about 10 seconds.`);
  }

  const portalUrl = `${origin}/agent-portal`;

  return (
    <div data-testid="main-hotspot-settings" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-1.5 px-5 pt-4">
        <h3 className="text-base font-bold text-ink">{title}</h3>
        <InfoTip label={`About ${title.toLowerCase()}`}>
          {about ?? "One set of rules for every router and site on this account. Settings marked Live reach every router on its next check-in (about 10 seconds)."}
        </InfoTip>
      </div>

      <div>
        {/* Section tabs across the top */}
        <nav className={`mt-3 flex gap-1 overflow-x-auto border-b border-line px-3 ${sections.length < 2 ? "hidden" : ""}`} role="tablist" aria-label="Hotspot setting sections">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={section === s.id}
              onClick={() => setSection(s.id)}
              title={s.blurb}
              data-testid={`main-hotspot-tab-${s.id}`}
              className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                section === s.id ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {s.icon}
              {s.label}
            </button>
          ))}
        </nav>

        <div className="px-5 py-3">
          <p className="flex items-center gap-1.5 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-faint">
            {SECTIONS.find((x) => x.id === section)?.blurb}
            {section === "devices" && (
              <InfoTip label="Always on every router">
                Always on every router: a phone silent for 3 minutes (screen off) or out of range for 20 minutes is signed out and logged straight back in when it returns. A finished voucher brings the login page up by itself.
              </InfoTip>
            )}
          </p>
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
                <div className="mb-2 rounded-xl bg-soft-2 px-4 sm:ml-4">
                  <Row
                    title="Pricing model"
                    help={
                      form.agentPricingModel.startsWith("Per Package")
                        ? "How an agent's price is worked out. Per package: agents pay each package's Agent price (set on the package). Packages without one are charged at the normal price."
                        : "How an agent's price is worked out."
                    }
                  >
                    <select className={select} value={form.agentPricingModel} onChange={(e) => set("agentPricingModel", e.target.value as HotspotPolicySettings["agentPricingModel"])}>
                      <option>Per Package — Set a custom agent price on each package</option>
                      <option>Percentage Discount</option>
                      <option>Fixed Markup</option>
                    </select>
                  </Row>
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
              <CommissionSettingsPanel />
            </div>
          )}

          {section === "pppoe" && (
            <div>
              <Row title="Online PPPoE registration" help="A public page where new customers apply for PPPoE service. You review and activate each one.">
                <Toggle checked={form.pppoeSelfRegistrationEnabled} onChange={() => set("pppoeSelfRegistrationEnabled", !form.pppoeSelfRegistrationEnabled)} />
              </Row>
              {form.pppoeSelfRegistrationEnabled && (
                <Row title="Registration page" help="Share this link with customers who want PPPoE service.">
                  <code className="rounded-lg bg-soft-2 px-3 py-2 font-mono text-xs text-ink-2">{origin}/pppoe/register</code>
                </Row>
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
          {section === "loyalty" && (
            <div className="pb-3 pt-2">
              <LoyaltySettingsPanel />
            </div>
          )}
          {section === "cleanup" && (
            <div className="pb-3 pt-2">
              <VoucherCleanupSettingsPanel />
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
