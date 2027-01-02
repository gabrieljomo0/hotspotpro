"use client";

import { Ban, BarChart3, Clock, Copy, Database, Info, KeyRound, Layers, Pause, Printer, Repeat, RotateCcw, Trash2, Unplug, type LucideIcon } from "lucide-react";

import { MenuGroup, MenuItem, type Tone } from "../shared/ActionMenu";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import { useDashboard } from "../context/DashboardContext";
import { FreeVoucherItem } from "../vouchers/freeVoucher";
import { useVoucherRights } from "../vouchers/voucherRights";
import { voucherParts } from "../vouchers/voucherLeft";
import { useUserRoutes, type UserAction } from "./userRoutes";

/** The voucher usage page: data, time online, devices and sites visited. */
export const voucherUsageHref = (code: string, print = false) => `/dashboards/vouchers/usage/${encodeURIComponent(code)}${print ? "?print=1" : ""}`;

/** A batch with one of its vouchers picked out. */
export const voucherBatchHref = (batchId: string, code: string) => `/dashboards/vouchers/batch/${encodeURIComponent(batchId)}?voucher=${encodeURIComponent(code)}`;

/** What can be added to this voucher: time, data or both, as it was made. */
export function useVoucherParts(code: string | undefined): { time: boolean; data: boolean } {
  const { vouchers, packages } = useDashboard();
  const key = code?.toLowerCase();
  const voucher = key ? vouchers.find((v) => v.code.toLowerCase() === key) : undefined;
  return voucher ? voucherParts(voucher, packages.find((p) => p.name === voucher.packageName)) : { time: true, data: true };
}

export function ActiveUserActionsMenu({
  userId,
  anchorRect,
  onClose,
  usageCode,
  batchId,
  onAdd,
  onRenew,
}: {
  userId: string;
  anchorRect: DOMRect | null;
  onClose: () => void;
  /** Business dashboard only: the voucher code, to offer "Data & sites visited". */
  usageCode?: string;
  /** The voucher's batch, to offer "Open its batch". */
  batchId?: string;
  /** Adds time or data in a pop-up right here, instead of on its own page. */
  onAdd?: (part: "time" | "data") => void;
  /** Given when the voucher has run out. */
  onRenew?: () => void;
}) {
  const routes = useUserRoutes();
  const can = routes.can;
  const { owner } = useVoucherRights();
  const href = (action?: UserAction) => routes.href(userId, action);

  const allItems: Array<{ action: UserAction; label: string; icon: LucideIcon; tone?: Tone; group: number }> = [
    { action: "details", label: "Session details", icon: Info, group: 0 },
    { action: "copy-login", label: "Copy login", icon: Copy, group: 0 },
    { action: "reset-password", label: "Reset password", icon: KeyRound, group: 0 },
    { action: "extend-access", label: "Extend voucher", icon: Clock, tone: "green", group: 1 },
    { action: "topup-data", label: "Add data", icon: Database, tone: "green", group: 1 },
    { action: "change-package", label: "Change package", icon: Repeat, group: 1 },
    { action: "pause", label: "Pause / resume", icon: Pause, tone: "amber", group: 2 },
    { action: "disconnect", label: "Disconnect / reconnect", icon: Unplug, tone: "red", group: 2 },
    { action: "block", label: "Block / unblock", icon: Ban, tone: "red", group: 3 },
    { action: "delete", label: "Delete user", icon: Trash2, tone: "red", group: 3 },
  ];
  const { findUser, findVoucher } = useDashboard();
  const parts = useVoucherParts(findUser(userId)?.voucherUsername);
  const items = allItems.filter((item) => can(item.action) && (item.action !== "extend-access" || parts.time) && (item.action !== "topup-data" || parts.data));

  return (
    <DropdownMenuPortal anchorRect={anchorRect} onClose={onClose} width={236} minSpace={400}>
      {[0, 1, 2, 3].map((group) => {
        const own = items.filter((item) => item.group === group);
        if (!own.length && !(group === 0 && usageCode) && !(group === 1 && (onRenew || (usageCode && owner)))) return null;
        return (
          <MenuGroup key={group}>
            {group === 0 && usageCode && <MenuItem icon={BarChart3} href={voucherUsageHref(usageCode)} onClick={onClose}>Details, data &amp; sites</MenuItem>}
            {group === 0 && usageCode && <MenuItem icon={Printer} testId="menu-usage-print" href={voucherUsageHref(usageCode, true)} onClick={onClose}>Print usage summary</MenuItem>}
            {group === 1 && onRenew && <MenuItem icon={RotateCcw} tone="green" testId="menu-renew" onClick={() => { onClose(); onRenew(); }}>Renew</MenuItem>}
            {own.map((item) => {
              const part = item.action === "extend-access" ? "time" as const : item.action === "topup-data" ? "data" as const : null;
              if (part && onAdd) return <MenuItem key={item.action} icon={item.icon} tone={item.tone} testId={`menu-${part}`} onClick={() => { onClose(); onAdd(part); }}>{item.label}</MenuItem>;
              return <MenuItem key={item.action} icon={item.icon} tone={item.tone} href={href(item.action)} onClick={onClose}>{item.label}</MenuItem>;
            })}
            {group === 0 && usageCode && batchId && <MenuItem icon={Layers} href={voucherBatchHref(batchId, usageCode)} onClick={onClose}>Open its batch</MenuItem>}
            {group === 1 && usageCode && <FreeVoucherItem voucher={findVoucher(usageCode)} onClose={onClose} />}
          </MenuGroup>
        );
      })}
    </DropdownMenuPortal>
  );
}
