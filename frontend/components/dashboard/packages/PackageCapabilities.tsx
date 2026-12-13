"use client";

// "Advanced features" of the package form: a grid of small tiles, one per
// feature. Each tile has an icon, a name, an (i) with the explanation and an
// on/off switch; a tile that needs more settings opens them inside itself
// when switched on. Every feature writes to the same PackageInput keys as before.

import type { ReactNode } from "react";
import { Zap, CalendarClock, Cable, Wifi, Users, Gauge, Trash2 } from "lucide-react";

import { sym } from "@/components/dashboard/shared/currency";
import { InfoTip } from "../shared/InfoTip";
import type { PackageInput, AgentProfile } from "../shared/types";
import { defaultPruneDays } from "./prune";
import { StepDot } from "./formBits";

type UpdateField = <K extends keyof PackageInput>(key: K, value: PackageInput[K]) => void;

const inputClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

function Tile({
  icon: Icon,
  name,
  info,
  on,
  onToggle,
  testId,
  children,
}: {
  icon: typeof Zap;
  name: string;
  info: ReactNode;
  on: boolean;
  onToggle: () => void;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-testid={testId}
      className={`rounded-xl border p-3 transition ${on ? "border-focus bg-tint" : "border-line bg-surface"} ${children && on ? "sm:col-span-2" : ""}`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${on ? "bg-primary text-on-primary" : "bg-soft text-muted"}`}
        >
          <Icon size={17} />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1">
          <span className="truncate text-sm font-bold text-ink">{name}</span>
          <InfoTip label={`About ${name.toLowerCase()}`}>{info}</InfoTip>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={name}
          onClick={onToggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#16a34a]" : "bg-line"}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`}
          />
        </button>
      </div>
      {on && children && <div className="mt-3 border-t border-line-soft pt-3">{children}</div>}
    </div>
  );
}

export function PackageCapabilities({
  form,
  update,
  actingAgent,
  step,
}: {
  form: PackageInput;
  update: UpdateField;
  // Only passed from the agent portal -- caps "Agent price" against
  // their resale markup limit and gates who can even touch the field.
  actingAgent?: AgentProfile;
  step?: number;
}) {
  const isAgentContext = !!actingAgent;
  const canSetOwnPrice = !isAgentContext || actingAgent!.permissions["packages.setOwnPricing"] === "Allowed";
  const cap = isAgentContext ? actingAgent!.maxResaleMarkupPercent : null;
  const basePrice = Number(form.price.replace(/[^0-9.]/g, "")) || 0;
  const capAmount = cap !== null ? Math.round(basePrice * (1 + cap / 100) * 100) / 100 : null;
  const enteredPrice = Number(form.agentPrice);
  const overCap = capAmount !== null && form.agentPrice.trim() !== "" && !Number.isNaN(enteredPrice) && enteredPrice > capAmount;

  const onCount = [
    form.burstEnabled,
    form.scheduleEnabled,
    form.pppoeEnabled,
    form.hotspotEnabled,
    form.agentResellingEnabled,
    form.throttleEnabled,
    form.pruneEnabled === true,
  ].filter(Boolean).length;

  return (
    <section data-testid="package-advanced" className="rounded-2xl border border-line bg-surface p-4 md:p-5">
      <div className="mb-4 flex items-center gap-2.5">
        {step !== undefined && <StepDot step={step} must={false} />}
        <h3 className="text-base font-bold text-ink">Advanced features</h3>
        <InfoTip label="About advanced features">Optional extras. Switch on what you need; tap the (i) on a tile to see what it does.</InfoTip>
        <span className="ml-auto whitespace-nowrap rounded-full bg-tint px-2.5 py-0.5 text-[11px] font-bold text-ink-2">{onCount} on</span>
        <span className="whitespace-nowrap rounded-full bg-soft px-2.5 py-0.5 text-[11px] font-bold text-muted">Optional</span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <Tile
          icon={Wifi}
          name="Hotspot"
          testId="feature-hotspot"
          info="Sell this package on the WiFi login page (captive portal)."
          on={form.hotspotEnabled}
          onToggle={() => update("hotspotEnabled", !form.hotspotEnabled)}
        />
        <Tile
          icon={Cable}
          name="PPPoE"
          testId="feature-pppoe"
          info="Make this package available to PPPoE subscription customers."
          on={form.pppoeEnabled}
          onToggle={() => update("pppoeEnabled", !form.pppoeEnabled)}
        />
        <Tile
          icon={Zap}
          name="Burst"
          testId="feature-burst"
          info="Let the speed go above the limit for a short time (router burst), so pages open faster."
          on={form.burstEnabled}
          onToggle={() => update("burstEnabled", !form.burstEnabled)}
        />
        <Tile
          icon={CalendarClock}
          name="Schedule"
          testId="feature-schedule"
          info="Make this package available only during set times."
          on={form.scheduleEnabled}
          onToggle={() => update("scheduleEnabled", !form.scheduleEnabled)}
        />

        <Tile
          icon={Gauge}
          name="Slow down"
          testId="feature-throttle"
          info='Once a user reaches the data amount you set, slow them down instead of stopping their internet. E.g. "at 5 GB, 1 Mbps". Applies to every voucher from this package. Off: the data limit cuts them off.'
          on={form.throttleEnabled}
          onToggle={() => update("throttleEnabled", !form.throttleEnabled)}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-2">Slow down at</span>
              <input
                type="number"
                min={0}
                value={form.throttleAtValue ?? ""}
                onChange={(event) => update("throttleAtValue", event.target.value === "" ? null : Number(event.target.value))}
                placeholder="e.g. 5"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-2">Unit</span>
              <select
                value={form.throttleAtUnit}
                onChange={(event) => update("throttleAtUnit", event.target.value as "MB" | "GB")}
                className={inputClass}
              >
                <option value="MB">MB</option>
                <option value="GB">GB</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-2">Slow speed (Mbps)</span>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={form.throttleSpeedMbps}
                onChange={(event) => update("throttleSpeedMbps", Number(event.target.value))}
                className={inputClass}
              />
            </label>
          </div>
        </Tile>

        <Tile
          icon={Trash2}
          name="Prune vouchers"
          testId="package-prune"
          info="A second check behind the router. When a voucher has used its days or data, or the prune period has passed since its first login, the user is signed out and the voucher goes to the Trash (restorable for 7 days). New vouchers on this package start with this setting."
          on={form.pruneEnabled === true}
          onToggle={() => update("pruneEnabled", !(form.pruneEnabled === true))}
        >
          <label className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
            Prune
            <input
              type="number"
              min={1}
              max={3650}
              data-testid="package-prune-days"
              value={form.pruneAfterDays ?? defaultPruneDays(form)}
              onChange={(event) => update("pruneAfterDays", Math.max(1, Math.min(3650, Math.floor(Number(event.target.value) || 1))))}
              className="h-10 w-20 rounded-lg border border-line bg-surface px-2 text-center text-sm outline-none focus:border-focus"
            />
            days after the first login
            <InfoTip label="About the prune period">
              Matches the package length ({defaultPruneDays(form)} day{defaultPruneDays(form) === 1 ? "" : "s"}) unless you change it.
            </InfoTip>
          </label>
        </Tile>

        <Tile
          icon={Users}
          name="Agent reselling"
          testId="feature-agent-reselling"
          info="Let agents pre-buy vouchers for this package from the agent portal."
          on={form.agentResellingEnabled}
          onToggle={() => update("agentResellingEnabled", !form.agentResellingEnabled)}
        >
          {isAgentContext && !canSetOwnPrice ? (
            <p className="text-xs text-muted">
              Setting your own agent price isn&apos;t allowed yet. Ask your admin for the &quot;Set their own resale price / markup&quot;
              permission.
            </p>
          ) : (
            <label className="block max-w-xs">
              <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink-2">
                Agent price
                <InfoTip label="About agent price">
                  {capAmount !== null
                    ? `Your price for this package. Capped at ${sym()} ${capAmount.toFixed(2)} (${cap}% above the base price).`
                    : "A custom price for agents. Leave empty to use the pricing from hotspot settings."}
                </InfoTip>
              </span>
              <div className={`flex overflow-hidden rounded-lg border focus-within:border-focus ${overCap ? "border-red-400" : "border-line"}`}>
                <span className="flex items-center bg-soft px-3 text-xs font-semibold text-muted">{sym()}</span>
                <input
                  value={form.agentPrice}
                  onChange={(event) => update("agentPrice", event.target.value)}
                  placeholder="Optional"
                  className="h-10 w-full bg-surface px-3 text-sm outline-none"
                />
              </div>
              {overCap && (
                <span className="mt-1 block text-xs font-semibold text-red-600">
                  Above your {cap}% limit. The most you can charge is {sym()} {capAmount!.toFixed(2)}.
                </span>
              )}
            </label>
          )}
        </Tile>
      </div>
    </section>
  );
}
