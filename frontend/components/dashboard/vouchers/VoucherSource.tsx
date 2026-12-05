"use client";

// Where a batch of vouchers gets its limits from:
//  - Package: everything (time, data, speed, devices, how time counts) comes from an existing package.
//  - Custom:  the owner sets it all here. The settings are saved as a Hidden package (not sold on the
//             WiFi login page) so the router and the cloud login treat these vouchers like any other.

import { DEFAULT_FORM } from "../packages/PackageForm";
import type { Package, PackageDurationUnit, PackageInput, VoucherCountFrom, VoucherLimitBy } from "../shared/types";
import { VoucherAllowanceFields } from "./VoucherAllowanceFields";
import { FREE_VOUCHER_MAX } from "./voucherQuantity";

export { FREE_VOUCHER_MAX, capFreeQuantity, isFreePackage } from "./voucherQuantity";

export type VoucherSourceMode = "package" | "custom";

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
  downloadMbps: 10,
  uploadMbps: 5,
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
  `rounded-xl border-2 p-3 text-left transition ${on ? "border-[#1a1a1a] bg-[#f4f4f4]" : "border-[#e6e6e6] bg-white hover:border-[#a3a3a3]"}`;
const field = "h-10 w-full rounded-lg border border-[#d4d4d4] bg-white px-2 text-sm outline-none focus:border-[#1a1a1a]";

export function VoucherSourceToggle({ mode, onMode }: { mode: VoucherSourceMode; onMode: (m: VoucherSourceMode) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="voucher-source">
      <button type="button" data-testid="voucher-source-package" onClick={() => onMode("package")} className={card(mode === "package")}>
        <p className="text-sm font-bold text-[#1a1a1a]">Package</p>
        <p className="text-xs text-[#737373]">Use an existing package</p>
      </button>
      <button type="button" data-testid="voucher-source-custom" onClick={() => onMode("custom")} className={card(mode === "custom")}>
        <p className="text-sm font-bold text-[#1a1a1a]">Custom</p>
        <p className="text-xs text-[#737373]">Set limits yourself</p>
      </button>
    </div>
  );
}

/** What a package gives, in one line (shown under the package picker). */
export function PackageLimitsSummary({ pkg }: { pkg: Package | undefined }) {
  if (!pkg) return null;
  const limitBy = pkg.limitBy ?? "both";
  const time = `${pkg.durationValue} ${pkg.durationValue === 1 ? pkg.durationUnit.replace(/s$/, "") : pkg.durationUnit}`;
  const data = pkg.fupValue ? `${pkg.fupValue} ${pkg.fupUnit}` : "unlimited data";
  const uses = limitBy === "days" ? time : limitBy === "data" ? data : `${time} or ${data}, whichever ends first`;
  const counts = limitBy === "data" ? "" : (pkg.countFrom ?? "signin") === "usage" ? " · time counts only while online" : " · time runs from first sign-in";
  const devices =
    pkg.devices > 1 ? `${pkg.devices} devices at once` : pkg.deviceMode === "switch" ? "one device at a time" : "one device only";
  const speed = `${pkg.downloadMbps > 0 ? `${pkg.downloadMbps} Mbps` : "max"} down / ${pkg.uploadMbps > 0 ? `${pkg.uploadMbps} Mbps` : "max"} up`;
  return (
    <p data-testid="package-limits-summary" className="mt-2 rounded-lg bg-[#f4f4f4] px-3 py-2 text-xs text-[#525252]">
      <strong className="text-[#1a1a1a]">{uses}</strong>
      {counts} · {speed} · {devices}
    </p>
  );
}

export function CustomLimitsFields({ value, onChange }: { value: CustomLimits; onChange: (next: CustomLimits) => void }) {
  const set = <K extends keyof CustomLimits>(key: K, v: CustomLimits[K]) => onChange({ ...value, [key]: v });
  return (
    <div className="space-y-4 rounded-xl border border-[#e6e6e6] bg-[#fafafa] p-4" data-testid="custom-limits">
      <VoucherAllowanceFields
        limitBy={value.limitBy}
        countFrom={value.countFrom}
        hasData={!!value.dataValue}
        onLimitBy={(v) => set("limitBy", v)}
        onCountFrom={(v) => set("countFrom", v)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {value.limitBy !== "data" && (
          <div>
            <span className="mb-1 block text-xs font-semibold text-[#525252]">Time</span>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                data-testid="custom-duration"
                value={value.durationValue}
                onChange={(e) => set("durationValue", Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className={`${field} w-20`}
              />
              <select value={value.durationUnit} onChange={(e) => set("durationUnit", e.target.value as PackageDurationUnit)} className={field}>
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {value.limitBy !== "days" && (
          <div>
            <span className="mb-1 block text-xs font-semibold text-[#525252]">Data</span>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                step="any"
                data-testid="custom-data"
                value={value.dataValue ?? ""}
                placeholder="e.g. 5"
                onChange={(e) => set("dataValue", Number(e.target.value) > 0 ? Number(e.target.value) : null)}
                className={`${field} w-24`}
              />
              <select value={value.dataUnit} onChange={(e) => set("dataUnit", e.target.value as "MB" | "GB")} className={field}>
                <option value="MB">MB</option>
                <option value="GB">GB</option>
              </select>
            </div>
          </div>
        )}
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[#525252]">Download speed (Mbps, 0 = no limit)</span>
          <input
            type="number"
            min={0}
            step="any"
            value={value.downloadMbps}
            onChange={(e) => set("downloadMbps", Math.max(0, Number(e.target.value) || 0))}
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[#525252]">Upload speed</span>
          <select value={String(value.uploadMbps)} onChange={(e) => set("uploadMbps", Number(e.target.value))} className={field}>
            {[1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100].map((n) => (
              <option key={n} value={String(n)}>
                {n} Mbps{n === 5 ? " (default)" : ""}
              </option>
            ))}
            <option value="0">No limit</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[#525252]">Devices</span>
          <select
            value={value.devices > 1 ? "together" : value.deviceMode}
            onChange={(e) => {
              const m = e.target.value as CustomLimits["deviceMode"];
              onChange({ ...value, deviceMode: m, devices: m === "together" ? Math.max(2, value.devices) : 1 });
            }}
            className={field}
          >
            <option value="first">One device only</option>
            <option value="switch">One at a time (new device takes over)</option>
            <option value="together">Several at once</option>
          </select>
          {value.devices > 1 && (
            <input
              type="number"
              min={2}
              value={value.devices}
              onChange={(e) => set("devices", Math.max(2, Math.floor(Number(e.target.value) || 2)))}
              className={`${field} mt-2 w-24`}
            />
          )}
        </label>
        <div>
          <span className="mb-1 block text-xs font-semibold text-[#525252]">
            Price per voucher {!value.free && <span className="text-red-500">*</span>}
          </span>
          <input
            data-testid="custom-price"
            type="number"
            min={0}
            step="any"
            required={!value.free}
            disabled={value.free}
            value={value.free ? "" : value.price}
            onChange={(e) => set("price", e.target.value)}
            placeholder={value.free ? "Free" : "e.g. 5"}
            className={`${field} disabled:bg-[#f4f4f4]`}
          />
          <label className="mt-2 flex items-center gap-2 text-xs text-[#525252]">
            <input
              type="checkbox"
              data-testid="custom-free"
              checked={value.free}
              onChange={(e) => set("free", e.target.checked)}
              className="h-4 w-4 accent-[#1a1a1a]"
            />
            Free (no charge) — up to {FREE_VOUCHER_MAX} vouchers at a time
          </label>
          {!value.free && !customPriceOk(value) && (
            <span className="mt-1 block text-xs text-red-600">Enter a price, or tick Free.</span>
          )}
        </div>
      </div>
      <p className="text-xs text-[#a3a3a3]">
        Saved as the hidden package <strong className="text-[#525252]">{customPackageName(value)}</strong>. It is not sold on the WiFi login page.
      </p>
    </div>
  );
}
