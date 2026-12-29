"use client";

// Extra parts of the customer's login page, each switched on under Captive Portal → Customer Experience and
// Ads & Free Trial: advert, package list, where to buy, free trial and feedback.

import { useContext, useEffect, useState } from "react";
import { Gift, MapPin, MessageSquareText, Ticket } from "lucide-react";

import type { PackagePlan } from "@/app/portal/types";
import { sym } from "@/components/dashboard/shared/currency";
import { portalText } from "@/lib/portalText";
import { PortalBrandingContext } from "./PortalHeader";

export type TrialButton = { button: string; top: boolean; verifyPhone: boolean };

const pill = "flex w-full items-center justify-center gap-2 rounded-full border border-line-strong px-7 py-3 text-base font-semibold text-ink hover:bg-tint disabled:opacity-50";
const box = "h-12 w-full rounded-md border border-line-strong bg-transparent px-4 text-base text-ink outline-none placeholder:text-faint focus:border-ink";

async function post(path: string, token: string | null, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "x-hsp-rt": token } : {}) }, body: JSON.stringify(body) }).catch(() => null);
  const data = ((await response?.json().catch(() => null)) ?? {}) as { message?: string; code?: string; sent?: boolean };
  return { ok: !!response?.ok, data, problem: data.message ?? "Could not reach the service. Try again." };
}

/** The free trial: gives a voucher for this phone and signs in with it. With phone check, a texted code first. */
export function FreeTrial({ trial, token, mac, onCode }: { trial: TrialButton; token: string | null; mac: string; onCode: (code: string) => void }) {
  const brand = useContext(PortalBrandingContext);
  const t = (key: Parameters<typeof portalText>[1]) => portalText(brand.language, key);
  const [step, setStep] = useState<"button" | "phone" | "code">("button");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function ask(withCode = "") {
    setBusy(true);
    setProblem("");
    const r = await post("/api/portal/trial", token, { mac, phone, code: withCode });
    setBusy(false);
    if (!r.ok) setProblem(r.problem);
    else if (r.data.sent) setStep("code");
    else if (r.data.code) onCode(r.data.code);
  }

  return (
    <div className="space-y-3" data-testid="portal-trial">
      {step === "button" && (
        <button type="button" disabled={busy} onClick={() => (trial.verifyPhone ? setStep("phone") : void ask())} className={pill}>
          <Gift size={18} /> {trial.button}
        </button>
      )}
      {step === "phone" && (
        <>
          <input aria-label={t("phoneNumber")} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("phoneNumber")} className={box} />
          <button type="button" disabled={busy || !phone.trim()} onClick={() => void ask()} className={pill}>{t("sendCode")}</button>
        </>
      )}
      {step === "code" && (
        <>
          <input aria-label={t("codeFromText")} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("codeFromText")} className={box} />
          <button type="button" disabled={busy || !code.trim()} onClick={() => void ask(code)} className={pill}><Gift size={18} /> {trial.button}</button>
        </>
      )}
      {problem && <p role="alert" className="text-center text-sm text-[#b42318]">{problem}</p>}
    </div>
  );
}

type Reward = { packageName: string; earnBy: "hours" | "vouchers" | "percent"; have: number; goal: number; ready: boolean };

/** A returning phone: how far it is to its free voucher, and the button that uses it. */
export function RewardOffer({ token, mac, onCode }: { token: string | null; mac: string; onCode: (code: string) => void }) {
  const brand = useContext(PortalBrandingContext);
  const t = (key: Parameters<typeof portalText>[1]) => portalText(brand.language, key);
  const [reward, setReward] = useState<Reward | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let gone = false;
    if (mac && token) void post("/api/portal/reward", token, { mac }).then((r) => { if (!gone && r.ok) setReward((r.data as { reward?: Reward | null }).reward ?? null); });
    return () => { gone = true; };
  }, [mac, token]);
  if (!reward || (!reward.ready && !(reward.have > 0))) return null;
  const amount = (n: number) => (reward.earnBy === "percent" ? `${sym()} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : String(Math.floor(n)));
  async function take() {
    setBusy(true);
    setProblem("");
    const r = await post("/api/portal/reward", token, { mac, claim: true });
    setBusy(false);
    if (r.ok && r.data.code) onCode(r.data.code);
    else setProblem(r.problem);
  }
  return (
    <div data-testid="portal-reward">
      {reward.ready ? (
        <button type="button" disabled={busy} onClick={() => void take()} className={pill}><Gift size={18} /> {t("rewardReady")} ({reward.packageName})</button>
      ) : (
        <div className="rounded-lg bg-soft px-4 py-3">
          <p className="flex justify-between gap-3 text-sm text-ink-2"><span className="flex items-center gap-1.5"><Gift size={15} /> {t("rewardAt")} ({reward.packageName})</span><b className="tabular-nums text-ink">{amount(reward.have)} / {amount(reward.goal)}</b></p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (reward.have / reward.goal) * 100)}%` }} /></div>
        </div>
      )}
      {problem && <p role="alert" className="mt-2 text-center text-sm text-[#b42318]">{problem}</p>}
    </div>
  );
}

/** The business's adverts. More than one: they take turns. */
export function PortalAdvert() {
  const { advert, adverts } = useContext(PortalBrandingContext);
  const all = [...(advert ? [advert] : []), ...(adverts ?? [])];
  const count = all.length;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (count < 2) return;
    const timer = window.setInterval(() => setTurn((n) => n + 1), 6000);
    return () => window.clearInterval(timer);
  }, [count]);
  const now = all[turn % Math.max(1, count)];
  if (!now) return null;
  return (
    <div className="overflow-hidden rounded-xl bg-soft text-center" data-testid="portal-advert">
      {now.image && <img src={now.image} alt={now.text || "Advert"} className="max-h-56 w-full object-cover" />}
      {now.text && <p className="px-3 py-3 text-sm font-semibold text-ink">{now.text}</p>}
      {count > 1 && (
        <div className="flex justify-center gap-1 pb-1">
          {all.map((_, i) => (
            <button key={i} type="button" aria-label={`Advert ${i + 1}`} aria-current={i === turn % count} onClick={() => setTurn(i)} className="p-1.5">
              <span className={`block h-1.5 w-1.5 rounded-full ${i === turn % count ? "bg-ink" : "bg-line-strong"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PortalPackages({ plans, onBuy }: { plans: PackagePlan[]; onBuy: (id: string) => void }) {
  const brand = useContext(PortalBrandingContext);
  const t = (key: Parameters<typeof portalText>[1]) => portalText(brand.language, key);
  const buy = brand.allowOnlinePurchases !== false;
  if (brand.showPackages !== true || plans.length === 0) return null;
  return (
    <div data-testid="portal-packages">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-muted"><Ticket size={13} /> {t("packages")}</p>
      <ul className="space-y-1.5">
        {plans.map((p) => (
          <li key={p.id}>
            <button type="button" disabled={!buy} onClick={() => onBuy(p.id)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5 text-left text-sm enabled:hover:bg-tint">
              <span className="min-w-0">
                <span className="font-semibold text-ink">{p.name}</span>
                {brand.showTime && <span className="text-muted"> · {p.validity}</span>}
                {brand.showDevices && <span className="block text-xs text-muted">{t("devices")}: {p.devices ?? 1}</span>}
              </span>
              <span className="shrink-0 font-bold text-ink">{sym()} {p.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Where printed vouchers are sold, and this phone's MAC address for the attendant. */
export function PortalPlace({ mac }: { mac: string }) {
  const brand = useContext(PortalBrandingContext);
  return (
    <>
      {brand.voucherPlace && (
        <p className="flex items-start gap-2 rounded-lg bg-soft px-3 py-2.5 text-sm text-ink-2" data-testid="portal-place">
          <MapPin size={15} className="mt-0.5 shrink-0" /> {brand.voucherPlace}
        </p>
      )}
      {brand.showMac && mac && <p className="text-center text-xs text-muted" data-testid="portal-mac">MAC: {mac}</p>}
    </>
  );
}

export function PortalFeedback({ token }: { token: string | null }) {
  const brand = useContext(PortalBrandingContext);
  const t = (key: Parameters<typeof portalText>[1]) => portalText(brand.language, key);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!brand.showFeedback) return null;
  async function send() {
    setBusy(true);
    const r = await post("/api/portal/feedback", token, { message });
    setBusy(false);
    setNote(r.ok ? t("feedbackThanks") : r.problem);
    if (r.ok) {
      setMessage("");
      setOpen(false);
    }
  }
  return (
    <div className="space-y-2 text-center text-sm" data-testid="portal-feedback">
      {!open && (
        <button type="button" onClick={() => { setNote(""); setOpen(true); }} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline">
          <MessageSquareText size={14} /> {t("feedback")}
        </button>
      )}
      {open && (
        <>
          <textarea aria-label={t("feedback")} value={message} maxLength={500} rows={3} onChange={(e) => setMessage(e.target.value)} className="w-full rounded-md border border-line-strong bg-transparent px-4 py-3 text-base text-ink outline-none focus:border-ink" />
          <button type="button" disabled={busy || !message.trim()} onClick={() => void send()} className={pill}>{t("sendFeedback")}</button>
        </>
      )}
      {note && <p role="status" className="text-muted">{note}</p>}
    </div>
  );
}
