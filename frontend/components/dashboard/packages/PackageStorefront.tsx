"use client";

// "Visibility" of the package form, kept small: three status buttons (point
// at one to read what it means), a Featured chip and an order stepper.
// Writes the same PackageInput keys as before: status, featured, displayOrder.

import { Ban, Eye, EyeOff, Star } from "lucide-react";

import type { PackageInput, PackageStatus } from "../shared/types";
import { HoverNote, SectionHead } from "./formBits";

type UpdateField = <K extends keyof PackageInput>(key: K, value: PackageInput[K]) => void;

const STATUS_OPTIONS: { value: PackageStatus; note: string; icon: typeof Eye; color: string }[] = [
  { value: "Active", note: "Shown on the login page and ready to sell.", icon: Eye, color: "#16a34a" },
  { value: "Hidden", note: "Not on the login page, but vouchers made from it still work.", icon: EyeOff, color: "#d97706" },
  { value: "Disabled", note: "Completely off. Nobody can buy or use it.", icon: Ban, color: "#dc2626" },
];

export function PackageStorefront({ form, update, step }: { form: PackageInput; update: UpdateField; step?: number }) {
  return (
    <section aria-label="Visibility" data-testid="package-visibility" className="py-4">
      <SectionHead
        step={step ?? 6}
        must={false}
        title="Visibility"
        info={
          <>
            Point at a button to see what it does.
            <br />
            <b>Featured:</b> listed first with a &quot;Popular&quot; badge.
            <br />
            <b>Order:</b> a lower number shows first. With the same number, the cheapest shows first.
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Status" className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((option) => {
            const selected = form.status === option.value;
            const Icon = option.icon;
            return (
              <HoverNote key={option.value} note={option.note}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`${option.value}: ${option.note}`}
                  data-testid={`visibility-${option.value.toLowerCase()}`}
                  onClick={() => update("status", option.value)}
                  className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-bold transition ${selected ? "" : "border-line"}`}
                  style={selected ? { background: option.color, borderColor: option.color, color: "#fff" } : { color: option.color }}
                >
                  <Icon size={14} />
                  {option.value}
                </button>
              </HoverNote>
            );
          })}
        </div>

        <span className="mx-1 hidden h-6 w-px bg-line sm:block" />

        <button
          type="button"
          role="switch"
          aria-checked={form.featured}
          data-testid="visibility-featured"
          onClick={() => update("featured", !form.featured)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold transition ${
            form.featured ? "border-[#d97706] bg-[#fef3c7] text-[#92400e]" : "border-line text-ink-2 hover:border-line-strong"
          }`}
        >
          <Star size={14} fill={form.featured ? "currentColor" : "none"} />
          {form.featured ? "Featured" : "Feature it"}
        </button>

        <span className="inline-flex items-center gap-1.5">
          <span id="package-order-label" className="text-sm font-semibold text-ink-2">
            Order
          </span>
          <span className="inline-flex items-center overflow-hidden rounded-lg border border-line">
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
          </span>
        </span>
      </div>
    </section>
  );
}
