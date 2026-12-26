"use client";

// "Allow another phone": the customer's phone is lost or changed, so the next phone that types this one-phone
// voucher within a day gets it and the old phone is signed out (New features → voucher-move).
import { useState, type ReactNode } from "react";
import { Smartphone } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { canUse } from "../shared/features";
import { askConfirm } from "../shared/askConfirm";
import { useMe } from "../shared/useMe";

const send = async (code: string, stop: boolean): Promise<string | null> => {
  const response = await fetch("/api/customers/action", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, action: "move", ...(stop ? { stop: true } : {}) }) }).catch(() => null);
  if (response?.ok) return null;
  const body = (await response?.json().catch(() => null)) as { message?: string } | null;
  return body?.message ?? "Could not reach the server. Try again.";
};

export function AllowOtherPhone({ code, className, icon, onDone }: { code: string; className: string; icon?: ReactNode; onDone?: () => void }) {
  const { showToast, logActivity } = useDashboard();
  const me = useMe();
  const [busy, setBusy] = useState(false);
  if (!canUse(me, "voucher-move")) return null;

  async function allow() {
    const ok = await askConfirm(`Let another phone use voucher ${code}? For 24 hours, the next phone that types this voucher on the login page gets it, and the old phone is signed out.`, "Allow another phone", { calm: true });
    if (!ok) return;
    setBusy(true);
    const problem = await send(code, false);
    setBusy(false);
    if (problem) return showToast(problem);
    showToast(`Allowed. Now type ${code} on the new phone's login page, within 24 hours.`);
    logActivity("Voucher", `Allowed voucher ${code} on another phone.`);
    onDone?.();
  }

  return (
    <button type="button" disabled={busy} onClick={() => void allow()} data-testid="allow-other-phone" title="For a lost or changed phone: the next phone that types this voucher gets it" className={className}>
      {icon ?? <Smartphone size={15} />} Allow another phone
    </button>
  );
}

/** Shown until the new phone has signed in: what to do now, until when, and a way back. */
export function OtherPhoneAllowed({ code, until, byBusiness, onDone }: { code: string; until: string; byBusiness: boolean; onDone: () => void }) {
  const { showToast } = useDashboard();
  const [busy, setBusy] = useState(false);
  const end = new Date(until).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div data-testid="other-phone-allowed" className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2">
      <Smartphone size={18} className="tone-green shrink-0" />
      <p className="min-w-0 flex-1 basis-64">
        <strong className="tone-green">{byBusiness ? "Waiting for the new phone." : "The customer logged out, so another phone may use this voucher."}</strong>{" "}
        Connect the new phone to the Wi-Fi and type <strong className="font-mono text-ink">{code}</strong> on the login page, before {end}.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => { setBusy(true); const problem = await send(code, true); setBusy(false); showToast(problem ?? "Only the first phone can use this voucher again."); if (!problem) onDone(); }}
        className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-soft disabled:opacity-50"
      >
        Stop allowing
      </button>
    </div>
  );
}
