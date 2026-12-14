"use client";

// Settings → Alerts: which in-app alerts (the bell in the top bar) fire, for where, and who gets them.
// Rules are saved on the server (state "alertRules"); useAlertsState.ts applies them. Stock alerts are checked
// when vouchers are used up (DashboardContext), "agent made vouchers" when an agent generates a batch.
// Router offline alerts are not here: the server sends those by SMS/email (Settings → Notifications).

import { Bell, Boxes, PackageX, Ticket, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { Toggle } from "./SettingsFormControls";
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

const select = "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus disabled:opacity-50";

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
          offline alerts are texted and emailed instead: set who gets them under Notifications.
        </InfoTip>
      </h3>

      <div className="mt-5 divide-y divide-line">
        {rows.map((rule) => {
          const spec = RULES[rule.type];
          const Icon = spec.icon;
          return (
            <div key={rule.id} data-testid={`alert-${rule.type}`} className={`grid items-center gap-3 py-4 md:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,1fr)] ${rule.enabled ? "" : "opacity-60"}`}>
              <Toggle checked={rule.enabled} onChange={() => updateAlertRule(rule.id, { enabled: !rule.enabled })} />

              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <Icon size={16} className="shrink-0 text-muted" /> {spec.title}
                <InfoTip label={`About: ${spec.title}`}>{spec.tip}</InfoTip>
              </p>

              {spec.scoped ? (
                <select aria-label="Applies to" value={scopeValue(rule)} disabled={!rule.enabled} onChange={(e) => setScope(rule, e.target.value)} className={select}>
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
                <span className="text-sm text-muted">Every package</span>
              )}

              {spec.limit ? (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <input
                    type="number"
                    min={0}
                    aria-label={spec.limit}
                    disabled={!rule.enabled}
                    value={rule.thresholdValue ?? 0}
                    onChange={(e) => updateAlertRule(rule.id, { thresholdValue: Math.max(0, Number(e.target.value) || 0) })}
                    className="h-10 w-20 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus"
                  />
                  left
                </label>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap gap-2">
                <Chip on={rule.notifyAdmin} disabled={!rule.enabled} onClick={() => updateAlertRule(rule.id, { notifyAdmin: !rule.notifyAdmin })}>
                  You
                </Chip>
                {spec.agentCanGet && (
                  <Chip on={rule.notifyAgents} disabled={!rule.enabled} onClick={() => updateAlertRule(rule.id, { notifyAgents: !rule.notifyAgents })}>
                    The agent
                  </Chip>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function Chip({ on, disabled, onClick, children }: { on: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${on ? "bg-primary text-on-primary" : "bg-soft text-muted hover:text-ink"}`}
    >
      {on ? "✓ " : ""}
      {children}
    </button>
  );
}
