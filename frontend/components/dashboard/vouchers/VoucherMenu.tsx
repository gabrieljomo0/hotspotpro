"use client";

// The ⋮ menu of one voucher that is not on a router right now: what fits an unused one, one a customer
// is on, or one that has run out. (A customer who is signed in has ActiveUserActionsMenu.)

import { Ban, BarChart3, Clock, Copy, Database, Layers, Pause, Play, Printer, Repeat, RotateCcw, Send, Smartphone, Tag, Trash2, Undo2, Unlock, UserCheck } from "lucide-react";
import { AllowOtherPhone } from "../active-users/AllowOtherPhone";
import { voucherBatchHref, voucherUsageHref } from "../active-users/ActiveUserActionsMenu";
import { useDashboard } from "../context/DashboardContext";
import { MenuGroup, MenuIcon, MenuItem, menuItemClass } from "../shared/ActionMenu";
import { askConfirm, askWithTick } from "../shared/askConfirm";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import type { Voucher } from "../shared/types";
import { FreeVoucherItem } from "./freeVoucher";
import { useCodeText, useVoucherRights } from "./voucherRights";
import { isUsedUp } from "./usedUp";
import { voucherParts } from "./voucherLeft";

/** Was the customer to pay for it? Then a renewal is ticked to count; the business can always choose. */
export const isPaidFor = (v: Voucher) => v.saleType !== "Giveaway" && v.saleType !== "Free Trial";
export const COUNT_IT = "Count it in the revenue";

/** Renewing gives the package again, so it is asked first, with whether it was paid. */
export async function askRenew(voucher: Voucher, renew: (code: string, count: boolean) => Promise<boolean>) {
  const count = await askWithTick(`Renew voucher ${voucher.code}? The customer gets ${voucher.packageName} again, starting now.`, "Renew", { label: COUNT_IT, on: isPaidFor(voucher) });
  if (count !== null) await renew(voucher.code, count);
}

export type VoucherDialog = "send" | "agent" | "print" | "time" | "data" | "package";

export function VoucherMenu({ voucher, inBatch = false, anchorRect, onClose, onDialog, onCopy, onDelete }: {
  voucher: Voucher;
  inBatch?: boolean;
  anchorRect: DOMRect | null;
  onClose: () => void;
  onDialog: (kind: VoucherDialog) => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const { voucherAction, togglePauseUser, toggleBlockUser, renewUser, packages } = useDashboard();
  const rights = useVoucherRights();
  const { shown, usage } = useCodeText();
  const unused = voucher.status === "Available";
  const usedUp = isUsedUp(voucher);
  const started = !!voucher.activatedAtMs;
  // One that expired before anyone used it has nothing to add to.
  const live = !unused && (started || voucher.status === "Used");
  // Only the owner changes one nobody has used yet.
  const canChange = rights.edit && (live || (unused && rights.owner));
  const forSale = voucher.saleType !== "Giveaway" && voucher.saleType !== "Free Trial";
  const pkg = packages.find((p) => p.name === voucher.packageName);
  const { time: hasTime, data: hasData } = voucherParts(voucher, pkg);
  const does = (act: () => void) => () => { onClose(); act(); };
  const opens = (kind: VoucherDialog) => does(() => onDialog(kind));

  async function hold(action: "pause" | "block") {
    const lift = voucher.hold === (action === "pause" ? "paused" : "blocked");
    if (!lift && !unused) {
      const ok = await askConfirm(
        action === "pause" ? `Pause voucher ${voucher.code}? The customer cannot sign in until you resume it.` : `Block voucher ${voucher.code}? The customer cannot sign in until you unblock it.`,
        action === "pause" ? "Pause" : "Block",
      );
      if (!ok) return;
    }
    if (unused) void voucherAction([voucher.code], lift ? "unblock" : "block");
    else void (action === "pause" ? togglePauseUser : toggleBlockUser)(voucher.code);
  }

  return (
    <DropdownMenuPortal anchorRect={anchorRect} onClose={onClose} width={236} minSpace={400}>
      <div data-testid={unused ? "unused-menu" : "used-menu"}>
        <MenuGroup>
          {!unused && usage && <MenuItem icon={BarChart3} href={voucherUsageHref(voucher.code)} onClick={onClose}>Details, data &amp; sites</MenuItem>}
          {!unused && usage && <MenuItem icon={Printer} testId="menu-usage-print" href={voucherUsageHref(voucher.code, true)} onClick={onClose}>Print usage summary</MenuItem>}
          {shown && <MenuItem icon={Copy} onClick={does(onCopy)}>Copy login</MenuItem>}
          {voucher.batchId && !inBatch && <MenuItem icon={Layers} href={voucherBatchHref(voucher.batchId, voucher.code)} onClick={onClose}>Open its batch</MenuItem>}
        </MenuGroup>

        {!voucher.hold && !usedUp && (
          <MenuGroup>
            {rights.send && <MenuItem icon={Send} testId="menu-send" onClick={opens("send")}>{unused ? "Send SMS or WhatsApp" : "Send it again"}</MenuItem>}
            {!started && rights.print && <MenuItem icon={Printer} testId="menu-print" onClick={opens("print")}>Print</MenuItem>}
            {unused && rights.give && <MenuItem icon={UserCheck} testId="menu-agent" onClick={opens("agent")}>Give to an agent</MenuItem>}
            {unused && forSale && rights.sell && (
              <MenuItem
                icon={Tag}
                tone="green"
                testId="menu-sold"
                onClick={does(() => void askConfirm(`Mark voucher ${voucher.code} as sold? It counts in your revenue from now. The customer can still use it.`, "Mark as sold", { calm: true }).then((ok) => { if (ok) void voucherAction([voucher.code], "sold"); }))}
              >
                Mark as sold
              </MenuItem>
            )}
            {rights.sell && voucher.soldByHandMs && !started && !unused && <MenuItem icon={Undo2} testId="menu-unsold" onClick={does(() => void voucherAction([voucher.code], "unsold"))}>Not sold after all</MenuItem>}
          </MenuGroup>
        )}

        <MenuGroup><FreeVoucherItem voucher={voucher} onClose={onClose} /></MenuGroup>

        {canChange && pkg && (
          <MenuGroup>
            {usedUp && started && <MenuItem icon={RotateCcw} tone="green" testId="menu-renew" onClick={does(() => void askRenew(voucher, renewUser))}>Renew</MenuItem>}
            {hasTime && <MenuItem icon={Clock} tone="green" testId="menu-time" onClick={opens("time")}>Extend voucher</MenuItem>}
            {hasData && <MenuItem icon={Database} tone="green" testId="menu-data" onClick={opens("data")}>Add data</MenuItem>}
            {!usedUp && <MenuItem icon={Repeat} testId="menu-package" onClick={opens("package")}>Change package</MenuItem>}
            {!usedUp && started && <div onClick={onClose}><AllowOtherPhone code={voucher.code} className={menuItemClass()} icon={<MenuIcon icon={Smartphone} />} /></div>}
          </MenuGroup>
        )}

        <MenuGroup>
          {rights.pause && live && !usedUp && voucher.hold !== "blocked" && (
            <MenuItem icon={voucher.hold ? Play : Pause} tone={voucher.hold ? "green" : "amber"} testId="menu-pause" onClick={does(() => void hold("pause"))}>{voucher.hold ? "Resume" : "Pause"}</MenuItem>
          )}
          {((unused && rights.block) || (live && !usedUp && rights.blockUsers)) && (
            <MenuItem icon={voucher.hold === "blocked" ? Unlock : Ban} tone={voucher.hold === "blocked" ? "green" : "red"} testId="menu-block" onClick={does(() => void hold("block"))}>{voucher.hold === "blocked" ? "Unblock" : "Block"}</MenuItem>
          )}
          {rights.remove && <MenuItem icon={Trash2} tone="red" testId="menu-delete" onClick={does(onDelete)}>Delete voucher</MenuItem>}
        </MenuGroup>
      </div>
    </DropdownMenuPortal>
  );
}
