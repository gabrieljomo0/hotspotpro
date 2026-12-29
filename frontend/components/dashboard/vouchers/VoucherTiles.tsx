"use client";

// The cards on top of the Vouchers pages (business and agents), counted the same way everywhere. Each number is
// also the filter of the list below. "In use" and "Sold" carry their two parts inside the card.

import { isPaidSale } from "@/components/dashboard/shared/sale";
import type { Voucher } from "../shared/types";
import { isUsedUp, VOUCHER_COLOR, wasUsed } from "./usedUp";

/** Bought and still has something left, whether the customer is connected now or not. */
export const isInUse = (v: Voucher) => wasUsed(v) && !v.addedTo && !isUsedUp(v);

/** Is this voucher counted under this card? `onlineCodes`: the vouchers connected right now. */
export function inVoucherTile(key: string, v: Voucher, onlineCodes: Set<string>): boolean {
  switch (key) {
    case "Available": return v.status === "Available";
    case "In use": return isInUse(v);
    case "Online now": return isInUse(v) && onlineCodes.has(v.code.toUpperCase());
    case "Offline now": return isInUse(v) && !onlineCodes.has(v.code.toUpperCase());
    case "Sold": return isPaidSale(v);
    case "Online": return isPaidSale(v) && v.saleType === "Online";
    case "Walk-in": return isPaidSale(v) && v.saleType !== "Online";
    case "Used": return wasUsed(v);
    case "Expired": return isUsedUp(v);
    case "Free Trial": return v.saleType === "Free Trial";
    case "Giveaway": return v.saleType === "Giveaway";
    default: return true;
  }
}

type Tile = { key: string; label: string; dot: string; hint?: string; parts?: Tile[] };
const TILES: Tile[] = [
  { key: "All", label: "All", dot: "var(--hp-ink-2)" },
  { key: "Available", label: "Available", dot: VOUCHER_COLOR.available, hint: "Not sold or used yet" },
  {
    key: "In use", label: "In use", dot: VOUCHER_COLOR.used, hint: "Bought and still has time or data left",
    parts: [
      { key: "Online now", label: "Online", dot: "#16a34a", hint: "Bought, and connected to the WiFi now" },
      { key: "Offline now", label: "Offline", dot: "#dc2626", hint: "Bought and still has time or data left, but not connected now" },
    ],
  },
  {
    key: "Sold", label: "Sold", dot: "#7c3aed", hint: "Every voucher customers paid for, finished ones too",
    parts: [
      { key: "Online", label: "Online", dot: "#2563eb", hint: "Sold online: paid on the login page" },
      { key: "Walk-in", label: "Walk-in", dot: "#7c3aed", hint: "Sold walk-in: bought by hand" },
    ],
  },
  { key: "Used", label: "Used", dot: VOUCHER_COLOR.used, hint: "Every voucher a customer has used, finished ones too" },
  { key: "Expired", label: "Expired", dot: VOUCHER_COLOR.finished, hint: "Nothing left on it" },
];
const FREE_TILES: Tile[] = [
  { key: "Free Trial", label: "Free trial", dot: "#0891b2" },
  { key: "Giveaway", label: "Giveaway", dot: "#db2777" },
];

const testId = (key: string) => `voucher-filter-${key.toLowerCase().replace(" ", "-")}`;

export function VoucherTiles({ vouchers, onlineCodes, active, onPick, free = false }: {
  vouchers: Voucher[];
  onlineCodes: Set<string>;
  active: string;
  onPick: (key: string) => void;
  /** Also the free trial and giveaway cards. */
  free?: boolean;
}) {
  const count = (key: string) => vouchers.filter((v) => inVoucherTile(key, v, onlineCodes)).length;
  const tiles = free ? [...TILES, ...FREE_TILES] : TILES;
  const isFree = (t: Tile) => FREE_TILES.includes(t);
  return (
    <div className={`grid grid-cols-4 gap-1.5 sm:gap-2 ${free ? "xl:grid-cols-[repeat(2,minmax(0,1fr))_auto_auto_repeat(4,minmax(0,1fr))]" : "lg:grid-cols-[repeat(2,minmax(0,1fr))_auto_auto_repeat(2,minmax(0,1fr))]"}`} data-testid="voucher-filters">
      {tiles.map((t) => {
        const on = active === t.key || !!t.parts?.some((p) => p.key === active);
        return (
          <div
            key={t.key}
            className={`flex min-w-0 rounded-xl border bg-surface transition ${t.parts ? `col-span-2 ${free ? "xl:col-span-1" : "lg:col-span-1"}` : isFree(t) ? "col-span-2 xl:col-span-1" : ""} ${
              on ? "border-focus shadow-sm ring-1 ring-focus" : "border-line hover:border-line-strong"
            }`}
          >
            <button type="button" onClick={() => onPick(t.key)} aria-pressed={active === t.key} title={t.hint ?? t.label} data-testid={testId(t.key)} className="min-w-0 flex-1 px-1.5 py-2 text-left sm:px-2.5 sm:py-2.5">
              <span className="flex min-w-0 items-center gap-1 text-[11px] font-semibold text-muted sm:gap-1.5 sm:text-xs">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.dot }} />
                <span className="truncate">{t.label}</span>
              </span>
              <span className="mt-0.5 block text-xl font-black tabular-nums text-ink sm:text-2xl">{count(t.key)}</span>
            </button>
            {t.parts && (
              <span className="my-1.5 flex shrink-0 flex-col justify-center divide-y divide-line border-l border-line px-1">
                {t.parts.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onPick(p.key)}
                    aria-pressed={active === p.key}
                    title={p.hint}
                    data-testid={testId(p.key)}
                    className={`flex items-center gap-1 px-1 py-1 text-[11px] font-semibold sm:px-1.5 ${active === p.key ? "bg-tint text-ink" : "text-ink-2 hover:bg-soft"}`}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.dot }} />
                    {p.label}
                    <b className="ml-auto pl-1 tabular-nums text-ink">{count(p.key)}</b>
                  </button>
                ))}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
