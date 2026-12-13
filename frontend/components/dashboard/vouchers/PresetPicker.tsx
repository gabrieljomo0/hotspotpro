"use client";

// "Use a preset" picker for Create vouchers (pop-up and Full form). Choosing a preset first shows a
// preview of what it holds; nothing fills in until the person presses "Use this preset". "Pick another"
// closes the preview and leaves the form as it was.

import { useState } from "react";
import { Bookmark, Check, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { CODE_FORMATS } from "./codeDefaults";
import { portalLoginLabel } from "./voucherLoginFromPortal";
import { PackageLimitsSummary } from "./VoucherSource";
import type { VoucherPreset } from "@/components/dashboard/shared/types";

export function PresetPicker({
  presets,
  appliedId,
  onApply,
  className = "bg-surface",
}: {
  presets: VoucherPreset[];
  appliedId: string;
  onApply: (presetId: string) => void;
  className?: string;
}) {
  const { packages } = useDashboard();
  const [previewId, setPreviewId] = useState("");
  const preview = presets.find((p) => p.id === previewId) ?? null;
  const pkg = preview ? packages.find((p) => p.name === preview.packageName) : undefined;

  function choose(id: string) {
    if (!id) {
      setPreviewId("");
      onApply("");
      return;
    }
    if (id === appliedId) return setPreviewId("");
    setPreviewId(id);
  }

  return (
    <div data-testid="preset-picker" className={`rounded-xl border border-line px-3 py-2 ${className}`}>
      <label className="flex flex-wrap items-center gap-2">
        <Bookmark size={15} className="text-ink-2" />
        <span className="text-sm font-semibold text-ink-2">Use a preset</span>
        <select
          aria-label="Use a preset"
          value={previewId || appliedId}
          onChange={(event) => choose(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus"
        >
          <option value="">None, fill it in myself</option>
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
              {preset.id === appliedId ? " (in use)" : ""}
            </option>
          ))}
        </select>
      </label>

      {preview && (
        <div data-testid="preset-preview" className="mt-2 rounded-xl border-2 border-[#16a34a] bg-surface p-3">
          <p className="mb-2 text-sm font-bold text-ink">Preview: {preview.name}</p>
          <PresetDetails preset={preview} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="preset-use"
              disabled={!pkg}
              onClick={() => {
                onApply(preview.id);
                setPreviewId("");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check size={15} />
              Use this preset
            </button>
            <button
              type="button"
              data-testid="preset-decline"
              onClick={() => setPreviewId("")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft"
            >
              <X size={15} />
              Pick another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Everything a preset holds, as a short list. Used in the picker preview and on the Presets page. */
export function PresetDetails({ preset: preview }: { preset: VoucherPreset }) {
  const { packages, routers, getCaptivePortalConfig } = useDashboard();
  const pkg = packages.find((p) => p.name === preview.packageName);
  const routerNames = (ips: string[]) => ips.map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip).join(", ") || "—";
  const formatLabel = (f: string) => CODE_FORMATS.find((x) => x.value === f)?.label ?? f;
  return (
    <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[7rem_minmax(0,1fr)]">
      <dt className="font-semibold text-muted">Package</dt>
      <dd className="text-ink">
        <b>{preview.packageName}</b>
        {pkg ? ` · ${localizeAmountString(pkg.price)}` : <span className="text-red-600"> · this package no longer exists</span>}
        {pkg && <PackageLimitsSummary pkg={pkg} />}
      </dd>
      <dt className="font-semibold text-muted">How many</dt>
      <dd className="text-ink">{preview.quantity} vouchers</dd>
      <dt className="font-semibold text-muted">Router</dt>
      <dd className="text-ink">{routerNames(preview.routerIps)}</dd>
      <dt className="font-semibold text-muted">Code</dt>
      <dd className="text-ink">
        {preview.codeLength} characters, {formatLabel(preview.codeFormat)}
        {preview.prefix ? `, starts with "${preview.prefix}"` : ""}
      </dd>
      <dt className="font-semibold text-muted">Login</dt>
      <dd className="text-ink">{portalLoginLabel(preview.routerIps, getCaptivePortalConfig)}</dd>
      {preview.isGiveaway && (
        <>
          <dt className="font-semibold text-muted">Giveaway</dt>
          <dd className="text-ink">Yes, not counted as sales</dd>
        </>
      )}
    </dl>
  );
}
