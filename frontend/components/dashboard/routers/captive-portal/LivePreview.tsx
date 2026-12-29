"use client";

// A working copy of the customer login page inside a phone frame. It reads
// the settings being edited, so every change shows up at once, and every
// button does what it will do for a real customer:
//   - log in with a voucher (checked against your real vouchers)
//   - pick / buy a package online (mobile-money steps)
//   - start a free trial (one click or phone verification, with limits)
//   - apply as a reseller, send feedback
//   - connected screen with a running timer and the redirect
// It is a sandbox: nothing here uses up a real voucher or saves any data.
// "Reset" puts the page back to a fresh device.

import { packageLimitText } from "@/components/dashboard/packages/duration";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  KeyRound,
  UserRound,
  Ticket,
  ShoppingCart,
  UsersRound,
  MessageSquareText,
  Smartphone,
  RotateCcw,
  ArrowLeft,
  Check,
  Wifi,
  Gift,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { CaptivePortalConfig, Package } from "@/components/dashboard/shared/types";
import { themeWithOverrides } from "@/lib/portalThemes";
import { DEFAULT_LOGIN_BUTTON, DEFAULT_TAGLINE, socialHref, telHref, webHref, whatsappHref } from "@/lib/portalBranding";
import { ENGLISH_DEFAULTS } from "@/lib/portalText";

/** A box like the sign-in page's: the field name sits inside, then moves up onto the border while typing. */
function FloatField({
  label, value, onChange, type = "text", testId, inputMode, bg,
}: {
  label: string; value: string; onChange: (v: string) => void; type?: string; testId?: string;
  inputMode?: "text" | "tel"; bg: string;
}) {
  return (
    <label className="relative block">
      <input
        data-testid={testId}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={inputMode}
        autoComplete="off"
        placeholder=" "
        className="peer h-12 w-full rounded-md border border-line-strong bg-transparent px-3.5 text-sm outline-none placeholder:text-transparent focus:border-current focus:ring-1 focus:ring-current"
      />
      <span
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 px-1 text-sm opacity-60 transition-all peer-focus:top-0 peer-focus:text-[10px] peer-focus:opacity-100 peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:text-[10px]"
        style={{ background: bg }}
      >
        {label}
      </span>
    </label>
  );
}

type Screen = "login" | "buy" | "pay" | "bought" | "otp" | "reseller" | "feedback" | "sent" | "connected";

type Session = { packageName: string; validity: string; down: string; up: string; devices: number; source: string };

const COOLDOWN_TEXT = "You have used your free trials. You can try again after the cooldown (24 hours).";

function digits(value: string) {
  return value.replace(/\D/g, "");
}

// 0241234567, 241234567 and +233241234567 all mean the same number.
function normalizePhone(value: string) {
  let d = digits(value);
  if (d.startsWith("233")) d = d.slice(3);
  if (d.length === 9) d = `0${d}`;
  return d;
}

function validPhone(value: string) {
  const d = normalizePhone(value);
  return d.length === 10 && d.startsWith("0");
}

function networkOf(value: string) {
  const prefix = normalizePhone(value).slice(0, 3);
  if (["024", "054", "055", "059", "053"].includes(prefix)) return "MTN MoMo";
  if (["020", "050"].includes(prefix)) return "Telecel Cash";
  if (["026", "056", "027", "057"].includes(prefix)) return "AirtelTigo Money";
  return "";
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

function clock(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function LivePreview({
  config,
  businessName,
}: {
  config: CaptivePortalConfig;
  businessName: string;
}) {
  const theme = themeWithOverrides(config.template, config.primaryColorOverride, {
    page: config.secondaryColorOverride,
    header: config.headerColorOverride,
    ink: config.textColorOverride,
    corner: config.cornerStyle,
  });
  const { packages, vouchers } = useDashboard();
  const displayName = config.businessNameOverride.trim() || businessName;
  const displayLogo = config.logoText.trim() || displayName.slice(0, 2).toUpperCase();
  const visiblePackages = packages.filter((p) => p.status === "Active").slice(0, 3);
  const shownPackages = visiblePackages.length > 0 ? visiblePackages : packages.slice(0, 3);

  const [screen, setScreen] = useState<Screen>("login");
  const [poweredClosed, setPoweredClosed] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [redirectIn, setRedirectIn] = useState<number | null>(null);

  // Things that belong to "this device" and survive going back to the login page.
  const [trialsUsed, setTrialsUsed] = useState(0);
  const [activated, setActivated] = useState<string[]>([]);
  const [boughtCodes, setBoughtCodes] = useState<Array<{ code: string; password: string; packageName: string }>>([]);

  // Buy flow
  const [buyPackage, setBuyPackage] = useState<Package | null>(null);
  const [buyPhone, setBuyPhone] = useState("");
  const [otherDevice, setOtherDevice] = useState(false);
  const [deviceMac, setDeviceMac] = useState("");
  const [paidCode, setPaidCode] = useState<{ code: string; password: string } | null>(null);

  // Trial verification
  const [otpSent, setOtpSent] = useState("");
  const [otpEntered, setOtpEntered] = useState("");

  // Reseller / feedback
  const [resellerName, setResellerName] = useState("");
  const [resellerPhone, setResellerPhone] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sentMessage, setSentMessage] = useState("");

  const timers = useRef<number[]>([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);
  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms));
  }

  // Running clock while connected, and the redirect countdown.
  useEffect(() => {
    if (screen !== "connected") return;
    setElapsed(0);
    const tick = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(tick);
  }, [screen]);
  useEffect(() => {
    const seconds = config.successAutoCloseSeconds ?? 0;
    if (screen !== "connected" || seconds <= 0) {
      setRedirectIn(null);
      return;
    }
    setRedirectIn(seconds);
    const tick = window.setInterval(() => setRedirectIn((value) => (value === null || value <= 0 ? 0 : value - 1)), 1000);
    return () => window.clearInterval(tick);
  }, [screen, config.successAutoCloseSeconds]);

  function reset() {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setScreen("login");
    setCode("");
    setPassword("");
    setPhone("");
    setError("");
    setNotice("");
    setSession(null);
    setTrialsUsed(0);
    setActivated([]);
    setBoughtCodes([]);
    setBuyPackage(null);
    setBuyPhone("");
    setOtherDevice(false);
    setDeviceMac("");
    setPaidCode(null);
    setOtpSent("");
    setOtpEntered("");
    setSentMessage("");
  }

  function goLogin() {
    setError("");
    setScreen("login");
  }

  function connect(packageName: string, source: string) {
    const pkg = packages.find((p) => p.name === packageName);
    setSession({
      packageName,
      validity: pkg ? packageLimitText(pkg) : "",
      down: pkg?.download ?? "",
      up: pkg?.upload ?? "",
      devices: pkg?.devices ?? 1,
      source,
    });
    setError("");
    setScreen("connected");
  }

  function phoneProblem(): string {
    if (config.phoneCollectionOnActivation === "Required" && !phone.trim()) return "Enter your phone number to continue.";
    if (phone.trim() && !validPhone(phone)) return "That phone number doesn't look right. Use 10 digits, like 024 123 4567.";
    return "";
  }

  function handleLogin(event: FormEvent) {
    event.preventDefault();
    setError("");
    const typed = code.trim().toUpperCase();
    if (!typed) {
      setError(config.authMethod === "PIN Only" ? "Enter your PIN." : "Enter your voucher username.");
      return;
    }
    if (config.authMethod !== "PIN Only" && !password.trim()) {
      setError("Enter your voucher password.");
      return;
    }
    const bad = phoneProblem();
    if (bad) {
      setError(bad);
      return;
    }

    const bought = boughtCodes.find((b) => b.code === typed);
    if (bought) {
      if (config.authMethod !== "PIN Only" && bought.password !== password.trim()) {
        setError("The password is incorrect.");
        return;
      }
      setActivated((list) => (list.includes(typed) ? list : [...list, typed]));
      connect(bought.packageName, "Bought online");
      return;
    }

    const voucher = vouchers.find((v) => v.code.toUpperCase() === typed);
    if (!voucher) {
      setError("That voucher wasn't found. Check it and try again.");
      return;
    }
    if (config.authMethod !== "PIN Only" && voucher.password !== null && voucher.password !== password.trim()) {
      setError("The password is incorrect.");
      return;
    }
    if (voucher.status === "Expired") {
      setError("This voucher has expired.");
      return;
    }
    if (voucher.status === "Used") {
      setError("This voucher has already been used.");
      return;
    }
    setActivated((list) => (list.includes(typed) ? list : [...list, typed]));
    connect(voucher.packageName, "Voucher");
  }

  // ---- Free trial -------------------------------------------------------
  const trialLimit = Math.max(1, config.freeTrialsPerDevice || 1);
  const trialPackage = packages.find((p) => p.freeTrial);

  function startTrial() {
    setError("");
    setNotice("");
    if (trialsUsed >= trialLimit) {
      setError(config.freeTrialCooldownEnabled ? COOLDOWN_TEXT : config.freeTrialBlockMessage || "Free trial is no longer available on this device.");
      return;
    }
    if (config.freeTrialMode === "Phone verification") {
      setScreen("otp");
      return;
    }
    grantTrial();
  }

  function grantTrial() {
    setTrialsUsed((n) => n + 1);
    const pkg = trialPackage;
    setSession({
      packageName: pkg ? pkg.name : "Free Trial",
      validity: pkg ? packageLimitText(pkg) : "10 minutes",
      down: pkg?.download ?? "2 Mbps",
      up: pkg?.upload ?? "1 Mbps",
      devices: 1,
      source: "Free trial",
    });
    setScreen("connected");
  }

  function sendOtp() {
    setError("");
    if (!validPhone(phone)) {
      setError("Enter a valid phone number to get your code.");
      return;
    }
    setOtpSent(String(1000 + Math.floor(Math.random() * 9000)));
    setOtpEntered("");
  }

  function verifyOtp() {
    if (otpEntered.trim() !== otpSent) {
      setError("That code is not right. Try again.");
      return;
    }
    setError("");
    setOtpSent("");
    grantTrial();
  }

  // ---- Buying -----------------------------------------------------------
  function openBuy(pkg: Package) {
    setBuyPackage(pkg);
    setError("");
    setNotice("");
    setPaidCode(null);
    setScreen("buy");
  }

  function pay(event: FormEvent) {
    event.preventDefault();
    if (!buyPackage) return;
    if (!validPhone(buyPhone)) {
      setError("Enter the mobile-money number to pay with.");
      return;
    }
    if (otherDevice && !/^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/.test(deviceMac.trim())) {
      setError("Enter the other device's MAC address, like A4:C3:F0:12:34:56.");
      return;
    }
    setError("");
    setScreen("pay");
    later(() => {
      const fresh = { code: randomCode(), password: randomCode().slice(0, 4) };
      setPaidCode(fresh);
      setBoughtCodes((list) => [...list, { ...fresh, packageName: buyPackage.name }]);
      setScreen("bought");
    }, 1800);
  }

  function connectBought() {
    if (!paidCode || !buyPackage) return;
    if (otherDevice) {
      setSentMessage(`Done. ${buyPackage.name} is active on the device ${deviceMac.trim().toUpperCase()}.`);
      setScreen("sent");
      return;
    }
    setActivated((list) => [...list, paidCode.code]);
    connect(buyPackage.name, "Bought online");
  }

  // ---- Reseller / feedback ---------------------------------------------
  function sendReseller(event: FormEvent) {
    event.preventDefault();
    if (!resellerName.trim() || !validPhone(resellerPhone)) {
      setError("Enter your name and a valid phone number.");
      return;
    }
    setError("");
    setSentMessage("Thanks! Your agent application was sent. You'll get an SMS once it's reviewed.");
    setScreen("sent");
  }

  function sendFeedback(event: FormEvent) {
    event.preventDefault();
    if (!feedback.trim()) {
      setError("Write a few words first.");
      return;
    }
    setError("");
    setFeedback("");
    setSentMessage("Thank you for your feedback.");
    setScreen("sent");
  }

  // ---- Pieces -----------------------------------------------------------
  const buttonColor = "bg-[var(--pv-accent)] text-[var(--pv-on-accent)] hover:opacity-90";
  const fieldClass = "flex h-12 items-center gap-2 rounded-md border border-line-strong bg-transparent px-3 focus-within:border-current";
  // The card colour, also behind the field names that sit on the box borders.
  const cardBg = config.backgroundImageDataUrl ? "rgba(255,255,255,0.92)" : theme.card;
  const inputClass = "w-full min-w-0 bg-transparent text-sm text-link outline-none placeholder:text-faint";
  const trialButton = config.freeTrialEnabled && trialPackage && (
    <button
      type="button"
      data-testid="preview-free-trial"
      onClick={startTrial}
      className="flex w-full items-center justify-center gap-1.5 rounded-full border border-line-strong py-3 text-sm font-semibold hover:bg-soft"
    >
      <Gift size={14} />
      {config.freeTrialButtonText.trim() || "Free trial"}
    </button>
  );

  const back = (
    <button
      type="button"
      onClick={goLogin}
      className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-link"
    >
      <ArrowLeft size={12} /> Back
    </button>
  );

  const errorBox = error && (
    <p data-testid="preview-error" className="rounded-lg bg-tint px-3 py-2 text-xs font-semibold text-link">
      {error}
    </p>
  );

  return (
    <div>
      <div
        data-testid="live-preview"
        className="mx-auto w-full max-w-sm overflow-hidden rounded-[2rem] border-4 border-focus bg-surface bg-cover bg-center shadow-xl"
        style={{
          background: config.backgroundImageDataUrl ? `url("${config.backgroundImageDataUrl}") center / cover no-repeat, ${theme.pageBg}` : theme.pageBg,
          ["--pv-accent" as string]: theme.accent,
          ["--pv-on-accent" as string]: theme.onAccent,
          color: theme.ink,
          borderRadius: `min(${theme.radius}, 2rem)`,
        }}
      >
        {config.announcementText.trim() && (
          <div data-testid="preview-announcement" className="px-4 py-2 text-center text-[11px] font-bold" style={{ background: theme.accent, color: theme.onAccent }}>
            {config.announcementText}
          </div>
        )}
        <div className="px-6 pt-8 text-center" style={{ background: cardBg, fontFamily: theme.font }}>
          <div className="flex items-center justify-center gap-2">
            {config.logoImageDataUrl ? (
              <img
                src={config.logoImageDataUrl}
                alt="Logo"
                className="rounded-xl object-cover"
                style={{ width: config.logoSizePx ?? 40, height: config.logoSizePx ?? 40 }}
              />
            ) : (
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold"
                style={{ background: theme.accent, color: theme.onAccent }}
              >
                {config.logoText.trim() ? displayLogo.slice(0, 3) : <Wifi size={22} strokeWidth={2.4} />}
              </span>
            )}
            <p data-testid="preview-name" className="text-base font-bold">{displayName}</p>
          </div>
          <p data-testid="preview-tagline" className="mt-1.5 text-xs opacity-70">
            {screen === "connected" ? "You are online" : config.portalTagline.trim() || DEFAULT_TAGLINE}
          </p>
          {screen === "login" && (
            <>
              <h2 className="mt-6 text-2xl font-normal tracking-tight">{config.welcomeTitle.trim() || ENGLISH_DEFAULTS.welcomeTitle}</h2>
              <p className="mt-2 text-sm opacity-70">{config.welcomeMessage.trim() || ENGLISH_DEFAULTS.welcomeMessage}</p>
            </>
          )}
        </div>

        <div
          className="space-y-4 px-6 pb-8 pt-6"
          style={{ background: cardBg, fontFamily: config.portalFont && config.portalFont !== "Work Sans" ? config.portalFont : theme.font }}
        >
          {/* ---------------- Login ---------------- */}
          {screen === "login" && (
            <>
              {config.freeTrialEnabled && config.freeTrialButtonPosition === "Top" && trialButton}

              <form onSubmit={handleLogin} className="space-y-3" data-testid="preview-login-form">
                {config.authMethod === "PIN Only" ? (
                  <FloatField label="Voucher code" value={code} onChange={setCode} testId="preview-code" bg={cardBg} />
                ) : (
                  <>
                    <FloatField label="Username" value={code} onChange={setCode} testId="preview-code" bg={cardBg} />
                    <FloatField label="Password" type="password" value={password} onChange={setPassword} testId="preview-password" bg={cardBg} />
                  </>
                )}

                {config.phoneCollectionOnActivation !== "Off" && (
                  <FloatField
                    label={`Phone number ${config.phoneCollectionOnActivation === "Required" ? "(required)" : "(optional)"}`}
                    value={phone}
                    onChange={setPhone}
                    inputMode="tel"
                    testId="preview-phone"
                    bg={cardBg}
                  />
                )}

                {config.showDeviceMac && (
                  <div className="rounded-lg bg-soft-2 px-3 py-2 font-mono text-[10px] text-muted">
                    Device: A4:C3:F0:XX:XX:XX
                  </div>
                )}

                {errorBox}

                <button
                  type="submit"
                  data-testid="preview-connect"
                  className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}
                >
                  {config.loginButtonText.trim() || DEFAULT_LOGIN_BUTTON}
                </button>
              </form>

              {config.freeTrialEnabled && config.freeTrialButtonPosition !== "Top" && trialButton}

              {config.adsEnabled && (config.adText?.trim() || config.adImageDataUrl) && (
                <div data-testid="preview-ad" className="overflow-hidden rounded-lg bg-soft text-center">
                  {config.adImageDataUrl && <img src={config.adImageDataUrl} alt="Advert" className="max-h-40 w-full object-cover" />}
                  {config.adText?.trim() && <p className="px-3 py-2 text-xs font-semibold text-link">{config.adText}</p>}
                </div>
              )}

              {config.showPackages && shownPackages.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-muted">
                    <Ticket size={12} /> Packages
                  </p>
                  <div className="space-y-1.5">
                    {shownPackages.map((pkg) => (
                      <button
                        type="button"
                        key={pkg.id}
                        data-testid="preview-package"
                        onClick={() => {
                          if (config.allowOnlinePurchases) openBuy(pkg);
                          else {
                            setError("");
                            setNotice(
                              config.physicalVoucherLocation.trim()
                                ? `Buy a voucher for ${pkg.name} at: ${config.physicalVoucherLocation}`
                                : `Ask the attendant for a ${pkg.name} voucher.`,
                            );
                          }
                        }}
                        className="block w-full rounded-lg bg-soft-2 px-3 py-2 text-left text-xs hover:bg-soft"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-link">
                            {pkg.name}
                            {config.showPackageTime && <span className="ml-1 font-normal text-faint">· {packageLimitText(pkg)}</span>}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="font-bold text-link">{localizeAmountString(pkg.price)}</span>
                            {config.allowOnlinePurchases && (
                              <span className="rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold text-on-primary">Buy</span>
                            )}
                          </span>
                        </div>
                        {config.showPackageDeviceLimits && (
                          <p className="mt-0.5 text-[10px] text-faint">Up to {pkg.devices} device{pkg.devices === 1 ? "" : "s"}</p>
                        )}
                      </button>
                    ))}
                  </div>
                  {notice && (
                    <p data-testid="preview-notice" className="mt-2 rounded-lg bg-soft px-3 py-2 text-[11px] text-ink-2">
                      {notice}
                    </p>
                  )}
                </div>
              )}

              {config.physicalVoucherLocation.trim() && (
                <p className="rounded-lg bg-soft px-3 py-2 text-[10px] text-ink-2">
                  📍 {config.physicalVoucherLocation}
                </p>
              )}

              {config.allowOnlinePurchases && (
                <>
                  <div className="flex items-center gap-3 text-xs opacity-60">
                    <span className="h-px flex-1 bg-current opacity-30" />
                    or
                    <span className="h-px flex-1 bg-current opacity-30" />
                  </div>
                  <button
                    type="button"
                    data-testid="preview-buy-online"
                    onClick={() => (shownPackages[0] ? openBuy(shownPackages[0]) : undefined)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-full border border-line-strong py-3 text-sm font-semibold hover:bg-soft"
                  >
                    <ShoppingCart size={15} /> Buy Online Voucher
                  </button>
                </>
              )}
              {(config.showResellerApplication || config.showFeedbackButton) && (
                <p className="text-center text-xs opacity-80">
                  {config.showResellerApplication && (
                    <>
                      Join the network and start earning.{" "}
                      <button
                        type="button"
                        data-testid="preview-reseller"
                        onClick={() => {
                          setError("");
                          setScreen("reseller");
                        }}
                        className="font-semibold underline-offset-2 hover:underline"
                      >
                        <UsersRound size={11} className="mr-0.5 inline" />Apply to be an Agent
                      </button>
                    </>
                  )}
                  {config.showResellerApplication && config.showFeedbackButton && " · "}
                  {config.showFeedbackButton && (
                    <button
                      type="button"
                      data-testid="preview-feedback"
                      onClick={() => {
                        setError("");
                        setScreen("feedback");
                      }}
                      className="font-semibold underline-offset-2 hover:underline"
                    >
                      <MessageSquareText size={11} className="mr-0.5 inline" />Feedback
                    </button>
                  )}
                </p>
              )}
            </>
          )}

          {/* ---------------- Free-trial phone check ---------------- */}
          {screen === "otp" && (
            <div className="space-y-3" data-testid="preview-otp">
              {back}
              <p className="text-sm font-bold text-link">Verify your phone</p>
              <div className={fieldClass}>
                <Smartphone size={15} className="text-faint" />
                <input
                  data-testid="preview-otp-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  inputMode="tel"
                  placeholder="Phone number"
                  className={inputClass}
                />
              </div>
              {!otpSent ? (
                <button type="button" data-testid="preview-otp-send" onClick={sendOtp} className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}>
                  Send me a code
                </button>
              ) : (
                <>
                  <p data-testid="preview-otp-hint" className="rounded-lg bg-soft px-3 py-2 text-[11px] text-ink-2">
                    An SMS would be sent to {phone}. Preview code: <strong>{otpSent}</strong>
                  </p>
                  <div className={fieldClass}>
                    <KeyRound size={15} className="text-faint" />
                    <input
                      data-testid="preview-otp-code"
                      value={otpEntered}
                      onChange={(e) => setOtpEntered(e.target.value)}
                      inputMode="numeric"
                      placeholder="4-digit code"
                      className={inputClass}
                    />
                  </div>
                  <button type="button" data-testid="preview-otp-verify" onClick={verifyOtp} className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}>
                    Verify and start trial
                  </button>
                </>
              )}
              {errorBox}
            </div>
          )}

          {/* ---------------- Buy ---------------- */}
          {screen === "buy" && buyPackage && (
            <form onSubmit={pay} className="space-y-3" data-testid="preview-buy">
              {back}
              <div className="rounded-lg bg-soft-2 px-3 py-2 text-xs">
                <p className="font-bold text-link">{buyPackage.name}</p>
                <p className="text-muted">
                  {packageLimitText(buyPackage)} · {localizeAmountString(buyPackage.price)}
                </p>
              </div>
              <div className={fieldClass}>
                <Smartphone size={15} className="text-faint" />
                <input
                  data-testid="preview-buy-phone"
                  value={buyPhone}
                  onChange={(e) => setBuyPhone(e.target.value)}
                  inputMode="tel"
                  placeholder="Mobile-money number"
                  className={inputClass}
                />
              </div>
              {networkOf(buyPhone) && <p className="text-[11px] font-semibold text-ink-2">Pay with {networkOf(buyPhone)}</p>}
              {config.buyForOtherDevice && (
                <label className="flex items-center gap-2 text-[11px] text-ink-2">
                  <input
                    type="checkbox"
                    data-testid="preview-other-device"
                    checked={otherDevice}
                    onChange={(e) => setOtherDevice(e.target.checked)}
                    className="h-3.5 w-3.5"
                  />
                  Buy for a TV or another device
                </label>
              )}
              {config.buyForOtherDevice && otherDevice && (
                <div className={fieldClass}>
                  <Wifi size={15} className="text-faint" />
                  <input
                    data-testid="preview-device-mac"
                    value={deviceMac}
                    onChange={(e) => setDeviceMac(e.target.value)}
                    placeholder="Device MAC (A4:C3:F0:12:34:56)"
                    className={inputClass}
                  />
                </div>
              )}
              {errorBox}
              <button type="submit" data-testid="preview-pay" className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}>
                Pay {localizeAmountString(buyPackage.price)}
              </button>
            </form>
          )}

          {screen === "pay" && (
            <div className="space-y-2 py-4 text-center" data-testid="preview-paying">
              <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-4 border-line border-t-focus" />
              <p className="text-sm font-bold text-link">Approve the payment on your phone</p>
              <p className="text-xs text-muted">Waiting for {networkOf(buyPhone) || "mobile money"} to confirm…</p>
            </div>
          )}

          {screen === "bought" && paidCode && buyPackage && (
            <div className="space-y-3 text-center" data-testid="preview-bought">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary text-on-primary">
                <Check size={20} />
              </span>
              <p className="text-sm font-bold text-link">Payment received</p>
              <div className="rounded-lg bg-soft-2 px-3 py-2 text-left text-xs">
                <p>
                  Voucher: <strong data-testid="preview-paid-code" className="font-mono">{paidCode.code}</strong>
                </p>
                {config.authMethod !== "PIN Only" && (
                  <p>
                    Password: <strong data-testid="preview-paid-password" className="font-mono">{paidCode.password}</strong>
                  </p>
                )}
                <p className="mt-1 text-[10px] text-faint">A copy would also be sent to {buyPhone} by SMS.</p>
              </div>
              <button type="button" data-testid="preview-connect-bought" onClick={connectBought} className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}>
                {otherDevice ? "Activate on that device" : "Connect now"}
              </button>
            </div>
          )}

          {/* ---------------- Reseller ---------------- */}
          {screen === "reseller" && (
            <form onSubmit={sendReseller} className="space-y-3" data-testid="preview-reseller-form">
              {back}
              <p className="text-sm font-bold text-link">Apply to be an agent</p>
              <div className={fieldClass}>
                <UserRound size={15} className="text-faint" />
                <input data-testid="preview-reseller-name" value={resellerName} onChange={(e) => setResellerName(e.target.value)} placeholder="Full name" className={inputClass} />
              </div>
              <div className={fieldClass}>
                <Smartphone size={15} className="text-faint" />
                <input data-testid="preview-reseller-phone" value={resellerPhone} onChange={(e) => setResellerPhone(e.target.value)} inputMode="tel" placeholder="Phone number" className={inputClass} />
              </div>
              {errorBox}
              <button type="submit" data-testid="preview-reseller-send" className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}>
                Send application
              </button>
            </form>
          )}

          {/* ---------------- Feedback ---------------- */}
          {screen === "feedback" && (
            <form onSubmit={sendFeedback} className="space-y-3" data-testid="preview-feedback-form">
              {back}
              <p className="text-sm font-bold text-link">Tell us how we're doing</p>
              <textarea
                data-testid="preview-feedback-text"
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={3}
                placeholder="Your message"
                className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-link outline-none placeholder:text-faint"
              />
              {errorBox}
              <button type="submit" data-testid="preview-feedback-send" className={`w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}>
                Send
              </button>
            </form>
          )}

          {screen === "sent" && (
            <div className="space-y-3 py-2 text-center" data-testid="preview-sent">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary text-on-primary">
                <Check size={20} />
              </span>
              <p className="text-sm font-semibold text-link">{sentMessage}</p>
              <button type="button" onClick={goLogin} className="text-xs font-bold text-link hover:underline">
                Back to login
              </button>
            </div>
          )}

          {/* ---------------- Connected ---------------- */}
          {screen === "connected" && session && (
            <div className="space-y-3 text-center" data-testid="preview-connected">
              <p className="rounded-xl border border-[#abefc6] bg-[#ecfdf3] px-3 py-3 text-sm font-semibold text-[#067647]">
                Login successful! You are connected to the internet.
              </p>
              {(config.successShowDetails ?? true) && (
                <div className="rounded-2xl border border-line px-3 py-2 text-left text-xs">
                  <p className="flex justify-between py-1"><span className="opacity-60">Package</span><strong data-testid="preview-session-package">{session.packageName}</strong></p>
                  {session.validity && <p className="flex justify-between py-1"><span className="opacity-60">Valid for</span><span>{session.validity}</span></p>}
                  {(session.down || session.up) && <p className="flex justify-between py-1"><span className="opacity-60">Speed</span><span>{session.down} down / {session.up} up</span></p>}
                  <p className="flex justify-between py-1"><span className="opacity-60">Devices</span><span>up to {session.devices}</span></p>
                  <p className="flex justify-between py-1"><span className="opacity-60">Online for</span><span data-testid="preview-timer" className="font-mono">{clock(elapsed)}</span></p>
                </div>
              )}
              {config.adsEnabled && (
                <div className="rounded-lg bg-soft px-3 py-3 text-center text-[10px] text-muted">
                  <span className="font-bold uppercase tracking-wide text-faint">Sponsored</span>
                  <p className="mt-0.5 text-xs font-semibold text-link">Your advert shows here</p>
                </div>
              )}
              <a
                href={config.redirectUrlAfterLogin.trim() || "https://www.google.com/"}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="preview-browse"
                className={`block w-full rounded-full py-3 text-sm font-semibold ${buttonColor}`}
              >
                {config.successBrowseText?.trim() || "Go online"}
              </a>
              {(config.successShowDetails ?? true) && (
                <button type="button" className="w-full rounded-full border border-line-strong py-3 text-sm font-semibold hover:bg-soft">
                  See my package, time and data left
                </button>
              )}
              {config.successShowLogout && (
                <button
                  type="button"
                  data-testid="preview-disconnect"
                  onClick={() => {
                    setSession(null);
                    setCode("");
                    setPassword("");
                    goLogin();
                  }}
                  className="w-full rounded-full border border-line-strong py-3 text-sm font-semibold hover:bg-soft"
                >
                  Log out
                </button>
              )}
              {redirectIn !== null && (
                <p data-testid="preview-redirect" className="text-[11px] opacity-70">
                  {redirectIn > 0
                    ? `Going online in ${redirectIn} s…`
                    : "Gone online (a real phone leaves this page now). Press Reset to start again."}
                </p>
              )}
            </div>
          )}
        </div>
        <PreviewFooter config={config} />
        {!config.showPoweredBy && !config.poweredByName?.trim() && screen === "login" && (code.length > 0 || password.length > 0) && !poweredClosed && (
          <div data-testid="preview-powered-popup" className="sticky bottom-2 mx-3 mb-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 shadow-lg">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-black text-on-primary">HP</span>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-[11px] font-black text-ink">Powered by Great PJ Enterprise</p>
              <p className="text-[9px] text-muted">Shows while customers type their voucher.</p>
            </div>
            <button type="button" onClick={() => setPoweredClosed(true)} className="text-xs font-bold text-muted" aria-label="Close">
              ✕
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-center gap-3 text-[11px] text-muted">
        <span>Try it — nothing here is saved or uses a real voucher.</span>
        <button
          type="button"
          data-testid="preview-reset"
          onClick={reset}
          className="inline-flex items-center gap-1 font-bold text-link hover:underline"
        >
          <RotateCcw size={11} /> Reset
        </button>
      </div>
    </div>
  );
}

function PreviewFooter({ config: own }: { config: CaptivePortalConfig }) {
  const { branding } = useDashboard();
  // As the real page does it: this page's own contacts, else the business's, or none when switched off.
  const has = !!(own.supportPhone.trim() || own.whatsappNumber.trim() || own.supportEmail.trim());
  const from = own.showSupportButton === false ? { supportPhone: "", whatsappNumber: "", supportEmail: "" }
    : has || branding.showContactOnPortal === false ? own : { supportPhone: branding.supportNumber, whatsappNumber: branding.whatsappNumber, supportEmail: branding.supportEmail };
  const config = { ...own, supportPhone: from.supportPhone, whatsappNumber: from.whatsappNumber, supportEmail: from.supportEmail };
  const links = [
    telHref(config.supportPhone) && { label: config.supportPhone, href: telHref(config.supportPhone) },
    whatsappHref(config.whatsappNumber) && { label: "WhatsApp", href: whatsappHref(config.whatsappNumber) },
    config.supportEmail.trim() && { label: config.supportEmail.trim(), href: `mailto:${config.supportEmail.trim()}` },
    webHref(config.websiteUrl) && { label: config.websiteUrl.trim().replace(/^https?:\/\//i, ""), href: webHref(config.websiteUrl) },
    socialHref("facebook", config.facebookUrl) && { label: "Facebook", href: socialHref("facebook", config.facebookUrl) },
    socialHref("instagram", config.instagramUrl) && { label: "Instagram", href: socialHref("instagram", config.instagramUrl) },
    socialHref("tiktok", config.tiktokUrl) && { label: "TikTok", href: socialHref("tiktok", config.tiktokUrl) },
  ].filter(Boolean) as { label: string; href: string }[];
  if (!links.length && !config.businessAddress.trim() && !config.footerText.trim() && !config.showPoweredBy && !config.poweredByName?.trim()) return null;
  return (
    <div data-testid="preview-footer" className="space-y-1.5 bg-white/90 px-4 py-3 text-center text-[10px] text-muted">
      {links.length > 0 && (
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
          {links.map((l) => (
            <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="font-bold text-[var(--pv-accent)]">
              {l.label}
            </a>
          ))}
        </div>
      )}
      {config.businessAddress.trim() && <p>📍 {config.businessAddress}</p>}
      {config.footerText.trim() && <p>{config.footerText}</p>}
      {config.showPoweredBy ? <p className="opacity-70">Powered by Great PJ Enterprise</p> : config.poweredByName?.trim() && <p className="opacity-70">Powered by {config.poweredByName.trim()}</p>}
    </div>
  );
}
