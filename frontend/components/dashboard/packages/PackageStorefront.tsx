"use client";

// "Visibility" of the package form: three status tiles with coloured
// icons, a Featured chip and an order stepper on one line, and a small
// customer preview beside them.
//
// Every control still writes to the same PackageInput keys as before:
// status, featured and displayOrder.

import { hasLeadingSymbol, localizeAmountString, sym } from "@/components/dashboard/shared/currency";
import type { ReactNode } from "react";
import { Eye, EyeOff, Ban, Star, Smartphone } from "lucide-react";

import type { PackageInput, PackageStatus } from "../shared/types";
import { InfoTip } from "../shared/InfoTip";
import { durationLabel } from "./duration";

type UpdateField = <K extends keyof PackageInput>(key: K, value: PackageInput[K]) => void;

const STATUS_OPTIONS: {
  value: PackageStatus;
  title: string;
  blurb: string;
  icon: typeof Eye;
  activeClass: string;
}[] = [
  {
    value: "Active",
    title: "Active",
    blurb: "Shown on the portal and ready to sell.",
    icon: Eye,
    activeClass: "bg-emerald-500 text-white",
  },
  {
    value: "Hidden",
    title: "Hidden",
    blurb: "Not on the portal, but vouchers made from it still work.",
    icon: EyeOff,
    activeClass: "bg-amber-500 text-white",
  },
  {
    value: "Disabled",
    title: "Disabled",
    blurb: "Completely off — nobody can buy or use it.",
    icon: Ban,
    activeClass: "bg-red-500 text-white",
  },
];

function priceText(price: string) {
  const trimmed = price.trim();
  if (!trimmed) return `${sym()} —`;
  return hasLeadingSymbol(trimmed) ? localizeAmountString(trimmed) : `${sym()} ${trimmed}`;
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink-2">{children}</span>
  );
}

// What a customer would see for this package, driven entirely by the form.
function PackagePreview({ form }: { form: PackageInput }) {
  const hidden = form.status === "Hidden";
  const disabled = form.status === "Disabled";
  const perks = [
    form.hotspotEnabled && "Hotspot",
    form.pppoeEnabled && "PPPoE",
    form.burstEnabled && "Burst",
    form.scheduleEnabled && "Scheduled",
  ].filter(Boolean) as string[];

  return (
    <div
      data-testid="package-preview"
      className={`relative mx-auto w-full max-w-xs overflow-hidden rounded-2xl border-2 border-focus bg-surface text-ink transition ${
        disabled ? "opacity-60 grayscale" : hidden ? "opacity-80" : ""
      }`}
    >
      {(hidden || disabled) && (
        <p
          role="status"
          data-testid="preview-status-note"
          className={`px-4 py-2 text-[11px] font-bold ${disabled ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}
        >
          {disabled ? "Disabled · completely off" : "Hidden · not shown on the portal"}
        </p>
      )}

      <div className="relative p-5">
        {form.featured && (
          <span
            data-testid="preview-popular"
            className="absolute right-0 top-0 inline-flex items-center gap-1 rounded-bl-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black uppercase tracking-wide text-amber-950"
          >
            <Star size={11} fill="currentColor" />
            Popular
          </span>
        )}
        <p className="pr-16 text-base font-black" data-testid="preview-name">
          {form.name.trim() || "Untitled package"}
        </p>
        <p className="mt-1 text-2xl font-black text-ink" data-testid="preview-price">
          {priceText(form.price)}
        </p>
        <p className="mt-2 text-xs text-muted" data-testid="preview-meta">
          {durationLabel(form.durationValue, form.durationUnit)} · {form.downloadMbps > 0 ? `↓ ${form.downloadMbps} / ↑ ${form.uploadMbps} Mbps` : "Best speed"} ·{" "}
          {form.devices} device{form.devices === 1 ? "" : "s"}
        </p>
        {perks.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" data-testid="preview-perks">
            {perks.map((perk) => (
              <Chip key={perk}>{perk}</Chip>
            ))}
          </div>
        )}
        <div className="mt-4 rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-bold text-on-primary">
          Get this package
        </div>
      </div>
    </div>
  );
}

const STATUS_DOT: Record<PackageStatus, string> = { Active: "#16a34a", Hidden: "#d97706", Disabled: "#dc2626" };
const STATUS_SHORT: Record<PackageStatus, string> = { Active: "On sale", Hidden: "Not listed", Disabled: "Off" };

export function PackageStorefront({ form, update, step }: { form: PackageInput; update: UpdateField; step?: number }) {
  return (
    <section
      aria-labelledby="package-storefront-title"
      data-testid="package-visibility"
      className="rounded-2xl border border-line bg-surface p-4 md:p-5"
    >
      <div className="mb-3 flex items-center gap-2.5">
        {step !== undefined && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-black text-on-primary">
            {step}
          </span>
        )}
        <h3 id="package-storefront-title" className="text-base font-bold text-ink">
          Visibility
        </h3>
        <InfoTip label="About visibility">
          <b>Active:</b> shown on the login page, ready to sell.
          <br />
          <b>Hidden:</b> not on the login page, but vouchers made from it still work.
          <br />
          <b>Disabled:</b> completely off; nobody can buy or use it.
          <br />
          <b>Featured:</b> listed first with a &quot;Popular&quot; badge.
          <br />
          <b>Order:</b> tie-breaker when packages cost the same; the cheapest usually shows first.
        </InfoTip>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="divide-y divide-line-soft rounded-xl border border-line">
          {/* Status: three tappable rows with a coloured dot */}
          <div role="radiogroup" aria-label="Status" className="grid grid-cols-3">
            {STATUS_OPTIONS.map((option) => {
              const selected = form.status === option.value;
              const Icon = option.icon;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`visibility-${option.value.toLowerCase()}`}
                  onClick={() => update("status", option.value)}
                  className={`flex flex-col items-center gap-1 border-line-soft px-2 py-3 text-center transition first:rounded-tl-xl last:rounded-tr-xl [&:not(:last-child)]:border-r ${
                    selected ? "bg-tint" : "hover:bg-soft/60"
                  }`}
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                    style={{ background: selected ? STATUS_DOT[option.value] : "transparent", color: selected ? "#fff" : STATUS_DOT[option.value], border: `2px solid ${STATUS_DOT[option.value]}` }}
                  >
                    <Icon size={15} />
                  </span>
                  <span className={`text-sm font-bold ${selected ? "text-ink" : "text-ink-2"}`}>{option.title}</span>
                  <span className="text-[11px] text-muted">{STATUS_SHORT[option.value]}</span>
                </button>
              );
            })}
          </div>

          {/* Featured + order on one line */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
            <button
              type="button"
              role="switch"
              aria-checked={form.featured}
              data-testid="visibility-featured"
              onClick={() => update("featured", !form.featured)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
                form.featured ? "border-[#d97706] bg-[#fef3c7] text-[#92400e]" : "border-line text-ink-2 hover:border-line-strong"
              }`}
            >
              <Star size={14} fill={form.featured ? "currentColor" : "none"} />
              {form.featured ? "Featured" : "Feature it"}
            </button>

            <div className="flex items-center gap-2">
              <span id="package-order-label" className="text-sm font-semibold text-ink-2">
                Order
              </span>
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-line">
                <button
                  type="button"
                  aria-label="Decrease display order"
                  onClick={() => update("displayOrder", form.displayOrder - 1)}
                  className="h-8 w-8 text-base font-bold text-ink-2 hover:bg-soft"
                >
                  −
                </button>
                <input
                  type="number"
                  aria-labelledby="package-order-label"
                  value={form.displayOrder}
                  onChange={(event) => update("displayOrder", Number(event.target.value))}
                  className="h-8 w-12 border-x border-line bg-surface text-center text-sm font-bold text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  aria-label="Increase display order"
                  onClick={() => update("displayOrder", form.displayOrder + 1)}
                  className="h-8 w-8 text-base font-bold text-ink-2 hover:bg-soft"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-soft/60 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-faint">
            <Smartphone size={12} />
            Customer view
          </p>
          <PackagePreview form={form} />
          <p className="mt-2 text-center text-xs text-faint" data-testid="preview-caption">
            {form.status === "Active"
              ? form.featured
                ? "Listed first."
                : `Listed by price · order ${form.displayOrder}.`
              : form.status === "Hidden"
                ? "Not listed; vouchers still work."
                : "Not listed and can't be used."}
          </p>
        </div>
      </div>
    </section>
  );
}
