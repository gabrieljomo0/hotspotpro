"use client";

// The actions of one voucher, wherever it is shown: the button, its menu, and the pop-ups the menu opens.

import { useCallback, useState } from "react";
import { ChevronDown, MoreVertical } from "lucide-react";
import { ActiveUserActionsMenu } from "../active-users/ActiveUserActionsMenu";
import { getUserId } from "../active-users/userLinks";
import { useDashboard } from "../context/DashboardContext";
import { localizeAmountString } from "../shared/currency";
import type { Voucher } from "../shared/types";
import { ChangePackageDialog } from "./ChangePackageDialog";
import { GiveToAgentDialog, SendVoucherDialog } from "./UnusedVoucherDialogs";
import { AddDialog, useMayAdd } from "./VoucherAllowance";
import { voucherPrice } from "./voucherFile";
import { askRenew, VoucherMenu, type VoucherDialog } from "./VoucherMenu";
import { useCodeText, useVoucherRights } from "./voucherRights";
import { VoucherPrintPreview } from "./VoucherPrintPreview";

export function VoucherActions({ voucher, onDelete, inBatch = false, labelled = false }: {
  voucher: Voucher;
  onDelete: (code: string) => void;
  /** Its batch is the page being looked at: no link to it. */
  inBatch?: boolean;
  /** A button with the word Actions instead of three dots. */
  labelled?: boolean;
}) {
  const { users, voucherBatches, packages, renewUser, showToast } = useDashboard();
  const may = useMayAdd(voucher);
  const rights = useVoucherRights();
  const { usage } = useCodeText();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [dialog, setDialog] = useState<VoucherDialog | null>(null);
  const closeMenu = useCallback(() => setRect(null), []);
  const closeDialog = useCallback(() => setDialog(null), []);
  const customer = users.find((user) => user.voucherUsername === voucher.code);
  const batch = voucher.batchId ? voucherBatches.find((b) => b.id === voucher.batchId) : undefined;

  async function copyLogin() {
    try {
      await navigator.clipboard.writeText(voucher.password ? `Voucher: ${voucher.code}\nPassword: ${voucher.password}` : voucher.code);
      showToast("Login copied.");
    } catch {
      showToast("Could not copy. Select the code and copy it by hand.");
    }
  }

  return (
    <span className="whitespace-normal text-left">
      <button
        type="button"
        onClick={(event) => { const r = event.currentTarget.getBoundingClientRect(); setRect((now) => (now ? null : r)); }}
        aria-label={labelled ? `Actions for voucher ${voucher.code}` : "More actions"}
        aria-expanded={!!rect}
        data-testid={labelled ? "opened-voucher-actions" : undefined}
        className={labelled ? "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 text-sm font-bold text-on-primary hover:bg-primary-hover" : "rounded-lg p-2 text-muted hover:bg-soft hover:text-ink"}
      >
        {labelled ? <>Voucher actions <ChevronDown size={15} /></> : <MoreVertical size={16} />}
      </button>

      {rect && customer && (
        <ActiveUserActionsMenu userId={getUserId(customer)} anchorRect={rect} onClose={closeMenu} usageCode={usage && voucher.status !== "Available" ? voucher.code : undefined} batchId={inBatch ? undefined : voucher.batchId ?? undefined} onAdd={setDialog} onRenew={may.renew && rights.edit ? () => void askRenew(voucher, renewUser) : undefined} />
      )}
      {rect && !customer && (
        <VoucherMenu voucher={voucher} inBatch={inBatch} anchorRect={rect} onClose={closeMenu} onDialog={setDialog} onCopy={() => void copyLogin()} onDelete={() => onDelete(voucher.code)} />
      )}

      {dialog === "send" && <SendVoucherDialog voucher={voucher} onClose={closeDialog} />}
      {dialog === "agent" && <GiveToAgentDialog voucher={voucher} onClose={closeDialog} />}
      {(dialog === "time" || dialog === "data") && <AddDialog part={dialog} vouchers={[voucher]} onClose={closeDialog} />}
      {dialog === "package" && <ChangePackageDialog voucher={voucher} onClose={closeDialog} />}
      {dialog === "print" && (
        <VoucherPrintPreview
          title={`Print voucher ${voucher.code}`}
          items={[{ code: voucher.code, password: voucher.password, packageName: voucher.packageName, price: localizeAmountString(voucherPrice(voucher, batch, packages.find((p) => p.name === voucher.packageName))) }]}
          initialDesign={batch?.printDesign}
          onClose={closeDialog}
        />
      )}
    </span>
  );
}
