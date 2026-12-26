"use client";

import { Ban, BarChart3, Clock, Copy, Database, Info, KeyRound, Layers, Pause, Repeat, Trash2, Unplug, type LucideIcon } from "lucide-react";

import { MenuGroup, MenuItem, type Tone } from "../shared/ActionMenu";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import { useUserRoutes, type UserAction } from "./userRoutes";

/** The voucher usage page: data, time online, devices and sites visited. */
export const voucherUsageHref = (code: string) => `/dashboards/vouchers/usage/${encodeURIComponent(code)}`;

/** A batch with one of its vouchers picked out. */
export const voucherBatchHref = (batchId: string, code: string) => `/dashboards/vouchers/batch/${encodeURIComponent(batchId)}?voucher=${encodeURIComponent(code)}`;

export function ActiveUserActionsMenu({
  userId,
  anchorRect,
  onClose,
  usageCode,
  batchId,
}: {
  userId: string;
  anchorRect: DOMRect | null;
  onClose: () => void;
  /** Business dashboard only: the voucher code, to offer "Data & sites visited". */
  usageCode?: string;
  /** The voucher's batch, to offer "Open its batch". */
  batchId?: string;
}) {
  const routes = useUserRoutes();
  const can = routes.can;
  const href = (action?: UserAction) => routes.href(userId, action);

  const allItems: Array<{ action: UserAction; label: string; icon: LucideIcon; tone?: Tone; group: number }> = [
    { action: "details", label: "Session details", icon: Info, group: 0 },
    { action: "copy-login", label: "Copy login", icon: Copy, group: 0 },
    { action: "reset-password", label: "Reset password", icon: KeyRound, group: 0 },
    { action: "extend-access", label: "Add time", icon: Clock, tone: "green", group: 1 },
    { action: "topup-data", label: "Add data", icon: Database, tone: "green", group: 1 },
    { action: "change-package", label: "Change package", icon: Repeat, group: 1 },
    { action: "pause", label: "Pause / resume", icon: Pause, tone: "amber", group: 2 },
    { action: "disconnect", label: "Disconnect / reconnect", icon: Unplug, tone: "amber", group: 2 },
    { action: "block", label: "Block / unblock", icon: Ban, tone: "red", group: 3 },
    { action: "delete", label: "Delete user", icon: Trash2, tone: "red", group: 3 },
  ];
  const items = allItems.filter((item) => can(item.action));

  return (
    <DropdownMenuPortal anchorRect={anchorRect} onClose={onClose} width={236} minSpace={400}>
      {[0, 1, 2, 3].map((group) => {
        const own = items.filter((item) => item.group === group);
        if (!own.length && !(group === 0 && usageCode)) return null;
        return (
          <MenuGroup key={group}>
            {group === 0 && usageCode && <MenuItem icon={BarChart3} href={voucherUsageHref(usageCode)} onClick={onClose}>Details, data &amp; sites</MenuItem>}
            {own.map((item) => <MenuItem key={item.action} icon={item.icon} tone={item.tone} href={href(item.action)} onClick={onClose}>{item.label}</MenuItem>)}
            {group === 0 && usageCode && batchId && <MenuItem icon={Layers} href={voucherBatchHref(batchId, usageCode)} onClick={onClose}>Open its batch</MenuItem>}
          </MenuGroup>
        );
      })}
    </DropdownMenuPortal>
  );
}
