"use client";

// Settings → Alerts: which in-app alerts (the bell in the top bar) fire, for where, and who gets them.
// Rules are saved on the server (state "alertRules"); useAlertsState.ts applies them. Stock alerts are checked
// when vouchers are used up (DashboardContext), "agent made vouchers" when an agent generates a batch.
// Router offline alerts are not here: the server texts/emails those ("When a router goes off" on the same tab).

import { Bell, Boxes, PackageX, Ticket, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import type { AlertRule, AlertRuleType } from "../shared/types";

type Spec = { title: string; tip: string; icon: LucideIcon; limit?: string; scoped?: boolean; agentCanGet?: boolean };

const RULES: Record<AlertRuleType, Spec> = {
  voucherGenerated: {
    title: "An agent makes vouchers",
    tip: "When an agent generates a batch of vouchers. Limit it to one site or router to only hear about the agents working there.",
    icon: Ticket,
    scoped: true,
  },
  agentStockLow: {
    title: "An agent is running out",
    tip: "When an agent's unsold vouchers drop to this number as they sell. The agent can get it too, in their own portal.",
    icon: UserRound,
    limit: "vouchers left",
    scoped: true,
    agentCanGet: true,
  },
  voucherStockLow: {
    title: "A package is running low",
    tip: "When the unsold vouchers of one package drop to this number as customers use them.",
    icon: Boxes,
    limit: "vouchers left",
  },
  voucherStockEmpty: {
    title: "A package is sold out",
    tip: "When the last unsold voucher of a package is used.",
    icon: PackageX,
  },
};
const ORDER: AlertRuleType[] = ["voucherGenerated", "agentStockLow", "voucherStockLow", "voucherStockEmpty"];

const select = "h-10 w-full min-w-[170px] rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus disabled:opacity-50";

export function AlertsSettingsPanel() {
  const { alertRules, updateAlertRule, businessLocations, routers } = useDashboard();

  const scopeValue = (r: AlertRule) => (r.scopeType === "all" ? "all" : `${r.scopeType}:${r.scopeId}`);
  function setScope(rule: AlertRule, value: string) {
    if (value === "all") return updateAlertRule(rule.id, { scopeType: "all", scopeId: null });
    const [type, ...rest] = value.split(":");
    updateAlertRule(rule.id, { scopeType: type as AlertRule["scopeType"], scopeId: rest.join(":") });
  }

  const rows = ORDER.map((type) => alertRules.find((r) => r.type === type && r.scopeType === "all") ?? alertRules.find((r) => r.type === type)).filter(
    (r): r is AlertRule => !!r,
  );

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="alerts-panel">
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <Bell size={18} /> Alerts in the bell
        <InfoTip label="About these alerts">
          These show in the bell at the top of your dashboard (and of an agent&apos;s portal when the agent gets them). They are not texted. Router
          offline alerts are texted and emailed instead: set who gets them under &ldquo;When a router goes off&rdquo; above.
        </InfoTip>
      </h3>

      <div className="mt-5 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="bg-soft-2 text-left text-xs font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-3">Alert</th>
              <th className="px-3 py-3">Alert is</th>
              <th className="px-3 py-3">For</th>
              <th className="px-3 py-3">Warn when</th>
              <th className="px-3 py-3">You see it</th>
              <th className="px-3 py-3">Agent sees it</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((rule) => {
              const spec = RULES[rule.type];
              const Icon = spec.icon;
              const off = !rule.enabled;
              return (
                <tr key={rule.id} data-testid={`alert-${rule.type}`} className="align-middle">
                  <td className="px-3 py-3.5">
                    <p className="flex items-center gap-2 whitespace-nowrap font-bold text-ink">
                      <Icon size={16} className="shrink-0 text-muted" /> {spec.title}
                      <InfoTip label={`About: ${spec.title}`}>{spec.tip}</InfoTip>
                    </p>
                  </td>
                  <td className="px-3 py-3.5">
                    <Switch label={`${spec.title}: alert on or off`} on={rule.enabled} onChange={() => updateAlertRule(rule.id, { enabled: !rule.enabled })} />
                  </td>
                  <td className={`px-3 py-3.5 ${off ? "opacity-50" : ""}`}>
                    {spec.scoped ? (
                      <select aria-label={`${spec.title}: for`} value={scopeValue(rule)} disabled={off} onChange={(e) => setScope(rule, e.target.value)} className={select}>
                        <option value="all">Every site and router</option>
                        {businessLocations.length > 0 && (
                          <optgroup label="One site">
                            {businessLocations.map((b) => (
                              <option key={b.id} value={`business:${b.id}`}>
                                {b.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {routers.length > 0 && (
                          <optgroup label="One router">
                            {routers.map((r) => (
                              <option key={r.ip} value={`router:${r.ip}`}>
                                {r.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    ) : (
                      <span className="text-muted">Every package</span>
                    )}
                  </td>
                  <td className={`px-3 py-3.5 ${off ? "opacity-50" : ""}`}>
                    {spec.limit ? (
                      <label className="flex items-center gap-2 text-muted">
                        <input
                          type="number"
                          min={0}
                          aria-label={`${spec.title}: ${spec.limit}`}
                          disabled={off}
                          value={rule.thresholdValue ?? 0}
                          onChange={(e) => updateAlertRule(rule.id, { thresholdValue: Math.max(0, Number(e.target.value) || 0) })}
                          className="h-10 w-20 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus"
                        />
                        <span className="whitespace-nowrap">or fewer left</span>
                      </label>
                    ) : (
                      <span className="text-muted">{rule.type === "voucherStockEmpty" ? "None left" : "Each time"}</span>
                    )}
                  </td>
                  <td className="px-3 py-3.5">
                    <Switch label={`${spec.title}: you see it`} on={rule.notifyAdmin} disabled={off} onChange={() => updateAlertRule(rule.id, { notifyAdmin: !rule.notifyAdmin })} />
                  </td>
                  <td className="px-3 py-3.5">
                    {spec.agentCanGet ? (
                      <Switch label={`${spec.title}: agent sees it`} on={rule.notifyAgents} disabled={off} onChange={() => updateAlertRule(rule.id, { notifyAgents: !rule.notifyAgents })} />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
}

/** A switch with its state written next to it, so it is clear what is on. */
function Switch({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-line"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      <span className={`w-8 text-left text-sm font-semibold ${on ? "text-emerald-700" : "text-muted"}`}>{on ? "On" : "Off"}</span>
    </button>
  );
}
