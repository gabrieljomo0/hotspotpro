"use client";

// Where a batch of vouchers gets its limits from:
//  - Package: everything (time, data, speed, devices, how time counts) comes from an existing package.
//  - Custom:  the owner sets it all here. The settings are saved as a Hidden package (not sold on the
//             WiFi login page) so the router and the cloud login treat these vouchers like any other.

import { DEFAULT_FORM } from "../packages/PackageForm";
import type { Package, PackageDurationUnit, PackageInput, VoucherCountFrom, VoucherLimitBy } from "../shared/types";
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, RefreshCw, Smartphone, Users } from "lucide-react";
import { durationLabel, endsBy } from "../packages/duration";
import { HoverNote } from "../packages/formBits";
import { datedBatchName } from "./batchName";
import { FREE_VOUCHER_MAX } from "./voucherQuantity";

export { FREE_VOUCHER_MAX, capFreeQuantity, freeTrialRemaining, isFreePackage } from "./voucherQuantity";

export type VoucherSourceMode = "package" | "custom";

const STANDARD_MBPS_DEFAULT = 10;

export type CustomLimits = {
  limitBy: VoucherLimitBy;
  countFrom: VoucherCountFrom;
  durationValue: number;
  durationUnit: PackageDurationUnit;
  dataValue: number | null;
  dataUnit: "MB" | "GB";
  downloadMbps: number;
  uploadMbps: number;
  devices: number;
  deviceMode: "first" | "switch" | "together";
  price: string;
  /** Free codes: no price, and at most FREE_VOUCHER_MAX per batch. */
  free: boolean;
};

export const DEFAULT_CUSTOM: CustomLimits = {
  limitBy: "days",
  countFrom: "signin",
  durationValue: 1,
  durationUnit: "Days",
  dataValue: null,
  dataUnit: "GB",
  downloadMbps: STANDARD_MBPS_DEFAULT,
  uploadMbps: STANDARD_MBPS_DEFAULT,
  devices: 1,
  deviceMode: "first",
  price: "",
  free: false,
};

/** A Custom batch needs a price above 0, unless it is marked Free. */
export function customPriceOk(c: CustomLimits) {
  return c.free || Number(c.price) > 0;
}


const UNITS: PackageDurationUnit[] = ["Minutes", "Hours", "Days", "Weeks", "Months"];

/** Short name for the hidden package, e.g. "Custom 1 Day 5GB 10M". */
export function customPackageName(c: CustomLimits) {
  const unit = c.durationValue === 1 ? c.durationUnit.replace(/s$/, "") : c.durationUnit;
  const parts = ["Custom"];
  if (c.limitBy !== "data") parts.push(`${c.durationValue} ${unit}`);
  if (c.limitBy !== "days" && c.dataValue) parts.push(`${c.dataValue}${c.dataUnit}`);
  parts.push(c.downloadMbps > 0 ? `${c.downloadMbps}M` : "max");
  if (c.devices > 1) parts.push(`${c.devices}dev`);
  else if (c.deviceMode === "switch") parts.push("switch");
  if (c.countFrom === "usage" && c.limitBy !== "data") parts.push("online");
  // Price is part of the name so a batch never reuses a hidden package with a different price.
  parts.push(c.free ? "free" : `@${Number(c.price) || 0}`);
  return parts.join(" ").slice(0, 40);
}

/** The Hidden package that carries custom limits. */
export function customPackageInput(c: CustomLimits, routerIps: string[]): PackageInput {
  return {
    ...DEFAULT_FORM,
    name: customPackageName(c),
    description: "Made from Custom when creating vouchers.",
    durationValue: c.durationValue,
    durationUnit: c.durationUnit,
    downloadMbps: c.downloadMbps,
    uploadMbps: c.uploadMbps,
    fupValue: c.limitBy === "days" ? null : c.dataValue,
    fupUnit: c.dataUnit,
    devices: c.devices,
    deviceMode: c.devices > 1 ? "together" : c.deviceMode,
    limitBy: c.limitBy,
    countFrom: c.countFrom,
    price: c.free ? "0" : c.price,
    status: "Hidden",
    routerIps,
    applySiteId: null,
    applyToAllSites: false,
  };
}

/** Custom package already made with exactly these limits (so each batch doesn't add a new one). */
export function findCustomPackage(packages: Package[], c: CustomLimits) {
  const name = customPackageName(c);
  return packages.find((p) => p.name === name && p.status === "Hidden");
}

const card = (on: boolean) =>
  `rounded-xl border-2 px-3 py-2 text-left transition ${on ? "border-focus bg-soft" : "border-line bg-surface hover:border-line-strong"}`;
const smallSelect = "h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus";
const smallNumber = "h-9 w-20 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus";
const SPEEDS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100];
const DATA_GB = Array.from({ length: 20 }, (_, i) => i + 1);
const STANDARD_MBPS = 10;
const STANDARD_GB = 5;

/** One line: a fixed-width label, then its controls (same as the package form). */
function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-soft/40 p-2.5">
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Pills<T extends string>({ value, options, onChange, testIdPrefix }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; testIdPrefix: string }) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          data-testid={`${testIdPrefix}-${v}`}
          onClick={() => onChange(v)}
          className={`rounded-full border px-3 py-1.5 text-sm font-bold transition ${
            value === v ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function VoucherSourceToggle({ mode, onMode }: { mode: VoucherSourceMode; onMode: (m: VoucherSourceMode) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="voucher-source">
      <button type="button" data-testid="voucher-source-package" onClick={() => onMode("package")} className={card(mode === "package")}>
        <p className="text-sm font-bold text-ink">Package</p>
        <p className="text-xs text-muted">Use one you made</p>
      </button>
      <button type="button" data-testid="voucher-source-custom" onClick={() => onMode("custom")} className={card(mode === "custom")}>
        <p className="text-sm font-bold text-ink">Custom</p>
        <p className="text-xs text-muted">Set it here</p>
      </button>
    </div>
  );
}

/** What a package gives, in one line (shown under the package picker). */
export function PackageLimitsSummary({ pkg }: { pkg: Package | undefined }) {
  if (!pkg) return null;
  const limitBy = endsBy(pkg);
  const time = durationLabel(pkg.durationValue, pkg.durationUnit);
  const data = pkg.fupValue ? `${pkg.fupValue} ${pkg.fupUnit}` : "unlimited data";
  const uses = limitBy === "days" ? `${time}, unlimited data` : limitBy === "data" ? `${data}, unlimited time` : `${time} or ${data}, whichever ends first`;
  const counts = limitBy === "data" ? "" : (pkg.countFrom ?? "signin") === "usage" ? " · time counts only while online" : " · time runs from first sign-in";
  const devices =
    pkg.devices > 1 ? `${pkg.devices} devices at once` : pkg.deviceMode === "switch" ? "one device at a time" : "one device only";
  const speed = `${pkg.downloadMbps > 0 ? `${pkg.downloadMbps} Mbps` : "max"} down / ${pkg.uploadMbps > 0 ? `${pkg.uploadMbps} Mbps` : "max"} up`;
  return (
    <p data-testid="package-limits-summary" className="mt-2 rounded-lg bg-soft px-3 py-2 text-xs text-ink-2">
      <strong className="text-ink">{uses}</strong>
      {counts} · {speed} · {devices}
    </p>
  );
}

export function CustomLimitsFields({ value, onChange }: { value: CustomLimits; onChange: (next: CustomLimits) => void }) {
  const set = <K extends keyof CustomLimits>(key: K, v: CustomLimits[K]) => onChange({ ...value, [key]: v });
  const usesTime = value.limitBy !== "data";
  const usesData = value.limitBy !== "days";
  const sameSpeed = value.downloadMbps === value.uploadMbps;
  const [speedCustom, setSpeedCustom] = useState(() => !(sameSpeed && (value.downloadMbps === 0 || SPEEDS.includes(value.downloadMbps))));
  const [dataCustom, setDataCustom] = useState(() => value.dataValue !== null && !(value.dataUnit === "GB" && DATA_GB.includes(value.dataValue)));
  const speedSelect = speedCustom ? "custom" : String(value.downloadMbps);
  const dataSelect = dataCustom ? "custom" : value.dataValue === null ? "" : String(value.dataValue);
  const deviceMode = value.devices > 1 ? "together" : value.deviceMode;

  return (
    <div className="mt-3 grid gap-2.5 rounded-xl border border-line bg-surface p-3 sm:grid-cols-2" data-testid="custom-limits">
      <Row label="Ends by">
        <Pills
          value={value.limitBy}
          testIdPrefix="custom-uses"
          options={[
            ["days", "Time"],
            ["data", "Data"],
            ["both", "Time + data"],
          ] as const}
          onChange={(v) =>
            onChange({ ...value, limitBy: v, ...(v !== "days" && value.dataValue === null ? { dataValue: STANDARD_GB, dataUnit: "GB" as const } : {}) })
          }
        />
      </Row>

      {!usesTime && (
        <Row label="How long">
          <span className="text-sm font-semibold text-ink">Unlimited time</span>
        </Row>
      )}
      {usesTime && (
        <Row label="How long">
          <input
            type="number"
            min={1}
            aria-label="How long"
            data-testid="custom-duration"
            value={value.durationValue}
            onChange={(e) => set("durationValue", Math.max(1, Math.floor(Number(e.target.value) || 1)))}
            className={smallNumber}
          />
          <select aria-label="Time unit" value={value.durationUnit} onChange={(e) => set("durationUnit", e.target.value as PackageDurationUnit)} className={smallSelect}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u.toLowerCase()}
              </option>
            ))}
          </select>
        </Row>
      )}

      {!usesData && (
        <Row label="How much data">
          <span className="text-sm font-semibold text-ink">Unlimited data</span>
        </Row>
      )}
      {usesData && (
        <Row label="How much data">
          <select
            aria-label="Data amount"
            data-testid="custom-data-select"
            value={dataSelect}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "custom") return setDataCustom(true);
              setDataCustom(false);
              onChange({ ...value, dataValue: v === "" ? null : Number(v), dataUnit: "GB" });
            }}
            className={smallSelect}
          >
            <option value="">Choose…</option>
            {DATA_GB.map((gb) => (
              <option key={gb} value={String(gb)}>
                {gb} GB{gb === STANDARD_GB ? " (standard)" : ""}
              </option>
            ))}
            <option value="custom">Custom amount…</option>
          </select>
          {dataCustom && (
            <>
              <input
                type="number"
                min={0}
                step="any"
                aria-label="Custom data amount"
                data-testid="custom-data"
                value={value.dataValue ?? ""}
                placeholder="e.g. 25"
                onChange={(e) => set("dataValue", Number(e.target.value) > 0 ? Number(e.target.value) : null)}
                className={smallNumber}
              />
              <select aria-label="Data unit" value={value.dataUnit} onChange={(e) => set("dataUnit", e.target.value as "MB" | "GB")} className={smallSelect}>
                <option value="MB">MB</option>
                <option value="GB">GB</option>
              </select>
            </>
          )}
        </Row>
      )}

      {usesTime && (
        <Row label="Starts counting">
          <Pills
            value={value.countFrom}
            testIdPrefix="custom-count-from"
            options={[
              ["signin", "At first sign-in"],
              ["usage", "Only while online"],
            ] as const}
            onChange={(v) => set("countFrom", v)}
          />
        </Row>
      )}

      <Row label="Speed">
        <select
          aria-label="Speed"
          data-testid="custom-speed"
          value={speedSelect}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "custom") return setSpeedCustom(true);
            setSpeedCustom(false);
            onChange({ ...value, downloadMbps: Number(v), uploadMbps: Number(v) });
          }}
          className={smallSelect}
        >
          {SPEEDS.map((n) => (
            <option key={n} value={String(n)}>
              {n} Mbps{n === STANDARD_MBPS ? " (standard)" : ""}
            </option>
          ))}
          <option value="0">No limit</option>
          <option value="custom">Custom…</option>
        </select>
        {speedCustom && (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <ArrowDown size={14} className="text-muted" />
            <input
              type="number"
              min={0}
              step="any"
              aria-label="Download speed"
              value={value.downloadMbps || ""}
              placeholder="Down"
              onChange={(e) => set("downloadMbps", Math.max(0, Number(e.target.value) || 0))}
              className={smallNumber}
            />
            <ArrowUp size={14} className="text-muted" />
            <input
              type="number"
              min={0}
              step="any"
              aria-label="Upload speed"
              value={value.uploadMbps || ""}
              placeholder="Up"
              onChange={(e) => set("uploadMbps", Math.max(0, Number(e.target.value) || 0))}
              className={smallNumber}
            />
            <span className="text-sm text-muted">Mbps</span>
          </span>
        )}
      </Row>

      <Row label="Devices">
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {(
            [
              ["first", "One", "Only the first phone that logs in can use this voucher.", Smartphone],
              ["switch", "Swap", "One device at a time. When it goes offline another device can take it.", RefreshCw],
              ["together", "Several", "Several devices online at the same time, up to the number you set.", Users],
            ] as const
          ).map(([mode, title, note, Icon]) => (
            <HoverNote key={mode} note={note}>
              <button
                type="button"
                role="radio"
                aria-checked={deviceMode === mode}
                aria-label={`${title}: ${note}`}
                data-testid={`custom-device-${mode}`}
                onClick={() => onChange({ ...value, deviceMode: mode, devices: mode === "together" ? Math.max(2, value.devices) : 1 })}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
                  deviceMode === mode ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"
                }`}
              >
                <Icon size={15} />
                {title}
              </button>
            </HoverNote>
          ))}
        </div>
        {deviceMode === "together" && (
          <span className="inline-flex items-center gap-1.5">
            <input
              type="number"
              min={2}
              aria-label="How many at once"
              value={value.devices}
              onChange={(e) => set("devices", Math.max(2, Math.floor(Number(e.target.value) || 2)))}
              className={smallNumber}
            />
            <span className="text-sm text-muted">at once</span>
          </span>
        )}
      </Row>

      <Row label="Price">
        <input
          data-testid="custom-price"
          type="number"
          min={0}
          step="any"
          aria-label="Price per voucher"
          required={!value.free}
          disabled={value.free}
          value={value.free ? "" : value.price}
          onChange={(e) => set("price", e.target.value)}
          placeholder={value.free ? "Free" : "e.g. 5"}
          className={`${smallNumber} w-24 disabled:bg-soft`}
        />
        <label className="inline-flex items-center gap-1.5 text-sm text-ink-2">
          <input
            type="checkbox"
            data-testid="custom-free"
            checked={value.free}
            onChange={(e) => set("free", e.target.checked)}
            className="h-4 w-4 accent-focus"
          />
          Free (up to {FREE_VOUCHER_MAX})
        </label>
        {!value.free && !customPriceOk(value) && <span className="text-xs font-semibold text-red-600">Enter a price.</span>}
      </Row>
    </div>
  );
}

/** The batch's name, beside "How many" so it is easy to see and change. */
export function BatchNameField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <label className="block min-w-0">
      <span className="mb-3 flex h-6 items-center gap-2">
        <span className="text-base font-bold text-ink">Batch name</span>
        <span className="text-xs text-muted">optional</span>
      </span>
      <input
        aria-label="Batch name"
        data-testid="voucher-batch-name"
        maxLength={60}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={`${datedBatchName()} if empty`}
        className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
      />
    </label>
  );
}
