"use client";

// Pop-ups for one voucher nobody has used yet: send it to a customer's phone, or give it to an agent.

import { useHolderName } from "./voucherSide";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { whatsappHref } from "@/lib/portalBranding";
import { regionOf } from "@/lib/regions";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";

export const FIELD = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
export const PLAIN = "h-10 rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-50";
export const MAIN = "h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} data-testid="voucher-dialog" className="relative z-10 w-full max-w-md rounded-2xl bg-surface p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-base font-bold text-ink">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft"><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SendVoucherDialog({ voucher, onClose }: { voucher: Voucher; onClose: () => void }) {
  const { sendVoucherSms, voucherAction, showToast, branding } = useDashboard();
  const [country, setCountry] = useState<string>();
  useEffect(() => {
    let live = true;
    void fetch("/api/state/region", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: { country?: string } } | null) => { if (live) setCountry(doc?.value?.country); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  const [phone, setPhone] = useState(voucher.redeemerPhone ?? "");
  const [sold, setSold] = useState(false);
  const [busy, setBusy] = useState(false);
  const digits = phone.replace(/\D/g, "");
  const ready = digits.length >= 9 && !busy;
  const free = voucher.status !== "Available" || voucher.saleType === "Giveaway" || voucher.saleType === "Free Trial";
  // A local number starts with 0; WhatsApp needs the country's own code instead.
  const intl = digits.startsWith("0") && !phone.trim().startsWith("+") && !digits.startsWith("00") ? `${regionOf(country).dialCode}${digits.slice(1)}` : digits.replace(/^00/, "");
  const text = `${branding.businessName}: your WiFi voucher for ${voucher.packageName} is ${voucher.code}.${voucher.password ? ` Password: ${voucher.password}.` : ""} Join the WiFi and enter it on the login page.`;

  async function finish() {
    if (sold) await voucherAction([voucher.code], "sold");
    onClose();
  }
  async function sms() {
    setBusy(true);
    const result = await sendVoucherSms(voucher.code, phone.trim());
    showToast(result.message);
    if (result.ok) await finish();
    setBusy(false);
  }

  return (
    <Dialog title={`Send voucher ${voucher.code}`} onClose={onClose}>
      <label className="block text-sm font-semibold text-ink-2">
        Customer&apos;s phone number
        <input autoFocus type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0244123456" data-testid="send-phone" className={`${FIELD} mt-1.5 font-normal`} />
      </label>
      {!free && (
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={sold} onChange={(e) => setSold(e.target.checked)} data-testid="send-sold" className="h-4 w-4 accent-current" />
          The customer has paid: mark it as sold
        </label>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <a
          href={ready ? `${whatsappHref("", intl)}?text=${encodeURIComponent(text)}` : undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!ready}
          data-testid="send-whatsapp"
          onClick={(e) => { if (!ready) e.preventDefault(); else void finish(); }}
          className={`${PLAIN} inline-flex items-center ${ready ? "" : "cursor-not-allowed opacity-50"}`}
        >
          Open WhatsApp
        </a>
        <button type="button" disabled={!ready} onClick={() => void sms()} data-testid="send-sms" className={MAIN}>{busy ? "Sending…" : "Send SMS"}</button>
      </div>
    </Dialog>
  );
}

export function GiveToAgentDialog({ voucher, onClose }: { voucher: Voucher; onClose: () => void }) {
  const { agents, voucherBatches, voucherAction } = useDashboard();
  const [agentId, setAgentId] = useState("");
  const [busy, setBusy] = useState(false);
  const { holders } = useHolderName();
  const routerIps = voucherBatches.find((b) => b.id === voucher.batchId)?.routerIps ?? [];
  // Only agents on a router this voucher works on.
  const choices = agents.filter((a) => !holders(voucher).includes(a.id) && (a.isDefault || (a.status === "Active" && (!routerIps.length || [a.routerIp, ...(a.routerIps ?? [])].some((ip) => !!ip && routerIps.includes(ip))))));
  return (
    <Dialog title={`Give voucher ${voucher.code} to an agent`} onClose={onClose}>
      {choices.length === 0 ? (
        <p className="text-sm text-muted">No other active agent is on this voucher&apos;s router.</p>
      ) : (
        <>
          <select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent" data-testid="give-agent" className={FIELD}>
            <option value="">Choose an agent</option>
            {choices.map((a) => <option key={a.id} value={a.id}>{a.name}{a.isDefault ? ", agent portal" : ""}</option>)}
          </select>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
            <button
              type="button"
              disabled={!agentId || busy}
              data-testid="give-confirm"
              onClick={() => { setBusy(true); void voucherAction([voucher.code], "agent", { agentId }).then((ok) => { setBusy(false); if (ok) onClose(); }); }}
              className={MAIN}
            >
              Give voucher
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
