"use client";

// "Allow another phone": the customer's phone is lost or changed, so the next phone that types this one-phone
// voucher within a day gets it and the old phone is signed out (New features → voucher-move).
import { useState, type ReactNode } from "react";
import { Smartphone } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { canUse } from "../shared/features";
import { useMe } from "../shared/useMe";

export function AllowOtherPhone({ code, className, icon }: { code: string; className: string; icon?: ReactNode }) {
  const { showToast, logActivity } = useDashboard();
  const me = useMe();
  const [busy, setBusy] = useState(false);
  if (!canUse(me, "voucher-move")) return null;

  async function allow() {
    setBusy(true);
    const response = await fetch("/api/customers/action", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, action: "move" }) }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { message?: string } | null;
    setBusy(false);
    if (!response?.ok) return showToast(body?.message ?? "Could not reach the server. Try again.");
    showToast("Type this voucher on the new phone within 24 hours. The old phone is then signed out.");
    logActivity("Voucher", `Allowed voucher ${code} on another phone.`);
  }

  return (
    <button type="button" disabled={busy} onClick={() => void allow()} data-testid="allow-other-phone" title="For a lost or changed phone: the next phone that types this voucher gets it" className={className}>
      {icon ?? <Smartphone size={15} />} Allow another phone
    </button>
  );
}
