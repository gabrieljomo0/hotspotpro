"use client";

// The customer's time or data is about to finish, or just did: a small window with what is left, Top up (adds to
// the voucher in use) and Buy more. On the login page the phone itself says whose voucher it is; on the
// "You're connected" page it is the voucher signed in with, and Top up and Auto renew are always there.

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, Hourglass, LoaderCircle, RefreshCw, Smartphone } from "lucide-react";

import { formatMoney } from "@/app/portal/utils";
import { dataText } from "@/lib/dataSize";
import { portalText, type PortalTextKey } from "@/lib/portalText";
import { OtpBox, TransferBox } from "./PayBoxes";
import { payCountry, type TransferDetails } from "./payCountry";
import { ModalShell } from "./PortalFormControls";
import { PortalBrandingContext } from "./PortalHeader";

type View = {
  code: string;
  packageName: string;
  secondsLeft: number | null;
  bytesLeft: number | null;
  finished: boolean;
  low: "time" | "data" | null;
  packages: { id: string; name: string; price: number; gives: string }[];
  waiting: { reference: string; auto: boolean; phone: string } | null;
  autoRenew: { on: boolean; phone: string | null } | null;
};
type Payment = { status?: string; reason?: string; otp?: boolean; mode?: string; transfer?: TransferDetails };

function span(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return [d && `${d} d`, h && `${h} h`, (m || (!d && !h)) && `${Math.max(1, m)} min`].filter(Boolean).slice(0, 2).join(" ");
}

/** "Auto renew" with what it does, for the buy form and the top-up form. */
export function AutoRenewTick({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  const { language } = useContext(PortalBrandingContext);
  return (
    <label data-testid="auto-renew" className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-focus" />
      <span>
        <b className="block text-sm text-link">{portalText(language, "autoRenew")}</b>
        <span className="block text-xs text-muted">{portalText(language, "autoRenewHelp")}</span>
      </span>
    </label>
  );
}

const main = "pt-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-base font-bold disabled:opacity-50";
const mainStyle = { background: "var(--pt-accent)", color: "var(--pt-on-accent)" };
const second = "flex w-full items-center justify-center gap-2 rounded-xl border border-line-strong px-4 py-3.5 text-base font-bold text-ink";

export function RunningOut({ token, mac, code, inline = false, onBuyMore, onAdded }: { token: string; mac?: string; code?: string; inline?: boolean; onBuyMore: () => void; onAdded?: () => void }) {
  const { language } = useContext(PortalBrandingContext);
  const t = (key: PortalTextKey) => portalText(language, key);
  const [view, setView] = useState<View | null>(null);
  const [step, setStep] = useState<"closed" | "tell" | "pay" | "wait" | "done" | "back">("closed");
  const [packageId, setPackageId] = useState("");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState("");
  const [auto, setAuto] = useState(false);
  const [reference, setReference] = useState("");
  const [payment, setPayment] = useState<Payment | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  // Closed by the customer: not opened again by itself.
  const dismissed = useRef(false);

  const ask = useCallback(async (extra: Record<string, unknown> = {}) => {
    const r = await fetch("/api/portal/running-out", { method: "POST", headers: { "Content-Type": "application/json", "x-hsp-rt": token }, body: JSON.stringify({ ...(code ? { code } : { mac }), ...extra }) }).catch(() => null);
    return { ok: !!r?.ok, body: ((await r?.json().catch(() => null)) ?? {}) as { view?: View | null; message?: string } };
  }, [token, code, mac]);

  // Now and every minute: little left opens the window by itself, once.
  useEffect(() => {
    let gone = false;
    const look = async () => {
      const { ok, body } = await ask();
      if (gone || !ok) return;
      const v = body.view ?? null;
      setView(v);
      if (v && !v.low && !v.finished && !v.waiting) dismissed.current = false;
      if (v && !dismissed.current && (v.low || v.finished || v.waiting)) setStep((now) => (now === "closed" ? "tell" : now));
    };
    void look();
    const timer = window.setInterval(() => void look(), 60_000);
    return () => { gone = true; window.clearInterval(timer); };
  }, [ask]);

  // While a payment waits (the customer's own, or auto renew's): watch it until it is paid or not.
  const watching = step === "wait" ? reference : step === "tell" ? view?.waiting?.reference ?? "" : "";
  useEffect(() => {
    if (!watching) return;
    let gone = false;
    const timer = window.setInterval(async () => {
      const r = await fetch(`/api/portal/purchase/${watching}`).catch(() => null);
      const body = (await r?.json().catch(() => null)) as Payment | null;
      if (gone || !r?.ok || !body) return;
      setPayment(body);
      if (body.status === "paid") {
        window.clearInterval(timer);
        setStep("done");
        onAdded?.();
        void ask().then((a) => { if (!gone && a.ok) setView(a.body.view ?? null); });
      } else if (body.status === "failed" || body.status === "expired") {
        window.clearInterval(timer);
        setProblem(body.reason ?? "The payment did not go through.");
        setPayment(null);
        setView((v) => (v ? { ...v, waiting: null } : v));
        setStep((now) => (now === "wait" ? "pay" : now));
      }
    }, 2500);
    return () => { gone = true; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onAdded is a new function on every render
  }, [watching, ask]);

  if (!view) return null;
  const methods = payCountry()?.methods ?? [];
  const chosen = view.packages.find((p) => p.id === packageId) ?? view.packages[0];
  const canTopUp = view.packages.length > 0;
  const left = view.low === "data" ? dataText(view.bytesLeft ?? 0) : view.secondsLeft !== null ? span(view.secondsLeft) : dataText(view.bytesLeft ?? 0);
  const close = () => { dismissed.current = true; setProblem(""); setStep("closed"); };
  const openPay = () => { setProblem(""); setAuto(view.autoRenew?.on ?? false); setStep("pay"); };

  async function pay() {
    if (!chosen) return;
    setBusy(true);
    setProblem("");
    const r = await fetch("/api/portal/purchase", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hsp-rt": token },
      body: JSON.stringify({ packageId: chosen.id, phone, buyerType: "self", topUp: code ? { code } : { mac }, autoRenew: auto && !!view?.autoRenew, method: methods.length ? method || methods[0].id : undefined }),
    }).catch(() => null);
    const body = ((await r?.json().catch(() => null)) ?? {}) as { reference?: string; message?: string };
    setBusy(false);
    if (!r?.ok || !body.reference) return setProblem(body.message ?? "Could not reach the service. Try again.");
    setPayment(null);
    setReference(body.reference);
    setStep("wait");
  }

  async function goOn() {
    if (code) return close();
    setBusy(true);
    const { ok, body } = await ask({ action: "continue" });
    setBusy(false);
    if (ok) setStep("back");
    else setProblem(body.message ?? "Could not reach the service. Try again.");
  }

  async function switchAuto(on: boolean) {
    setBusy(true);
    const { ok, body } = await ask({ action: "auto", on });
    setBusy(false);
    if (ok) setView(body.view ?? view);
    else setProblem(body.message ?? "Could not reach the service. Try again.");
  }

  const decide = (outcome: "pay" | "fail") => fetch(`/api/portal/purchase/${watching}/sandbox`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome }) }).catch(() => undefined);
  async function sendOtp(otp: string) {
    const r = await fetch(`/api/portal/purchase/${watching}/otp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ otp }) }).catch(() => null);
    const body = ((await r?.json().catch(() => null)) ?? {}) as { message?: string };
    if (!r?.ok) return body.message ?? "Could not reach the service. Try again.";
    setPayment((p) => ({ ...p, otp: false }));
    return "";
  }
  const waitingFor = (
    <>
      {payment?.transfer && <TransferBox transfer={payment.transfer} />}
      {payment?.otp && <OtpBox onOtp={sendOtp} />}
      {payment?.mode === "sandbox" && (
        <div data-testid="sandbox-box" className="rounded-xl border border-line p-3 text-left">
          <p className="text-xs font-bold text-ink-2">Test mode: no real money is taken</p>
          <div className="mt-2 flex gap-2">
            <button type="button" data-testid="sandbox-approve" onClick={() => void decide("pay")} className="flex-1 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-on-primary">Approve payment</button>
            <button type="button" data-testid="sandbox-decline" onClick={() => void decide("fail")} className="flex-1 rounded-lg border border-line-strong px-3 py-2 text-sm font-bold text-ink-2">Decline</button>
          </div>
        </div>
      )}
    </>
  );
  const wrong = problem && <p role="alert" className="rounded-xl border border-red-200 p-3 text-sm text-[#b42318]">{problem}</p>;

  return (
    <>
      {inline && canTopUp && (
        <div className="space-y-3">
          <button type="button" data-testid="top-up-open" onClick={openPay} className={second}>{t("topUp")}</button>
          {view.autoRenew && (view.autoRenew.phone || view.autoRenew.on) && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3" data-testid="auto-renew-row">
              <span className="min-w-0">
                <b className="flex items-center gap-2 text-sm text-ink"><RefreshCw size={15} /> {t("autoRenew")}</b>
                <span className="block text-xs text-muted">{t("autoRenewAsks")} {view.autoRenew.phone}</span>
              </span>
              <button type="button" role="switch" aria-checked={view.autoRenew.on} aria-label={t("autoRenew")} disabled={busy} onClick={() => void switchAuto(!view.autoRenew?.on)} className={`relative h-6 w-11 shrink-0 rounded-full transition ${view.autoRenew.on ? "bg-emerald-500" : "bg-line"}`}>
                <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${view.autoRenew.on ? "translate-x-5" : "translate-x-0.5"}`} />
              </button>
            </div>
          )}
          {step === "closed" && wrong}
        </div>
      )}

      {step !== "closed" && (
        <ModalShell title={step === "pay" || step === "wait" ? t("topUp") : step === "done" ? t("topUp") : step === "back" ? t("connecting") : view.finished ? t("lowDone") : t("lowTitle")} onClose={close} preventClose={step === "wait"}>
          <div className="space-y-4" data-testid={`running-out-${step}`}>
            {step === "tell" && (
              <>
                <div className="flex items-center gap-4 rounded-2xl bg-soft p-4">
                  <Hourglass size={30} className="shrink-0 text-ink" />
                  <div className="min-w-0">
                    <p className="text-2xl font-black leading-tight text-ink" data-testid="running-out-left">{view.finished ? view.packageName : `${left} ${t("lowLeft")}`}</p>
                    <p className="text-sm text-muted">{view.finished ? "" : `${view.packageName} · `}{view.code}</p>
                  </div>
                </div>
                {view.waiting && (
                  <p className="flex items-start gap-2 rounded-xl border border-line p-3 text-sm text-ink"><LoaderCircle size={17} className="mt-0.5 shrink-0 animate-spin" /> {view.waiting.auto ? t("autoRenewWaiting") : t("approve")} {view.waiting.auto && view.waiting.phone}</p>
                )}
                {view.waiting && waitingFor}
                {wrong}
                {canTopUp && !view.waiting && (
                  <div>
                    <button type="button" data-testid="top-up" onClick={openPay} className={main} style={mainStyle}>{t("topUp")}</button>
                    <p className="mt-1.5 text-center text-xs text-muted">{t("topUpHelp")}</p>
                  </div>
                )}
                <button type="button" data-testid="buy-more" onClick={() => { close(); onBuyMore(); }} className={second}>{t("buyMoreShort")}</button>
                <button type="button" data-testid="continue" disabled={busy} onClick={() => (view.finished ? close() : void goOn())} className="block w-full py-1 text-center text-sm font-semibold text-muted underline underline-offset-4">{view.finished ? t("lowClose") : t("lowContinue")}</button>
              </>
            )}

            {step === "pay" && (
              <>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("packages")}>
                  {view.packages.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={chosen?.id === p.id} onClick={() => setPackageId(p.id)} className={`rounded-xl border p-3 text-left ${chosen?.id === p.id ? "border-focus bg-tint ring-2 ring-focus" : "border-line"}`}>
                      <span className="block truncate text-sm font-bold text-link">{p.name}</span>
                      <span className="block text-xl font-black text-link">{formatMoney(p.price)}</span>
                      <span className="block text-xs text-muted">+ {p.gives}</span>
                    </button>
                  ))}
                </div>
                {methods.length > 1 && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="How you pay">
                    {methods.map((m) => <button key={m.id} type="button" aria-pressed={(method || methods[0].id) === m.id} onClick={() => setMethod(m.id)} className={`rounded-xl border px-4 py-2.5 text-sm font-black text-link ${(method || methods[0].id) === m.id ? "border-focus bg-tint ring-2 ring-focus" : "border-line-strong"}`}>{m.name}</button>)}
                  </div>
                )}
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-link">{t("phoneNumber")}</span>
                  <span className="relative block">
                    <Smartphone size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
                    <input data-testid="top-up-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, "").slice(0, 16))} className="w-full rounded-xl border border-line-strong bg-surface py-3.5 pl-12 pr-4 text-base text-link outline-none focus:border-focus" />
                  </span>
                </label>
                {view.autoRenew && <AutoRenewTick checked={auto} onChange={setAuto} />}
                {wrong}
                <button type="button" data-testid="top-up-pay" disabled={busy || !chosen || phone.replace(/\D/g, "").length < 9} onClick={() => void pay()} className={main} style={mainStyle}>
                  {busy && <LoaderCircle size={18} className="animate-spin" />} {t("payNow")} {chosen && formatMoney(chosen.price)}
                </button>
              </>
            )}

            {step === "wait" && (
              <div className="space-y-4 py-4 text-center">
                <LoaderCircle size={44} className="mx-auto animate-spin text-ink" />
                {!payment?.transfer && !payment?.otp && <p className="text-lg font-bold text-ink">{t("approve")}</p>}
                {waitingFor}
              </div>
            )}

            {(step === "done" || step === "back") && (
              <div className="space-y-3 py-4 text-center">
                <CheckCircle2 size={48} className="mx-auto text-[#067647]" />
                <p className="text-lg font-bold text-ink">{step === "done" ? t("added") : t("lowBack")}</p>
                {!inline && <p className="text-sm text-muted">{t("addedHelp")}</p>}
                <button type="button" onClick={close} className={second}>OK</button>
              </div>
            )}
          </div>
        </ModalShell>
      )}
    </>
  );
}
