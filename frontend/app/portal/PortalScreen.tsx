"use client";

import { FreeTrial, PortalAdvert, PortalFeedback, PortalPackages, PortalPlace, RewardOffer, type TrialButton } from "@/components/portal/PortalExtras";
import { ENGLISH_DEFAULTS, portalText, type PortalTextKey } from "@/lib/portalText";
import { sym, applyBusinessCurrency } from "@/components/dashboard/shared/currency";
import type {
  FormEvent,
  ReactNode,
} from "react";

import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  Suspense,
} from "react";
import { useSearchParams } from "next/navigation";

import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  CircleUserRound,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Mail,
  MapPin,
  MessageSquareText,
  Phone,
  Send,
  ShoppingCart,
  Smartphone,
  Upload,
  UserRound,
  Tv,
  UsersRound,
  Wifi,
} from "lucide-react";

import { emailProblem, usernameProblem } from "@/components/dashboard/agents/agentSignup";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type {
  BuyerType,
  BuyStage,
  PaymentStage,
  PaymentNetworkId,
  PackagePlan,
  PaymentNetwork,
  PaymentResult,
  ResellerFormData,
  IconComponent,
} from "@/components/portal/types";
import { PORTAL_THEME_CSS, themeVars, themeWithOverrides } from "@/lib/portalThemes";
import { payCountry, setPayCountry, type TransferDetails } from "@/components/portal/payCountry";
import { PortalBrandName, PortalBrandingContext, PortalFooter, PortalAnnouncement, PoweredByPopup } from "@/components/portal/PortalHeader";
import { OtpBox, TransferBox } from "@/components/portal/PayBoxes";
import { AutoRenewTick, RunningOut } from "@/components/portal/RunningOut";
import { ownCode, WhatYouHave } from "@/components/portal/WhatYouHave";
import { BoughtCodeShare } from "@/components/portal/BoughtCodeShare";
import { PortalLoading } from "@/components/portal/PortalLoading";
import { takeScanned } from "@/lib/scan";
import { whatsappHref, type PortalBranding } from "@/lib/portalBranding";
import { AnnouncementBar, type LiveAnnouncement } from "@/components/AnnouncementBar";
import {
  InputField,
  PrimaryButton,
  ModalShell,
  FileCaptureField,
} from "@/components/portal/PortalFormControls";

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */
/* Shared types (BuyerType, BuyStage, PaymentNetwork, IconComponent, etc.)
   now live in components/portal/types.ts, imported above, so both this
   file and the extracted components stay in sync automatically. */

/* -------------------------------------------------------------------------- */
/*                                     DATA                                   */
/* -------------------------------------------------------------------------- */

const paymentNetworks: Record<
  PaymentNetworkId,
  PaymentNetwork
> = {
  mtn: {
    id: "mtn",
    name: "MTN Mobile Money",
    shortName: "MTN",
    badgeClass: "bg-primary text-link",
    borderClass: "border-line-soft",
    backgroundClass: "bg-tint",
  },

  telecel: {
    id: "telecel",
    name: "Telecel Cash",
    shortName: "TC",
    badgeClass: "bg-red-600 text-link",
    borderClass: "border-red-200",
    backgroundClass: "bg-tint",
  },

  "at-money": {
    id: "at-money",
    name: "AT Money",
    shortName: "AT",
    badgeClass: "bg-tint0 text-link",
    borderClass: "border-amber-200",
    backgroundClass: "bg-tint",
  },

  unknown: {
    id: "unknown",
    name: "",
    shortName: "",
    badgeClass: "",
    borderClass: "",
    backgroundClass: "",
  },
};

const emptyResellerForm: ResellerFormData = {
  fullName: "",
  phone: "",
  whatsapp: "",
  email: "",
  location: "",
  username: "",
  password: "",
  idFrontFileName: "",
  idBackFileName: "",
  faceCaptureFileName: "",
  idFrontImage: "",
  idBackImage: "",
  faceCaptureImage: "",
};

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

function formatMoney(amount: number) {
  return `${sym()} ${amount.toFixed(2)}`;
}

function cleanPhoneNumber(value: string) {
  return value.replace(/\D/g, "").slice(0, payCountry() ? 14 : 12);
}

/** Outside Ghana: the method the customer picked, as a network badge. */
function methodNetwork(id: string): PaymentNetwork {
  const m = payCountry()?.methods.find((x) => x.id === id);
  if (!m) return paymentNetworks.unknown;
  return { id: m.id as PaymentNetworkId, name: m.name, shortName: m.shortName, badgeClass: "bg-primary text-on-primary", borderClass: "border-line-soft", backgroundClass: "bg-tint" };
}

function normalizeGhanaPhone(value: string) {
  const cleaned = value.replace(/\D/g, "");
  const place = payCountry();
  if (place) {
    // Any country: the number as dialled at home (leading 0), from local or international input.
    const national = cleaned.startsWith(place.dialCode) && cleaned.length > place.dialCode.length + 7 ? cleaned.slice(place.dialCode.length) : cleaned;
    return (national && !national.startsWith("0") ? "0" + national : national).slice(0, 11);
  }

  if (
    cleaned.startsWith("233") &&
    cleaned.length === 12
  ) {
    return `0${cleaned.slice(3)}`;
  }

  return cleaned.slice(0, 10);
}

function displayPhoneNumber(value: string) {
  const phone = normalizeGhanaPhone(value);

  if (phone.length <= 3) {
    return phone;
  }

  if (phone.length <= 6) {
    return `${phone.slice(0, 3)} ${phone.slice(3)}`;
  }

  return `${phone.slice(0, 3)} ${phone.slice(
    3,
    6,
  )} ${phone.slice(6, 11)}`;
}

function isValidGhanaPhone(value: string) {
  const phone = normalizeGhanaPhone(value);
  if (payCountry()) return /^0\d{8,10}$/.test(phone);

  return /^0[235][0-9]{8}$/.test(phone);
}

function detectPaymentNetwork(
  value: string,
): PaymentNetworkId {
  const phone = normalizeGhanaPhone(value);

  if (phone.length !== 10) {
    return "unknown";
  }

  const prefix = phone.slice(0, 3);

  const mtnPrefixes = [
    "024",
    "025",
    "053",
    "054",
    "055",
    "059",
  ];

  const telecelPrefixes = [
    "020",
    "050",
  ];

  const atMoneyPrefixes = [
    "026",
    "027",
    "056",
    "057",
  ];

  if (mtnPrefixes.includes(prefix)) {
    return "mtn";
  }

  if (telecelPrefixes.includes(prefix)) {
    return "telecel";
  }

  if (atMoneyPrefixes.includes(prefix)) {
    return "at-money";
  }

  return "unknown";
}

/* Shared, reusable pieces (PortalHeader, BrandHeader, InputField,
   PrimaryButton, ModalShell, FileCaptureField) now live under
   components/portal/, imported at the top of this file. */

/* -------------------------------------------------------------------------- */
/*                                HOME PORTAL                                 */
/* -------------------------------------------------------------------------- */

function HomePortal({
  voucherUsername,
  voucherPassword,
  showPassword,
  error,
  connectedFromVoucher,
  connectingWifi = false,
  onUsernameChange,
  onPasswordChange,
  onTogglePassword,
  onVoucherLogin,
  onOpenBuy,
  onOpenReseller,
  oneLogin,
  phone,
  onPhoneChange,
  plans,
  onBuyPackage,
  trial,
  token,
  mac,
  onTrialCode,
  rewards,
  askProof,
  proof,
  onProofChange,
  moveCode,
}: {
  voucherUsername: string;
  voucherPassword: string;
  showPassword: boolean;
  error: string;
  connectedFromVoucher: boolean;
  connectingWifi?: boolean;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onTogglePassword: () => void;
  onVoucherLogin: (
    event: FormEvent<HTMLFormElement>,
  ) => void;
  onOpenBuy: () => void;
  onOpenReseller: () => void;
  oneLogin: boolean;
  phone: string;
  onPhoneChange: (value: string) => void;
  plans: PackagePlan[];
  onBuyPackage: (id: string) => void;
  trial: TrialButton | null;
  token: string | null;
  mac: string;
  onTrialCode: (code: string) => void;
  rewards: boolean;
  askProof: boolean;
  proof: string;
  onProofChange: (value: string) => void;
  moveCode: string;
}) {
  const askPhone = useContext(PortalBrandingContext).askPhone ?? "off";
  const trialPart = trial && <FreeTrial trial={trial} token={token} mac={mac} onCode={onTrialCode} />;
  const brand = useContext(PortalBrandingContext);
  const showBuy = brand.allowOnlinePurchases !== false;
  const showReseller = brand.showReseller !== false;
  const t = (key: PortalTextKey) => portalText(brand.language, key);
  // The owner's own words win; left empty or still the English default, the page's language is used.
  const own = (value: string | undefined, key: PortalTextKey) => (value && value !== ENGLISH_DEFAULTS[key] ? value : t(key));
  const name = brand.businessName;
  const logoSize = brand.logoSize ?? 40;
  const ownTagline = brand.tagline && brand.tagline !== ENGLISH_DEFAULTS.tagline ? brand.tagline : "";
  // Same look as the HotspotPro sign-in page: field name inside the box, moving up onto the border while typing.
  const input =
    "peer h-14 w-full rounded-md border border-line-strong bg-transparent px-4 text-base text-ink outline-none placeholder:text-transparent focus:border-ink focus:ring-1 focus:ring-ink focus:placeholder:text-faint";
  const floatLabel =
    "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 px-1 text-base text-muted transition-all peer-focus:top-0 peer-focus:text-xs peer-focus:text-ink peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:text-xs";
  const labelBg = { background: "var(--pt-card, var(--hp-surface))" };
  return (
    <div>
      <PoweredByPopup typing={voucherUsername.length > 0 || voucherPassword.length > 0} />

      <div className="flex flex-col items-center">
        <div className="flex items-center gap-2">
          {brand.logoImage ? (
            <img src={brand.logoImage} alt="" data-testid="portal-logo" className="rounded-xl object-cover" style={{ width: logoSize, height: logoSize }} />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary text-sm font-bold">
              {brand.logoText ? brand.logoText.slice(0, 3) : <Wifi className="h-6 w-6" strokeWidth={2.4} />}
            </span>
          )}
          <span data-testid="portal-name" className="text-base font-bold leading-none text-ink">
            {name || "HotspotPro"}
          </span>
        </div>
        {ownTagline && <p className="mt-2 text-xs text-muted">{ownTagline}</p>}
      </div>

      <h1 data-testid="portal-welcome" className="mt-7 text-center text-3xl font-normal tracking-tight text-ink">
        {own(brand.welcomeTitle, "welcomeTitle")}
      </h1>
      <p className="mt-3 text-center text-base text-ink-2">{own(brand.welcomeMessage, "welcomeMessage")}</p>

      {(connectingWifi || connectedFromVoucher) && (
        <div className="mt-6 rounded-xl border border-[#abefc6] bg-[#ecfdf3] p-4 text-center">
          <CheckCircle2 className="mx-auto text-[#067647]" />
          <p className="mt-2 font-bold text-[#067647]">{connectingWifi ? t("connecting") : t("connected")}</p>
          <p className="mt-1 text-xs text-[#067647]">{connectingWifi ? t("signingIn") : t("openingGoogle")}</p>
          {moveCode && <p className="mt-3 text-sm text-[#067647]" data-testid="portal-move-code">{t("moveCodeTitle")}: <b className="tabular-nums tracking-widest">{moveCode}</b><span className="mt-1 block text-xs">{t("moveCodeHelp")}</span></p>}
        </div>
      )}

      {rewards && <div className="mt-8 empty:hidden"><RewardOffer token={token} mac={mac} onCode={onTrialCode} /></div>}
      {trial?.top && <div className="mt-8">{trialPart}</div>}

      <form onSubmit={onVoucherLogin} className="mt-8 space-y-5">
        <label className="relative block">
          <input
            placeholder=" "
            required
            autoComplete="off"
            autoCapitalize="none"
            value={voucherUsername}
            onChange={(event) => onUsernameChange(event.target.value)}
            className={input}
          />
          <span className={floatLabel} style={labelBg}>{oneLogin ? t("voucherCode") : t("username")}</span>
        </label>

        {!oneLogin && (
          <label className="relative block">
            <input
              placeholder=" "
              type={showPassword ? "text" : "password"}
              autoComplete="off"
              value={voucherPassword}
              onChange={(event) => onPasswordChange(event.target.value)}
              className={`${input} pr-11`}
            />
            <span className={floatLabel} style={labelBg}>{t("password")}</span>
            <button
              type="button"
              onClick={onTogglePassword}
              aria-label="Show or hide password"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-faint hover:text-ink-2"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </label>
        )}

        {askPhone !== "off" && (
          <label className="relative block">
            <input placeholder=" " inputMode="tel" autoComplete="tel" data-testid="portal-phone" value={phone} onChange={(event) => onPhoneChange(event.target.value)} className={input} />
            <span className={floatLabel} style={labelBg}>{t("phoneNumber")}{askPhone === "optional" ? ` (${t("optional")})` : ""}</span>
          </label>
        )}

        <p className="-mt-3 px-1 text-xs text-muted">{oneLogin ? t("oneLoginHelp") : t("twoLoginHelp")}</p>

        {error && (
          <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#fef3f2] p-3 text-sm text-[#b42318]">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}

        {askProof && (
          <div className="space-y-3" data-testid="portal-other-phone">
            <p className="text-sm text-ink-2">{t("otherPhone")}</p>
            <label className="relative block">
              <input placeholder=" " inputMode="tel" autoComplete="off" value={proof} onChange={(event) => onProofChange(event.target.value)} className={input} />
              <span className={floatLabel} style={labelBg}>{t("otherPhoneProof")}</span>
            </label>
          </div>
        )}

        <button
          type="submit"
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-base font-semibold text-on-primary hover:bg-primary-hover"
        >
          {askProof ? t("otherPhoneButton") : own(brand.loginButtonText, "loginButton")}
        </button>

        {showBuy && (
          <>
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-line" />
              <span className="text-xs text-muted">{t("or")}</span>
              <div className="h-px flex-1 bg-line" />
            </div>
            <button
              type="button"
              onClick={onOpenBuy}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-line-strong px-7 py-3 text-base font-semibold text-ink hover:bg-tint"
            >
              <ShoppingCart size={18} />
              {t("buyOnline")}
            </button>
          </>
        )}

        {trial && !trial.top && trialPart}
        <PortalAdvert />
        <PortalPackages plans={plans} onBuy={onBuyPackage} />
        <PortalPlace mac={mac} />

        {showReseller && (
          <p className="text-center text-sm text-muted">
            {t("resellerHelp")}.{" "}
            <button type="button" onClick={onOpenReseller} className="font-semibold text-ink hover:underline">
              {t("reseller")}
            </button>
          </p>
        )}
        <PortalFeedback token={token} />
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  BUY FORM                                  */
/* -------------------------------------------------------------------------- */

function BuyForm({
  selectedPackageId,
  buyerType,
  recipientPhone,
  paymentPhone,
  detectedPaymentNetwork,
  allowDevice,
  deviceMac,
  onDeviceMacChange,
  error,
  onPackageChange,
  onBuyerTypeChange,
  onRecipientPhoneChange,
  onPaymentPhoneChange,
  onSubmit,
  plans,
  offersOptIn,
  onOffersOptInChange,
  email,
  onEmailChange,
  payMethod,
  onPayMethodChange,
  autoRenew,
  onAutoRenewChange,
}: {
  payMethod: string;
  onPayMethodChange: (id: string) => void;
  /** Null: this business does not offer it. */
  autoRenew: boolean | null;
  onAutoRenewChange: (value: boolean) => void;
  offersOptIn: boolean;
  onOffersOptInChange: (value: boolean) => void;
  email: string;
  onEmailChange: (value: string) => void;
  selectedPackageId: string;
  buyerType: BuyerType;
  recipientPhone: string;
  paymentPhone: string;
  detectedPaymentNetwork: PaymentNetwork;
  allowDevice: boolean;
  deviceMac: string;
  onDeviceMacChange: (value: string) => void;
  error: string;
  onPackageChange: (id: string) => void;
  onBuyerTypeChange: (type: BuyerType) => void;
  onRecipientPhoneChange: (value: string) => void;
  onPaymentPhoneChange: (value: string) => void;
  onSubmit: () => void;
  plans: PackagePlan[];
}) {
  const selectedPackage = plans.find(
    (plan) => plan.id === selectedPackageId,
  );

  const networkDetected =
    detectedPaymentNetwork.id !== "unknown";

  const buyers: { type: BuyerType; label: string; icon: IconComponent }[] = [
    { type: "self", label: "Me", icon: UserRound },
    { type: "other", label: "Someone else", icon: UsersRound },
    ...(allowDevice ? [{ type: "device" as const, label: "TV / device", icon: Tv }] : []),
  ];
  const recipient =
    buyerType === "self"
      ? "This device"
      : buyerType === "device"
        ? deviceMac.trim().toUpperCase()
        : displayPhoneNumber(recipientPhone);

  return (
    <div className="space-y-5">
      {plans.length === 0 ? (
        <p className="rounded-xl border border-line p-3.5 text-sm text-muted">No packages to buy here right now.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Package" data-testid="portal-plans">
          {plans.map((plan) => {
            const selected = selectedPackageId === plan.id;
            return (
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                key={plan.id}
                onClick={() => onPackageChange(plan.id)}
                className={`relative rounded-2xl border p-3.5 text-left transition ${plans.length % 2 ? "last:col-span-2" : ""} ${
                  selected ? "border-focus bg-tint ring-2 ring-focus" : "border-line bg-surface hover:border-focus"
                }`}
              >
                {selected && (
                  <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-on-primary">
                    <Check size={13} strokeWidth={3} />
                  </span>
                )}
                <span className="block break-words pr-5 text-sm font-bold text-link">{plan.name}</span>
                {plan.popular && <span data-testid="plan-popular" className="mt-1 inline-block rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-on-primary">Popular</span>}
                <span className="mt-1 block text-xl font-black text-link">{formatMoney(plan.price)}</span>
                <span className="mt-1 block text-xs text-muted">{plan.validity} · {plan.speed}</span>
              </button>
            );
          })}
        </div>
      )}

      <div>
        <p className="mb-2 text-sm font-bold text-link">For</p>
        <div className={`grid gap-2 ${allowDevice ? "grid-cols-3" : "grid-cols-2"}`} role="radiogroup" aria-label="Who is it for">
          {buyers.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={buyerType === type}
              data-testid={`portal-buy-${type}`}
              onClick={() => onBuyerTypeChange(type)}
              className={`flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2.5 text-xs font-bold text-link transition ${
                buyerType === type ? "border-focus bg-tint ring-2 ring-focus" : "border-line"
              }`}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>

        {buyerType === "device" && (
          <div className="mt-3" data-testid="portal-device-mac">
            <InputField
              label="Device MAC address"
              value={deviceMac}
              placeholder="A4:C3:F0:12:34:56"
              icon={Wifi}
              required
              onChange={onDeviceMacChange}
            />
            <p className="mt-1.5 text-xs text-muted">It is in the device&apos;s network settings.</p>
          </div>
        )}

        {buyerType === "other" && (
          <div className="mt-3">
            <InputField
              label="Their phone number (gets the voucher by SMS)"
              value={displayPhoneNumber(recipientPhone)}
              placeholder="055 123 4567"
              icon={Phone}
              type="tel"
              inputMode="tel"
              required
              onChange={(value) => onRecipientPhoneChange(cleanPhoneNumber(value))}
            />
          </div>
        )}
      </div>

      <div>
        {(payCountry()?.methods.length ?? 0) > 1 && (
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="How you pay" data-testid="portal-pay-methods">
            {payCountry()!.methods.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onPayMethodChange(m.id)}
                aria-pressed={payMethod === m.id}
                className={`rounded-xl border px-4 py-2.5 text-sm font-black text-link ${payMethod === m.id ? "border-focus bg-tint ring-2 ring-focus" : "border-line-strong bg-surface"}`}
              >
                {m.name}
              </button>
            ))}
          </div>
        )}

        <label className="block">
          <span className="mb-2 block text-sm font-bold text-link">
            {payCountry()?.flow === "transfer" ? "Your phone number" : payCountry()?.flow === "capitec" ? "Capitec cellphone number" : "Mobile Money number"}
          </span>
          <span className="relative block">
            <Smartphone size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
            <input
              required
              type="tel"
              inputMode="tel"
              value={displayPhoneNumber(paymentPhone)}
              placeholder="Number you pay with"
              onChange={(event) => onPaymentPhoneChange(cleanPhoneNumber(event.target.value))}
              className={`w-full rounded-xl border bg-surface py-3.5 pl-12 text-base text-link outline-none transition placeholder:text-faint focus:ring-4 focus:ring-blue-100 ${
                networkDetected ? "border-focus pr-40" : "border-line-strong pr-4 focus:border-focus"
              }`}
            />
            {networkDetected && (
              <span
                data-testid="portal-network"
                className={`absolute right-2 top-1/2 max-w-[9.5rem] -translate-y-1/2 truncate rounded-lg border px-2.5 py-1.5 text-[11px] font-black text-link ${detectedPaymentNetwork.borderClass} ${detectedPaymentNetwork.backgroundClass}`}
              >
                {detectedPaymentNetwork.name}
              </span>
            )}
          </span>
        </label>

        <label className="mt-5 block">
          <span className="mb-2 block text-sm font-bold text-link">Email <span className="font-normal text-muted">(optional)</span></span>
          <input type="email" inputMode="email" autoComplete="email" maxLength={120} value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder="you@example.com" data-testid="buy-email" className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3.5 text-base text-link outline-none transition placeholder:text-faint focus:border-focus focus:ring-4 focus:ring-blue-100" />
        </label>
      </div>

      {autoRenew !== null && buyerType === "self" && <AutoRenewTick checked={autoRenew} onChange={onAutoRenewChange} />}

      {error && <p className="rounded-xl border border-red-200 bg-tint p-3 text-sm text-link">{error}</p>}

      <div>
        {selectedPackage && (
          <p className="mb-2.5 flex items-baseline justify-between gap-3 text-sm" data-testid="portal-buy-summary">
            <span className="min-w-0 truncate text-muted">
              <b className="text-link">{selectedPackage.name}</b>{recipient ? ` · ${recipient}` : ""}
            </span>
            <span className="shrink-0 text-muted">
              Total <b className="text-lg text-link">{formatMoney(selectedPackage.price)}</b>
            </span>
          </p>
        )}
        <PrimaryButton disabled={!isValidGhanaPhone(paymentPhone) || !networkDetected} onClick={onSubmit}>
          Pay Now
          <ArrowRight size={18} />
        </PrimaryButton>
        <p className="mt-2.5 text-center text-xs text-muted">
          {payCountry()?.flow === "transfer"
            ? "You get an account number to pay into."
            : payCountry()?.flow === "capitec"
              ? "Then approve it in your Capitec app."
              : "Then approve it on your phone."}
        </p>
      </div>

      <label data-testid="offers-optin" className="flex cursor-pointer items-start gap-2 text-xs text-ink-2">
        <input type="checkbox" checked={offersOptIn} onChange={(e) => onOffersOptInChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-focus" />
        <span>Send me offers by SMS, WhatsApp or email. Stop any time.</span>
      </label>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                             PROCESSING VIEW                                */
/* -------------------------------------------------------------------------- */

function ProcessingContent({
  paymentStage,
  selectedPackage,
  paymentNetwork,
  paymentPhone,
  elapsedSeconds,
  onSandbox,
  onOtp,
  transfer,
}: {
  transfer?: TransferDetails | null;
  paymentStage: PaymentStage;
  selectedPackage?: PackagePlan;
  paymentNetwork: PaymentNetwork;
  paymentPhone: string;
  elapsedSeconds: number;
  onSandbox?: (outcome: "pay" | "fail") => void;
  onOtp?: (otp: string) => Promise<string>;
}) {
  const content = {
    initiating: {
      title: "Sending payment request",
      description:
        "Connecting securely to your Mobile Money service.",
    },

    waiting: transfer
      ? {
          title: "Pay by bank transfer",
          description: "Send the exact amount to the account below from any bank app. You are connected as soon as it arrives.",
        }
      : payCountry()?.flow === "capitec"
        ? { title: "Approve in your Capitec app", description: `A Capitec Pay request was sent to ${displayPhoneNumber(paymentPhone)}.` }
        : {
            title: "Approve the payment prompt",
            description: `A payment request was sent to ${displayPhoneNumber(
              paymentPhone,
            )}.`,
          },

    confirming: {
      title: "Confirming payment",
      description:
        "Payment received. Activating your internet.",
    },
  }[paymentStage];

  return (
    <div className="py-5 text-center">
      <div className="relative mx-auto flex h-28 w-28 items-center justify-center">
        <div className="absolute inset-0 rounded-full border-[9px] border-line-soft" />

        <div className="absolute inset-0 animate-spin rounded-full border-[9px] border-transparent border-r-focus border-t-focus" />

        {paymentStage === "waiting" ? (
          <Smartphone
            size={36}
            className="text-link"
          />
        ) : (
          <LoaderCircle
            size={38}
            className="text-link"
          />
        )}
      </div>

      <h3 className="mt-6 text-xl font-black text-link">
        {content.title}
      </h3>

      <p className="mx-auto mt-3 max-w-xs text-sm leading-6 text-muted">
        {content.description}
      </p>

      <div
        className={`mx-auto mt-5 flex w-fit items-center gap-2 rounded-full border px-3 py-2 ${paymentNetwork.borderClass} ${paymentNetwork.backgroundClass}`}
      >
        <span
          className={`rounded-md px-2 py-1 text-[10px] font-black ${paymentNetwork.badgeClass}`}
        >
          {paymentNetwork.shortName}
        </span>

        <span className="text-xs font-bold text-link">
          {paymentNetwork.name}
        </span>
      </div>

      <div className="mt-6 rounded-xl border border-line bg-surface p-4 text-left">
        <div className="flex justify-between text-sm">
          <span className="text-muted">
            Package
          </span>

          <span className="font-black text-link">
            {selectedPackage?.name}
          </span>
        </div>

        <div className="mt-3 flex justify-between text-sm">
          <span className="text-muted">
            Network
          </span>

          <span className="font-black text-link">
            {paymentNetwork.name}
          </span>
        </div>

        <div className="mt-3 flex justify-between text-sm">
          <span className="text-muted">
            Number
          </span>

          <span className="font-black text-link">
            {displayPhoneNumber(
              paymentPhone,
            )}
          </span>
        </div>

        <div className="mt-3 flex justify-between text-sm">
          <span className="text-muted">
            Amount
          </span>

          <span className="font-black text-link">
            {selectedPackage
              ? formatMoney(
                  selectedPackage.price,
                )
              : formatMoney(0)}
          </span>
        </div>

        <div className="mt-3 flex justify-between text-sm">
          <span className="text-muted">
            Time
          </span>

          <span className="font-black text-link">
            {elapsedSeconds}s
          </span>
        </div>
      </div>

      {transfer ? (
        <TransferBox transfer={transfer} />
      ) : onOtp ? (
        <OtpBox onOtp={onOtp} />
      ) : (
        <div className="mt-5 rounded-xl border border-line bg-tint p-4 text-sm leading-6 text-link">
          Do not close this popup. Approve the
          payment request on your phone.
        </div>
      )}

      {onSandbox && (
        <div
          data-testid="sandbox-box"
          className="mt-4 rounded-xl border border-line bg-surface p-4 text-left"
        >
          <p className="text-xs font-bold text-ink-2">
            Test mode — no real money is taken
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              data-testid="sandbox-approve"
              onClick={() => onSandbox("pay")}
              className="flex-1 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              Approve payment
            </button>
            <button
              type="button"
              data-testid="sandbox-decline"
              onClick={() => onSandbox("fail")}
              className="flex-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-bold text-ink-2 hover:bg-tint"
            >
              Decline
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                              CONNECTED VIEW                                */
/* -------------------------------------------------------------------------- */

function ConnectedContent({
  selectedPackage,
  paymentResult,
  deviceMac,
  connecting,
  loginNote,
  onRetry,
  onDone,
  phone,
  onWifi,
}: {
  phone: string;
  onWifi: boolean;
  selectedPackage?: PackagePlan;
  paymentResult: PaymentResult | null;
  deviceMac?: string;
  /** This phone is being signed in to the WiFi with the voucher just bought. */
  connecting: boolean;
  /** What the sign-in is doing, or why it did not work. */
  loginNote: string;
  onRetry: () => void;
  onDone: () => void;
}) {
  // A TV or games console is let in by its address; this phone still has to sign in with its code.
  const code = deviceMac ? "" : paymentResult?.voucherUsername ?? "";
  const password = paymentResult?.voucherPassword ?? "";
  const failed = !deviceMac && !connecting && !!loginNote;
  const expiry = useMemo(() => {
    if (selectedPackage?.noTimeLimit) return "The data is used up";
    const date = new Date();

    if (selectedPackage?.validityHours) {
      date.setHours(
        date.getHours() +
          selectedPackage.validityHours,
      );
    } else {
      date.setDate(
        date.getDate() +
          (selectedPackage?.validityDays ?? 1),
      );
    }

    return date.toLocaleString("en-GH", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }, [selectedPackage]);

  return (
    <div className="text-center">
      <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-link">
        <Wifi
          size={49}
          strokeWidth={3}
        />
      </div>

      <h3 className="mt-5 text-2xl font-black text-link">
        {deviceMac ? "Device Connected!" : failed ? "Payment Received" : "Payment Received. Connecting\u2026"}
      </h3>

      <p className="mt-2 text-sm text-muted" data-testid="portal-connected-note">
        {deviceMac
          ? `Your package is active on ${deviceMac.toUpperCase()}.`
          : failed
            ? loginNote
            : "Your package is ready. This phone is being signed in to the WiFi."}
      </p>

      {code && (
        <div className="mt-5 rounded-xl border border-line bg-tint p-4" data-testid="portal-bought-code">
          <p className="text-xs text-muted">Your code. Keep it to sign in again.</p>
          <p className="mt-1 break-all font-mono text-2xl font-black text-link">{code}</p>
          {password && password !== code && (
            <p className="mt-1 break-all text-sm text-muted">
              Password: <span className="font-mono font-black text-link">{password}</span>
            </p>
          )}
          {failed && (
            <button type="button" onClick={onRetry} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary">
              Connect again
            </button>
          )}
          {paymentResult && <BoughtCodeShare reference={paymentResult.reference} phone={phone} code={code} packageName={selectedPackage?.name ?? "internet"} onWifi={onWifi} />}
        </div>
      )}

      <div className="mt-6 rounded-xl border border-line bg-surface p-4 text-left">
        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Status
          </span>

          <span className="flex items-center gap-2 font-black text-link">
            <span className="h-2 w-2 rounded-full bg-tint0" />
            {deviceMac ? "Connected" : "Paid"}
          </span>
        </div>

        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Package
          </span>

          <span className="font-black text-link">
            {selectedPackage?.name}
          </span>
        </div>

        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Speed
          </span>

          <span className="font-black text-link">
            Up to {selectedPackage?.speed}
          </span>
        </div>

        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Valid until
          </span>

          <span className="max-w-[190px] text-right font-black text-link">
            {expiry}
          </span>
        </div>

        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Reference
          </span>

          <span className="font-black text-link">
            {paymentResult?.reference}
          </span>
        </div>

        <div className="flex justify-between py-3 text-sm">
          <span className="text-muted">
            Session ID
          </span>

          <span className="font-black text-link">
            {paymentResult?.sessionId}
          </span>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-line-soft bg-tint p-4 text-sm leading-6 text-link">
        <CheckCircle2 className="mx-auto mb-2" />

        No logout is required. Access ends
        automatically when the package expires.
      </div>

      <div className="mt-5">
        <PrimaryButton onClick={onDone}>
          Done
          <Check size={18} />
        </PrimaryButton>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                            VOUCHER SENT VIEW                               */
/* -------------------------------------------------------------------------- */

function VoucherSentContent({
  selectedPackage,
  recipientPhone,
  paymentResult,
  onDone,
  onWifi,
}: {
  onWifi: boolean;
  selectedPackage?: PackagePlan;
  recipientPhone: string;
  paymentResult: PaymentResult | null;
  onDone: () => void;
}) {
  return (
    <div className="text-center">
      <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-tint text-link">
        <MessageSquareText size={46} />
      </div>

      <h3 className="mt-5 text-2xl font-black text-link">
        Voucher Ready
      </h3>

      <p className="mt-2 text-sm leading-6 text-muted">
        For:
      </p>

      <p className="mt-2 text-xl font-black text-link">
        {displayPhoneNumber(
          recipientPhone,
        )}
      </p>

      {paymentResult?.voucherUsername && (
        <BoughtCodeShare reference={paymentResult.reference} phone={recipientPhone} code={paymentResult.voucherUsername} packageName={selectedPackage?.name ?? "internet"} onWifi={onWifi} />
      )}

      <div className="mt-6 rounded-xl border border-line bg-surface p-4 text-left">
        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Package
          </span>

          <span className="font-black text-link">
            {selectedPackage?.name}
          </span>
        </div>

        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Username
          </span>

          <span className="font-black text-link">
            {paymentResult?.voucherUsername}
          </span>
        </div>

        <div className="flex justify-between border-b border-line-soft py-3 text-sm">
          <span className="text-muted">
            Password
          </span>

          <span className="font-black text-link">
            {paymentResult?.voucherPassword}
          </span>
        </div>

        <div className="flex justify-between py-3 text-sm">
          <span className="text-muted">
            Reference
          </span>

          <span className="font-black text-link">
            {paymentResult?.reference}
          </span>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-line bg-tint p-4 text-sm leading-6 text-link">
        The recipient can enter the username and
        password on the portal to connect.
      </div>

      <div className="mt-5">
        <PrimaryButton onClick={onDone}>
          Done
          <Check size={18} />
        </PrimaryButton>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                         RESELLER APPLICATION                               */
/* -------------------------------------------------------------------------- */

/** Step 1 of becoming an agent: name + phone (email optional). The rest is finished from the SMS link. */
function ShortAgentApplication({ routerIp, routerToken, onDone }: { routerIp: string | null; routerToken: string | null; onDone: () => void }) {
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ link: string; smsSent: boolean } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (form.name.trim().length < 2) return setError("Enter your full name.");
    if (form.phone.replace(/[^0-9]/g, "").length < 9) return setError("Enter your phone number.");
    setBusy(true);
    try {
      const response = await fetch("/api/portal/agent-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(routerToken ? { "x-hsp-rt": routerToken } : {}) },
        body: JSON.stringify({ step: "start", name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() || undefined, routerIp }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) setError(body.message ?? "Could not send. Try again.");
      else setSent({ link: String(body.link ?? ""), smsSent: Boolean(body.smsSent) });
    } catch {
      setError("Could not reach the service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm outline-none focus:border-focus";
  if (sent) {
    return (
      <div className="space-y-3 text-sm text-ink-2" data-testid="agent-apply-sent">
        <p className="font-semibold text-ink">
          {sent.smsSent ? `We sent an SMS to ${form.phone} with a link.` : "Your link is ready."}
        </p>
        <p>Open the link to add your ID and choose a password. The owner then approves you.</p>
        {sent.link && (
          <a href={sent.link} className="block break-all rounded-xl bg-[#f5f5f5] px-3 py-2 text-xs font-semibold text-ink underline">
            {sent.link}
          </a>
        )}
        <PrimaryButton onClick={onDone}>Done</PrimaryButton>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3" data-testid="agent-apply-short">
      <label className="block text-sm text-ink-2">
        Full name
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" className={input} />
      </label>
      <label className="block text-sm text-ink-2">
        Phone (WhatsApp)
        <input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" className={input} />
      </label>
      <label className="block text-sm text-ink-2">
        Email (optional)
        <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" className={input} />
      </label>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <PrimaryButton type="submit" loading={busy}>Send me the link</PrimaryButton>
    </form>
  );
}

function ResellerApplication({
  form,
  error,
  submitted,
  onChange,
  onSubmit,
  onDone,
}: {
  form: ResellerFormData;
  error: string;
  submitted: boolean;
  onChange: (
    field: keyof ResellerFormData,
    value: string,
  ) => void;
  onSubmit: (
    event: FormEvent<HTMLFormElement>,
  ) => void;
  onDone: () => void;
}) {
  const [showPassword, setShowPassword] = useState(false);

  if (submitted) {
    return (
      <div className="py-8 text-center">
        <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-link">
          <Send size={43} />
        </div>

        <h3 className="mt-5 text-2xl font-black text-link">
          Application Submitted
        </h3>

        <p className="mt-3 text-sm leading-6 text-muted">
          Your agent application has been
          received. Our team will contact you after
          reviewing it.
        </p>

        <div className="mt-6">
          <PrimaryButton onClick={onDone}>
            Done
            <Check size={18} />
          </PrimaryButton>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4"
    >
      <InputField
        label="Full name"
        value={form.fullName}
        placeholder="Enter your full name"
        icon={UserRound}
        required
        onChange={(value) =>
          onChange("fullName", value)
        }
      />

      <InputField
        label="Choose a username"
        value={form.username}
        placeholder="e.g. kwame.sells"
        icon={CircleUserRound}
        required
        onChange={(value) =>
          onChange("username", value)
        }
      />

      <InputField
        label="Choose a password"
        value={form.password}
        placeholder="At least 6 characters"
        icon={KeyRound}
        type={showPassword ? "text" : "password"}
        required
        onChange={(value) =>
          onChange("password", value)
        }
        rightElement={
          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            className="text-faint"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        }
      />

      <InputField
        label="Phone number"
        value={displayPhoneNumber(
          form.phone,
        )}
        placeholder="055 123 4567"
        icon={Phone}
        type="tel"
        inputMode="tel"
        required
        onChange={(value) =>
          onChange(
            "phone",
            cleanPhoneNumber(value),
          )
        }
      />

      <label className="flex items-center gap-2 text-xs text-muted">
        <input
          type="checkbox"
          checked={form.whatsapp === form.phone && form.phone !== ""}
          onChange={(event) =>
            onChange("whatsapp", event.target.checked ? form.phone : "")
          }
          className="h-4 w-4 rounded border-line accent-focus"
        />
        My WhatsApp number is the same as my phone number
      </label>

      <InputField
        label="WhatsApp number"
        value={displayPhoneNumber(form.whatsapp)}
        placeholder="055 123 4567"
        icon={Phone}
        type="tel"
        inputMode="tel"
        required
        onChange={(value) => onChange("whatsapp", cleanPhoneNumber(value))}
      />

      <InputField
        label="Gmail / Email address"
        value={form.email}
        placeholder="you@gmail.com"
        icon={Mail}
        type="email"
        inputMode="email"
        required
        onChange={(value) =>
          onChange("email", value)
        }
      />

      <InputField
        label="Location or area"
        value={form.location}
        placeholder="Enter your location"
        icon={MapPin}
        required
        onChange={(value) =>
          onChange("location", value)
        }
      />

      <FileCaptureField
        label="ID Card — Front"
        icon={Upload}
        fileName={form.idFrontFileName}
        preview={form.idFrontImage}
        onSelect={(fileName, picture) => {
          onChange("idFrontFileName", fileName);
          onChange("idFrontImage", picture);
        }}
      />

      <FileCaptureField
        label="ID Card — Back"
        icon={Upload}
        fileName={form.idBackFileName}
        preview={form.idBackImage}
        onSelect={(fileName, picture) => {
          onChange("idBackFileName", fileName);
          onChange("idBackImage", picture);
        }}
      />

      <FileCaptureField
        label="Face Capture (selfie)"
        icon={Camera}
        fileName={form.faceCaptureFileName}
        preview={form.faceCaptureImage}
        onSelect={(fileName, picture) => {
          onChange("faceCaptureFileName", fileName);
          onChange("faceCaptureImage", picture);
        }}
        capture="user"
      />

      {error && (
        <p className="rounded-xl border border-red-200 bg-tint p-3 text-sm text-link">
          {error}
        </p>
      )}

      <PrimaryButton type="submit">
        Submit Application
        <Send size={18} />
      </PrimaryButton>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/*                                     PAGE                                   */
/* -------------------------------------------------------------------------- */

type LoadedConfig = {
  packages: PackagePlan[]; deactivated?: boolean; cloud?: { brand: string | null; loginUrl: string | null } | null; notices?: LiveAnnouncement[];
  payCountry?: unknown; payments?: "hubtel" | "paystack" | "sandbox" | "off" | null; authMethod?: string; trial?: TrialButton | null; rewards?: boolean;
  design?: Partial<PortalBranding> & { template: string }; currency?: unknown; hotspotLogin?: string;
};

function CaptivePortalPageInner({ initial }: { initial: LoadedConfig | null }) {
  const { routers, agents } = useDashboard();
  const searchParams = useSearchParams();
  // Which router's captive portal this page represents. In a real system
  // each router serves its own portal at its own address; here, since
  // this is one shared demo page, ?router=<ip> in the URL says which one
  // — falling back to the first router so the page still works without it.
  const portalRouterIp = searchParams.get("router") ?? routers[0]?.ip ?? null;
  // The admin's captive-portal settings for this router's site decide
  // which options customers see (e.g. "Buy for TV or another device").

  const [voucherUsername, setVoucherUsername] =
    useState("");

  const [voucherPassword, setVoucherPassword] =
    useState("");

  const [
    showVoucherPassword,
    setShowVoucherPassword,
  ] = useState(false);

  const [voucherError, setVoucherError] =
    useState("");

  const [
    connectedFromVoucher,
    setConnectedFromVoucher,
  ] = useState(false);

  const [buyModalOpen, setBuyModalOpen] =
    useState(false);

  const [buyStage, setBuyStage] =
    useState<BuyStage>("form");

  const [
    selectedPackageId,
    setSelectedPackageId,
  ] = useState("");

  const [buyerType, setBuyerType] =
    useState<BuyerType>("self");

  const [deviceMac, setDeviceMac] = useState("");
  const [offersOptIn, setOffersOptIn] = useState(false);
  const [buyerEmail, setBuyerEmail] = useState("");

  const [
    recipientPhone,
    setRecipientPhone,
  ] = useState("");

  const [
    paymentPhone,
    setPaymentPhone,
  ] = useState("");

  const [
    purchaseError,
    setPurchaseError,
  ] = useState("");

  const [
    paymentStage,
    setPaymentStage,
  ] = useState<PaymentStage>("initiating");

  const [
    elapsedSeconds,
    setElapsedSeconds,
  ] = useState(0);

  const [
    paymentResult,
    setPaymentResult,
  ] = useState<PaymentResult | null>(
    null,
  );

  const [
    resellerModalOpen,
    setResellerModalOpen,
  ] = useState(false);

  const [
    resellerForm,
    setResellerForm,
  ] = useState<ResellerFormData>(
    emptyResellerForm,
  );

  const [
    resellerError,
    setResellerError,
  ] = useState("");

  const [
    resellerSubmitted,
    setResellerSubmitted,
  ] = useState(false);

  const paymentTimers =
    useRef<number[]>([]);

  // The business's own packages; empty until they load. Never sample packages.
  const [plans, setPlans] = useState<PackagePlan[]>(initial?.packages ?? []);
  const [payMode, setPayMode] = useState<"hubtel" | "paystack" | "sandbox" | "off" | null>(initial?.payments ?? null);
  /** Paystack Telecel: the customer types the code from their phone. */
  const [needOtp, setNeedOtp] = useState(false);
  /** Outside Ghana: the payment method picked (M-PESA, Orange Money, …), and Nigeria's account to pay into. */
  const [payMethod, setPayMethod] = useState("");
  const [transfer, setTransfer] = useState<TransferDetails | null>(null);
  const [oneLogin, setOneLogin] = useState(initial?.authMethod === "PIN Only");
  const [purchaseRef, setPurchaseRef] = useState<string | null>(null);
  const routerToken = searchParams.get("rt");
  // Ruijie (Reyee EG) gateways open the portal with their own parameters (custom template in the
  // gateway's Third-party Authentication): vendor=ruijie, login_url=<gateway login>, client_mac=…
  const ruijie = searchParams.get("vendor") === "ruijie";
  // Virtual Gateway: access points that run the login themselves (Omada, OpenWrt, other brands) and
  // check vouchers with HotspotPro RADIUS. The brand comes in the address (/portal/g/<brand>/<token>)
  // or from the gateway's settings; each brand takes the voucher at its own login address.
  const [cloudConfig, setCloudConfig] = useState<{ brand: string | null; loginUrl: string | null } | null>(initial?.cloud ?? null);
  const vendorParam = (searchParams.get("vendor") ?? "").toLowerCase();
  // Virtual Gateway: each device says its brand in the address. Ruijie keeps its own login flow (vendor=ruijie).
  const cloudBrand = ruijie
    ? null
    : ["omada", "eap", "openwrt", "other", "cudy", "grandstream", "mikrotik", "unifi"].includes(vendorParam)
      ? vendorParam
      : cloudConfig?.brand ?? null;
  const hotspotLoginFromQuery = searchParams.get("login") ?? searchParams.get("login_url");
  const [hotspotLoginFallback, setHotspotLoginFallback] = useState("http://10.10.0.1/login");
  // The captive portal template and branding chosen for this router's site (Template / Design tabs).
  const [design, setDesign] = useState<(Partial<PortalBranding> & { template: string }) | null>(typeof initial?.design?.template === "string" ? initial.design : null);
  // False only when the settings did not come with the page and are still being asked for.
  const [loaded, setLoaded] = useState(!!initial);
  const [connectingWifi, setConnectingWifi] = useState(false);
  // The business's HotspotPro subscription ran out: the portal only says to contact support.
  const [deactivated, setDeactivated] = useState(initial?.deactivated === true);
  const [trial, setTrial] = useState<TrialButton | null>(initial?.trial ?? null);
  const [rewards, setRewards] = useState(initial?.rewards === true);
  // This phone's voucher may be about to finish; and customers may let it renew by itself.
  const [runningOut, setRunningOut] = useState(false);
  const [autoRenewOffered, setAutoRenewOffered] = useState(false);
  const [autoRenew, setAutoRenew] = useState(false);
  // The voucher is on another phone: what the customer types to show that it is theirs.
  const [askProof, setAskProof] = useState(false);
  const [proof, setProof] = useState("");
  const [moveCode, setMoveCode] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  // This phone's MAC address, as the router or access point wrote it in the address.
  const macText = (param("mac", "clientMac", "client_mac", "umac") ?? "").replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  const phoneMac = macText.length === 12 ? macText.match(/../g)!.join(":") : "";
  // Told to the server, so the business sees whether its login page comes back when a voucher ends.
  useEffect(() => {
    if (phoneMac && routerToken) void fetch("/api/portal/opened", { method: "POST", headers: { "Content-Type": "application/json", "x-hsp-rt": routerToken }, body: JSON.stringify({ mac: phoneMac }), keepalive: true }).catch(() => undefined);
  }, [phoneMac, routerToken]);
  // Notices and adverts from HotspotPro for this business's customers (Super admin → Announcements).
  const [notices, setNotices] = useState<LiveAnnouncement[]>(initial?.notices ?? []);

  // CoovaChilli and Cudy bring the customer back here after a login: res=success or res=failed.
  // The address and reason they add are not used: anyone could write their own into a link.
  const chilliResult = cloudBrand === "openwrt" || cloudBrand === "cudy" ? (searchParams.get("res") ?? "") : "";
  useEffect(() => {
    if (chilliResult === "failed" || chilliResult === "reject") {
      const timer = window.setTimeout(() => setVoucherError("The WiFi did not accept this voucher. Check it and tap Connect again."), 0);
      return () => window.clearTimeout(timer);
    }
    if (chilliResult !== "success" && chilliResult !== "already") return;
    const shown = window.setTimeout(() => setConnectedFromVoucher(true), 0);
    const go = window.setTimeout(() => window.location.replace("https://www.google.com/"), 1500);
    return () => { window.clearTimeout(shown); window.clearTimeout(go); };
  }, [chilliResult]);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams();
    if (portalRouterIp) query.set("router", portalRouterIp);
    if (routerToken) query.set("rt", routerToken);
    // They normally came with the page (see page.tsx). Only when they did not are they asked for here.
    const waited = initial ? 0 : window.setTimeout(() => setLoaded(true), 8000);
    (initial ? Promise.resolve(initial) : fetch(`/api/portal/config?${query}`).then((response) => (response.ok ? response.json() : null)))
      .then((config) => {
        if (cancelled || !config || !Array.isArray(config.packages)) return;
        setDeactivated(config.deactivated === true);
        if (config.cloud) setCloudConfig(config.cloud);
        if (Array.isArray(config.notices)) setNotices(config.notices as LiveAnnouncement[]);
        setPlans(config.packages as PackagePlan[]);
        setPayCountry(config.payCountry);
        setPayMode(config.payments);
        setOneLogin(config.authMethod === "PIN Only");
        setTrial(config.trial ?? null);
        setRewards(config.rewards === true);
        setRunningOut(config.runningOut === true);
        setAutoRenewOffered(config.autoRenew === true);
        if (config.design && typeof config.design.template === "string") setDesign(config.design);
        applyBusinessCurrency(config.currency);
        if (typeof config.hotspotLogin === "string" && /^https?:\/\//.test(config.hotspotLogin)) {
          setHotspotLoginFallback(config.hotspotLogin);
        }
        if (config.packages[0]) setSelectedPackageId(config.packages[0].id);
      })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => {
      cancelled = true;
      window.clearTimeout(waited);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalRouterIp, routerToken]);

  // Hand the customer's login back to the router via POST (top-level navigation).
  // GET query logins do not put phones online on current HotspotPro profiles.
  // The first of these query parameters that is set (brands spell them differently).
  function param(...names: string[]) {
    for (const name of names) {
      const value = searchParams.get(name);
      if (value) return value;
    }
    return "";
  }

  function submitForm(action: string, method: "GET" | "POST", fields: Record<string, string>) {
    const form = document.createElement("form");
    form.method = method;
    form.action = action;
    form.acceptCharset = "UTF-8";
    form.style.display = "none";
    for (const [name, value] of Object.entries(fields)) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
  }

  async function cloudLogin(username: string, password: string) {
    const fail = (message: string) => {
      setVoucherError(message);
      setConnectedFromVoucher(false);
      setConnectingWifi(false);
    };
    setConnectingWifi(true);
    setConnectedFromVoucher(false);
    const after = param("originUrl", "originalUrl", "userurl", "redirect", "url", "dst") || "https://www.google.com/";
    try {
      if (cloudBrand === "omada") {
        // Omada External Portal + External RADIUS: the voucher goes to the controller's browserauth form.
        const target = param("target");
        if (!target) return fail("This WiFi did not open the login page the usual way. Turn WiFi off and on, then open any website.");
        const port = param("targetPort");
        const isName = !/^\d{1,3}(\.\d{1,3}){3}$/.test(target);
        const given = param("scheme").toLowerCase();
        const scheme = given === "http" || given === "https" ? given : isName || port === "8843" || port === "443" ? "https" : "http";
        const fields: Record<string, string> = {
          clientMac: param("clientMac"),
          clientIp: param("clientIp", "clientIP"),
          ssidName: param("ssidName"),
          radioId: param("radioId") || "0",
          vid: param("vid"),
          authType: "2",
          originUrl: after,
          username,
          password,
        };
        const apMac = param("apMac");
        if (apMac) fields.apMac = apMac;
        else fields.gatewayMac = param("gatewayMac", "GatewayMac");
        submitForm(`${scheme}://${target}${port ? `:${port}` : ""}/portal/radius/browserauth`, "POST", fields);
        return;
      }
      if (cloudBrand === "eap") {
        // One TP-Link EAP with no controller: it adds its own address and the phone's, and takes the voucher itself.
        const target = param("target");
        if (!/^[\w.-]+(:\d+)?$/.test(target)) return fail("This WiFi did not open the login page the usual way. Turn WiFi off and on, then open any website.");
        submitForm(`http://${target}/portal/auth`, "POST", { username, password, clientMac: param("clientMac") });
        return;
      }
      if (cloudBrand === "openwrt" || cloudBrand === "cudy") {
        // CoovaChilli (also inside Cudy routers): the password is scrambled with the login challenge, then sent to its own logon address.
        const uamip = param("uamip");
        const challenge = param("challenge");
        if (!uamip || !challenge) return fail("This WiFi did not open the login page the usual way. Turn WiFi off and on, then open any website.");
        const res = await fetch(`/api/portal/chilli-pap?rt=${encodeURIComponent(routerToken ?? "")}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(routerToken ? { "x-hsp-rt": routerToken } : {}) },
          body: JSON.stringify({ rt: routerToken, challenge, password }),
        });
        const data = (await res.json().catch(() => null)) as { password?: string } | null;
        if (!res.ok || !data?.password) return fail("Could not finish the WiFi login. Tap Connect again.");
        const query = new URLSearchParams({ username, password: data.password, userurl: after });
        window.location.href = `http://${uamip}:${param("uamport") || "3990"}/logon?${query}`;
        return;
      }
      if (cloudBrand === "unifi") {
        // UniFi checks the code on its own hotspot page (RADIUS); this page is only where it is bought.
        setConnectingWifi(false);
        setVoucherError(`Your code is ${username}. Go back to the WiFi login page and type it there to get online.`);
        return;
      }
      // Other brands (MikroTik access points, Grandstream…): their captive portal passes its login
      // address (MikroTik: link-login-only), or the owner typed it in.
      const action = [param("login_url", "loginurl", "login", "link-login", "link-login-only"), cloudConfig?.loginUrl ?? ""].find((u) => /^https?:\/\//.test(u));
      if (!action) return fail("This access point did not say where to log in. Ask the owner to add its login address in HotspotPro.");
      submitForm(action, "POST", { username, password, dst: after, url: after, popup: "false" });
    } catch {
      fail("Could not finish the WiFi login. Stay on this WiFi and tap Connect again.");
    }
  }

  function routerLogin(username: string, password: string, loginUrl?: string | null) {
    if (cloudBrand) {
      void cloudLogin(username, password);
      return;
    }
    const action =
      (ruijie && hotspotLoginFromQuery && /^https?:\/\//.test(hotspotLoginFromQuery) ? hotspotLoginFromQuery : null) ||
      (loginUrl && /^https?:\/\//.test(loginUrl) ? loginUrl : null) ||
      (hotspotLoginFromQuery && /^https?:\/\//.test(hotspotLoginFromQuery) ? hotspotLoginFromQuery : null) ||
      (hotspotLoginFallback && /^https?:\/\//.test(hotspotLoginFallback) ? hotspotLoginFallback : null);
    if (!action) {
      setVoucherError("Could not reach the WiFi login on this router. Stay on this WiFi, open any website (or tap the network again), then enter the voucher.");
      setConnectedFromVoucher(false);
      setConnectingWifi(false);
      return;
    }
    setConnectingWifi(true);
    setConnectedFromVoucher(false);
    // Prefer a real <form> POST so iOS captive / Safari will navigate to the gateway HTTP login.
    const form = document.createElement("form");
    // Ruijie's gateway login (WiFiDog-style ext_login) takes the fields in the address, so GET there.
    form.method = ruijie ? "GET" : "POST";
    form.action = action;
    form.acceptCharset = "UTF-8";
    form.setAttribute("autocomplete", "off");
    form.style.display = "none";
    const fields: Record<string, string> = {
      username,
      password,
      // After MikroTik accepts the login, send the customer to Google.
      dst: "https://www.google.com/",
      popup: "false",
    };
    for (const [name, value] of Object.entries(fields)) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    try {
      form.submit();
    } catch {
      setVoucherError("Could not finish WiFi login. Stay on this WiFi and try Connect again.");
      setConnectingWifi(false);
    }
  }

  const selectedPackage =
    plans.find(
      (plan) =>
        plan.id === selectedPackageId,
    );

  const place = payCountry();
  const detectedPaymentNetworkId: string = place
    ? place.methods.length === 1
      ? place.methods[0].id
      : payMethod || "unknown"
    : detectPaymentNetwork(paymentPhone);

  const detectedPaymentNetwork = place
    ? methodNetwork(detectedPaymentNetworkId)
    : paymentNetworks[detectedPaymentNetworkId as PaymentNetworkId];

  useEffect(() => {
    if (
      !buyModalOpen ||
      buyStage !== "processing"
    ) {
      return;
    }

    const interval =
      window.setInterval(() => {
        setElapsedSeconds(
          (current) => current + 1,
        );
      }, 1000);

    return () =>
      window.clearInterval(interval);
  }, [buyModalOpen, buyStage]);

  useEffect(() => {
    if (
      buyModalOpen ||
      resellerModalOpen
    ) {
      document.body.style.overflow =
        "hidden";
    } else {
      document.body.style.overflow =
        "";
    }

    return () => {
      document.body.style.overflow =
        "";
    };
  }, [
    buyModalOpen,
    resellerModalOpen,
  ]);

  useEffect(() => {
    return () => {
      paymentTimers.current.forEach(
        (timer) =>
          window.clearTimeout(timer),
      );
    };
  }, []);

  function clearPaymentTimers() {
    paymentTimers.current.forEach(
      (timer) => {
        window.clearTimeout(timer);
        window.clearInterval(timer);
      },
    );

    paymentTimers.current = [];
  }

  function resetBuyModal() {
    clearPaymentTimers();

    setBuyStage("form");
    setPurchaseRef(null);
    setSelectedPackageId(plans[0]?.id ?? "");
    setBuyerType("self");
    setRecipientPhone("");
    setDeviceMac("");
    setPaymentPhone("");
    setPurchaseError("");
    setPaymentStage("initiating");
    setElapsedSeconds(0);
    setPaymentResult(null);
  }

  function openBuyModal() {
    resetBuyModal();
    setBuyModalOpen(true);
  }

  function closeBuyModal() {
    if (buyStage === "processing") {
      return;
    }

    setBuyModalOpen(false);

    window.setTimeout(() => {
      resetBuyModal();
    }, 200);
  }

  function handleVoucherLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    voucherLogin(voucherUsername.trim(), voucherPassword.trim());
  }

  // Came here by scanning the QR code on a printed voucher: signed in with it at once.
  const scanLogin = useRef(voucherLogin);
  useEffect(() => { scanLogin.current = voucherLogin; });
  useEffect(() => {
    if (!loaded || (!routerToken && !cloudBrand)) return;
    const timer = window.setTimeout(() => {
      const scan = takeScanned();
      if (!scan) return;
      setVoucherUsername(scan.code);
      setVoucherPassword(scan.password);
      scanLogin.current(scan.code, scan.password, true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loaded, routerToken, cloudBrand]);

  function voucherLogin(username: string, typedPassword: string, scanned = false) {
    setVoucherError("");
    setConnectedFromVoucher(false);

    const password = oneLogin && !scanned ? username : typedPassword;
    if (!username) {
      setVoucherError(oneLogin ? "Enter your voucher code." : "Enter the username.");
      return;
    }
    if (!oneLogin && !password) {
      setVoucherError("Enter the password.");
      return;
    }

    setConnectingWifi(true);
    const attempt = async (retry: boolean): Promise<void> => {
      const response = await fetch("/api/portal/voucher", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(routerToken ? { "x-hsp-rt": routerToken } : {}) },
        body: JSON.stringify({ username, password, mac: phoneMac || undefined, phone: customerPhone.trim() || undefined, proof: (askProof && proof.trim()) || undefined, current: ownCode() || undefined }),
      });
      const body = await response.json().catch(() => ({}));
      if ((!response.ok || !body.valid) && retry && body.code === "invalid") {
        // New vouchers can take a moment to reach the server — try once more.
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
        return attempt(false);
      }
      if (!response.ok || !body.valid) {
        setConnectingWifi(false);
        setConnectedFromVoucher(false);
        setAskProof(body.code === "other_phone");
        setVoucherError(
          typeof body.message === "string" && body.message
            ? body.message
            : "That voucher isn't valid.",
        );
        return;
      }
      if (routerToken && (body.code === "added" || body.code === "running")) {
        // This phone still had time or data: the new voucher went on top of it. Show the total.
        window.location.assign(`/portal/status?rt=${encodeURIComponent(routerToken)}${body.code === "added" ? "&added=1" : ""}#u=${encodeURIComponent(username)}&m=${phoneMac}`);
        return;
      }
      setVoucherError("");
      setAskProof(false);
      setMoveCode(typeof body.moveCode === "string" ? body.moveCode : "");
      // Do not mark connected yet — MikroTik must accept the login first.
      const waitMs = typeof body.waitMs === "number" ? body.waitMs : 0;
      const jobId = typeof body.jobId === "string" ? body.jobId : "";
      const ticketId = typeof body.ticketId === "string" ? body.ticketId : "";
      const continueUrl =
        typeof body.continueUrl === "string" && /^https?:\/\//.test(body.continueUrl)
          ? body.continueUrl
          : "";
      const mikrotikUser =
        typeof body.loginUsername === "string" && body.loginUsername ? body.loginUsername : username;
      const mikrotikPass =
        typeof body.loginPassword === "string" && body.loginPassword ? body.loginPassword : password;
      const hotspotLogin =
        typeof body.hotspotLogin === "string" && /^https?:\/\//.test(body.hotspotLogin)
          ? body.hotspotLogin
          : null;
      setVoucherError("Preparing this WiFi login…");
      // Wait until the router has downloaded hp-go.html (login-ready).
      // Never treat job "ok" as page-ready — import can succeed while fetch of hp-go failed,
      // and opening a missing page bounces the phone straight back to the captive portal.
      const deadline = Date.now() + Math.max(waitMs, ticketId ? 32000 : jobId ? 18000 : 800);
      let pageReady = !ticketId;
      let jobFailed = false;
      while (Date.now() < deadline && !pageReady && !jobFailed) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        if (ticketId && routerToken) {
          try {
            const ready = await fetch(`/api/portal/login-ready?t=${encodeURIComponent(ticketId)}`, {
              headers: { "x-hsp-rt": routerToken },
              cache: "no-store",
            });
            const readyBody = await ready.json().catch(() => ({}));
            if (readyBody.ready) pageReady = true;
          } catch {
            /* keep waiting */
          }
        }
        if (jobId && routerToken && !pageReady) {
          try {
            const ready = await fetch(`/api/portal/job?id=${encodeURIComponent(jobId)}`, {
              headers: { "x-hsp-rt": routerToken },
              cache: "no-store",
            });
            const readyBody = await ready.json().catch(() => ({}));
            if (readyBody.status === "failed") jobFailed = true;
          } catch {
            /* keep waiting */
          }
        }
        if (!ticketId && !jobId) break;
      }
      setVoucherError("");
      if (jobFailed) {
        setConnectingWifi(false);
        setVoucherError(
          "The router could not finish this login. Stay on this WiFi and tap Connect again. If it keeps failing, check that the router is Online in HotspotPro.",
        );
        return;
      }
      // Ruijie gateway: it asks HotspotPro RADIUS when the voucher is sent to its own login.
      if (ruijie || cloudBrand) {
        setConnectedFromVoucher(true);
        routerLogin(mikrotikUser, mikrotikPass, null);
        return;
      }
      // Prefer HTTP auto-login on the gateway only after the router downloaded it.
      // No ?_= cache-bust — MikroTik static hotspot files often 404 on unknown query strings.
      if (continueUrl && pageReady) {
        setConnectingWifi(true);
        setConnectedFromVoucher(true);
        window.location.replace(continueUrl);
        return;
      }
      // Fallback: POST to MikroTik /login when captive opened the portal with ?login= (or known gateway).
      // Only after we gave the router time to receive the voucher user.
      if (hotspotLogin || hotspotLoginFromQuery || hotspotLoginFallback) {
        setConnectedFromVoucher(true);
        routerLogin(mikrotikUser, mikrotikPass, hotspotLogin);
        return;
      }
      setConnectingWifi(false);
      setVoucherError(
        "The router did not pick up this voucher in time. Stay on this WiFi, wait a few seconds, and tap Connect again. If it keeps failing, check that the router is Online in HotspotPro.",
      );
    };
    void attempt(true).catch(() => {
      setConnectingWifi(false);
      setVoucherError("Could not reach the service. Try again.");
    });
  }

  // Real payment: ask the server to start it, then watch for the result.
  async function startServerPayment() {
    if (!selectedPackage) return;
    setPaymentStage("initiating");
    setElapsedSeconds(0);
    setBuyStage("processing");
    try {
      const response = await fetch("/api/portal/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(routerToken ? { "x-hsp-rt": routerToken } : {}) },
        body: JSON.stringify({
          packageId: selectedPackage.id,
          phone: paymentPhone,
          buyerType,
          recipientPhone: buyerType === "other" ? recipientPhone : undefined,
          deviceMac: buyerType === "device" ? deviceMac : undefined,
          routerIp: portalRouterIp,
          marketingOptIn: offersOptIn,
          email: buyerEmail.trim() || undefined,
          autoRenew: buyerType === "self" && autoRenewOffered && autoRenew,
          method: payCountry() ? detectedPaymentNetworkId : undefined,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setBuyStage("form");
        setPurchaseError(body.message ?? "The payment could not be started.");
        return;
      }
      setPurchaseRef(body.reference);
      setPaymentStage("waiting");
      const reference: string = body.reference;
      const timer = window.setInterval(async () => {
        try {
          const r = await fetch(`/api/portal/purchase/${reference}`);
          const status = await r.json();
          setNeedOtp(status.status === "pending" && status.otp === true);
          setTransfer(status.status === "pending" && status.transfer ? (status.transfer as TransferDetails) : null);
          if (status.status === "paid") {
            window.clearInterval(timer);
            setPaymentStage("confirming");
            const result: PaymentResult = {
              reference,
              sessionId: reference,
              completedAt: status.paidAt ?? new Date().toISOString(),
              voucherUsername: status.voucher?.username,
              voucherPassword: status.voucher?.password,
            };
            setPaymentResult(result);
            if (buyerType === "self") {
              setBuyStage("connected");
              // Through the same steps as a typed code: the new voucher must reach the router before it is used there.
              if (result.voucherUsername) {
                const boughtPassword = result.voucherPassword ?? result.voucherUsername;
                setVoucherUsername(result.voucherUsername);
                setVoucherPassword(boughtPassword);
                voucherLogin(result.voucherUsername, boughtPassword);
              }
            } else if (buyerType === "device") {
              // Package is locked to the TV MAC on the router; show success for that device.
              setBuyStage("connected");
            } else {
              setBuyStage("voucher-sent");
            }
          } else if (status.status === "failed" || status.status === "expired") {
            window.clearInterval(timer);
            setBuyStage("form");
            setPurchaseError(status.reason ?? "The payment did not go through.");
          }
        } catch {
          // keep trying
        }
      }, 2000);
      paymentTimers.current = [timer];
    } catch {
      setBuyStage("form");
      setPurchaseError("Could not reach the service. Try again.");
    }
  }

  async function sendOtp(otp: string): Promise<string> {
    if (!purchaseRef) return "Start the payment again.";
    const r = await fetch(`/api/portal/purchase/${purchaseRef}/otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ otp }),
    }).catch(() => null);
    if (!r) return "Could not reach the service. Try again.";
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return body.message ?? "That code did not work.";
    setNeedOtp(false);
    return "";
  }

  async function sandboxDecision(outcome: "pay" | "fail") {
    if (!purchaseRef) return;
    await fetch(`/api/portal/purchase/${purchaseRef}/sandbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome }),
    }).catch(() => undefined);
  }

  function startPayment() {
    setPurchaseError("");

    if (!selectedPackage) {
      setPurchaseError(
        "Select an internet package.",
      );

      return;
    }

    if (
      buyerType === "other" &&
      !isValidGhanaPhone(
        recipientPhone,
      )
    ) {
      setPurchaseError(
        `Enter a valid ${payCountry() ? "" : "Ghanaian "}recipient phone number.`,
      );

      return;
    }

    if (
      buyerType === "device" &&
      !/^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/.test(
        deviceMac.trim(),
      )
    ) {
      setPurchaseError(
        "Enter the device MAC address, e.g. A4:C3:F0:12:34:56.",
      );

      return;
    }

    if (
      !isValidGhanaPhone(paymentPhone)
    ) {
      setPurchaseError(
        payCountry() ? "Enter a valid phone number." : "Enter a valid Ghanaian Mobile Money number.",
      );

      return;
    }

    if (
      detectedPaymentNetworkId ===
      "unknown"
    ) {
      setPurchaseError(
        payCountry() ? "Choose how you will pay." : "The payment network could not be detected.",
      );

      return;
    }

    clearPaymentTimers();

    if (payMode === "off") {
      setPurchaseError("Online payment isn't available here yet. Please buy a voucher from an attendant.");
      return;
    }
    if (payMode !== null) {
      void startServerPayment();
      return;
    }

    // The business's packages and payment settings did not load: nothing can be sold yet.
    setPurchaseError("Could not load the packages. Check your connection and open this page again.");
  }

  function completeBuyFlow() {
    setBuyModalOpen(false);

    window.setTimeout(() => {
      resetBuyModal();
    }, 200);
  }

  function openResellerModal() {
    setResellerForm(
      emptyResellerForm,
    );

    setResellerError("");
    setResellerSubmitted(false);
    setResellerModalOpen(true);
  }

  function closeResellerModal() {
    setResellerModalOpen(false);
  }

  async function handleResellerSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setResellerError("");

    if (
      !resellerForm.fullName.trim()
    ) {
      setResellerError(
        "Enter your full name.",
      );

      return;
    }

    if (
      !isValidGhanaPhone(
        resellerForm.phone,
      )
    ) {
      setResellerError(
        "Enter a valid Ghanaian phone number.",
      );

      return;
    }

    if (
      !resellerForm.email.includes(
        "@",
      ) ||
      !resellerForm.email.includes(
        ".",
      )
    ) {
      setResellerError(
        "Enter a valid email address.",
      );

      return;
    }

    if (
      !resellerForm.location.trim()
    ) {
      setResellerError(
        "Enter your location or area.",
      );

      return;
    }

    const usernameIssue = usernameProblem(resellerForm.username, agents);
    if (usernameIssue) {
      setResellerError(usernameIssue);
      return;
    }

    const emailIssue = emailProblem(resellerForm.email, agents);
    if (emailIssue) {
      setResellerError(
        emailIssue.includes("already exists")
          ? "An application or account with this email already exists. If it's yours, sign in or contact admin."
          : emailIssue,
      );
      return;
    }

    if (!resellerForm.password || resellerForm.password.length < 6) {
      setResellerError("Choose a password with at least 6 characters.");
      return;
    }

    if (!resellerForm.idFrontFileName || !resellerForm.idBackFileName) {
      setResellerError("Upload both the front and back of your ID.");
      return;
    }

    if (!resellerForm.faceCaptureFileName) {
      setResellerError("Take a face capture (selfie) to verify your identity.");
      return;
    }

    if (!isValidGhanaPhone(resellerForm.whatsapp)) {
      setResellerError("Enter a valid WhatsApp number.");
      return;
    }

    try {
      const response = await fetch("/api/portal/agent-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(routerToken ? { "x-hsp-rt": routerToken } : {}) },
        body: JSON.stringify({
          name: resellerForm.fullName.trim(),
          email: resellerForm.email.trim(),
          username: resellerForm.username,
          phone: resellerForm.phone,
          whatsapp: resellerForm.whatsapp,
          location: resellerForm.location,
          password: resellerForm.password,
          routerIp: portalRouterIp,
          idFrontFileName: resellerForm.idFrontFileName,
          idBackFileName: resellerForm.idBackFileName,
          faceCaptureFileName: resellerForm.faceCaptureFileName,
          idFrontImage: resellerForm.idFrontImage || undefined,
          idBackImage: resellerForm.idBackImage || undefined,
          faceCaptureImage: resellerForm.faceCaptureImage || undefined,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setResellerError(body.message ?? "Could not submit your application. Try again.");
        return;
      }
    } catch {
      setResellerError("Could not reach the service. Try again.");
      return;
    }

    setResellerSubmitted(true);
  }

  if (!loaded) return <PortalLoading />;

  // A copy: the template tokens themselves must not change.
  const portalThemeObj = { ...themeWithOverrides(design?.template, design?.accent, {
    page: design?.page,
    header: design?.header,
    ink: design?.ink,
    corner: design?.corner,
  }) };
  // The owner's background picture sits over the template's page colour.
  if (design?.backgroundImage) {
    portalThemeObj.pageBg = `url("${design.backgroundImage}") center / cover no-repeat fixed, ${portalThemeObj.pageBg}`;
  }

  if (deactivated) {
    const phone = (design?.supportPhone ?? "").replace(/[^0-9+]/g, "");
    const whatsapp = whatsappHref(design?.whatsapp ?? "", design?.whatsappIntl);
    return (
      <main data-testid="portal-deactivated" className="flex min-h-screen items-start justify-center bg-[#f1f5f9] px-4 py-12 text-[#0f172a]">
        <div className="w-full max-w-sm rounded-3xl border border-[#e2e8f0] bg-surface p-7 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-2xl font-bold text-red-600">!</div>
          {design?.businessName && <p className="text-sm text-[#64748b]">{design.businessName}</p>}
          <h1 className="mt-1 text-2xl font-bold">Network unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#475569]">This Wi-Fi network has been deactivated. Please contact the network administrator to restore service.</p>
          {phone && (
            <a href={`tel:${phone}`} className="mt-5 block rounded-xl bg-primary px-4 py-3 text-sm font-bold text-on-primary">
              Call the administrator: {design?.supportPhone}
            </a>
          )}
          {whatsapp && (
            <a href={whatsapp} className="mt-2 block rounded-xl bg-[#16a34a] px-4 py-3 text-sm font-bold text-white">
              WhatsApp: {design?.whatsapp}
            </a>
          )}
          {design?.email && <p className="mt-3 text-sm text-[#475569]">Email: {design.email}</p>}
        </div>
      </main>
    );
  }

  return (
    <main
      className="flex min-h-screen flex-col justify-center bg-tint px-3 py-6 text-[#1e3a8a] sm:py-10"
      data-pt={portalThemeObj.key}
      data-pt-style={portalThemeObj.cardStyle}
      {...(portalThemeObj.dark ? { "data-pt-dark": "" } : {})}
      {...(design?.header ? { "data-pt-own-header": "" } : {})}
      style={{
        ...(themeVars(portalThemeObj) as React.CSSProperties),
        ...(design?.font && design.font !== "Work Sans" ? { ["--pt-font" as string]: `"${design.font}", ${portalThemeObj.font}` } : {}),
      }}
    >
      <style>{PORTAL_THEME_CSS}</style>
      <PortalBrandingContext.Provider value={design ?? {}}>
      <PortalBrandName.Provider value={design?.businessName}>
      <PortalAnnouncement />
      {notices.length > 0 && (
        <div className="mx-auto mb-3 w-full max-w-md overflow-hidden rounded-2xl" data-testid="portal-notices">
          <AnnouncementBar audience="portal" items={notices} />
        </div>
      )}
      <div className="pt-card mx-auto w-full max-w-[450px] overflow-hidden rounded-[28px] border border-line bg-surface shadow-sm">
        <div className="px-6 py-10 sm:px-10 md:py-12">
          {routerToken && <WhatYouHave token={routerToken} />}
          <HomePortal
            voucherUsername={
              voucherUsername
            }
            voucherPassword={
              voucherPassword
            }
            showPassword={
              showVoucherPassword
            }
            error={voucherError}
            connectedFromVoucher={
              connectedFromVoucher
            }
            connectingWifi={
              connectingWifi
            }
            onUsernameChange={(value) => {
              setVoucherUsername(value);
              setAskProof(false);
              setProof("");
            }}
            rewards={rewards}
            askProof={askProof}
            proof={proof}
            onProofChange={setProof}
            moveCode={moveCode}
            onPasswordChange={
              setVoucherPassword
            }
            onTogglePassword={() =>
              setShowVoucherPassword(
                (current) => !current,
              )
            }
            onVoucherLogin={
              handleVoucherLogin
            }
            onOpenBuy={openBuyModal}
            onOpenReseller={
              openResellerModal
            }
            oneLogin={oneLogin}
            phone={customerPhone}
            onPhoneChange={setCustomerPhone}
            plans={plans}
            onBuyPackage={(id) => {
              openBuyModal();
              setSelectedPackageId(id);
            }}
            trial={trial}
            token={routerToken}
            mac={phoneMac}
            onTrialCode={(code) => {
              setVoucherUsername(code);
              setVoucherPassword(code);
              voucherLogin(code, code);
            }}
          />
        </div>
      </div>

      <PortalFooter />

      {runningOut && phoneMac && routerToken && !buyModalOpen && !connectingWifi && !connectedFromVoucher && (
        <RunningOut token={routerToken} mac={phoneMac} onBuyMore={openBuyModal} />
      )}

      {buyModalOpen && (
        <ModalShell
          title={
            buyStage === "form"
              ? "Buy Internet"
              : buyStage ===
                  "processing"
                ? "Processing Payment"
                : buyStage ===
                    "connected"
                  ? "Payment Received"
                  : "Voucher Sent"
          }
          onClose={closeBuyModal}
          preventClose={
            buyStage === "processing"
          }
        >
          {buyStage === "form" && (
            <BuyForm
              selectedPackageId={
                selectedPackageId
              }
              buyerType={buyerType}
              recipientPhone={
                recipientPhone
              }
              paymentPhone={
                paymentPhone
              }
              detectedPaymentNetwork={
                detectedPaymentNetwork
              }
              payMethod={payMethod}
              onPayMethodChange={setPayMethod}
              autoRenew={autoRenewOffered ? autoRenew : null}
              onAutoRenewChange={setAutoRenew}
              allowDevice={design?.buyForDevice !== false}
              offersOptIn={offersOptIn}
              onOffersOptInChange={setOffersOptIn}
              email={buyerEmail}
              onEmailChange={setBuyerEmail}
              deviceMac={deviceMac}
              onDeviceMacChange={setDeviceMac}
              error={purchaseError}
              onPackageChange={
                setSelectedPackageId
              }
              onBuyerTypeChange={(
                type,
              ) => {
                setBuyerType(type);

                if (type !== "other") {
                  setRecipientPhone("");
                }
              }}
              onRecipientPhoneChange={
                setRecipientPhone
              }
              onPaymentPhoneChange={
                setPaymentPhone
              }
              onSubmit={startPayment}
              plans={plans}
            />
          )}

          {buyStage ===
            "processing" && (
            <ProcessingContent
              paymentStage={
                paymentStage
              }
              selectedPackage={
                selectedPackage
              }
              paymentNetwork={
                detectedPaymentNetwork
              }
              paymentPhone={
                paymentPhone
              }
              elapsedSeconds={
                elapsedSeconds
              }
              onSandbox={
                payMode === "sandbox" && purchaseRef
                  ? sandboxDecision
                  : undefined
              }
              onOtp={needOtp ? sendOtp : undefined}
              transfer={transfer}
            />
          )}

          {buyStage ===
            "connected" && (
            <ConnectedContent
              selectedPackage={
                selectedPackage
              }
              paymentResult={
                paymentResult
              }
              deviceMac={
                buyerType === "device"
                  ? deviceMac.trim()
                  : undefined
              }
              phone={paymentPhone}
              onWifi={!!routerToken}
              connecting={connectingWifi}
              loginNote={voucherError}
              onRetry={() => voucherLogin(voucherUsername, voucherPassword)}
              onDone={
                completeBuyFlow
              }
            />
          )}

          {buyStage ===
            "voucher-sent" && (
            <VoucherSentContent
              selectedPackage={
                selectedPackage
              }
              recipientPhone={
                recipientPhone || paymentPhone
              }
              onWifi={!!routerToken}
              paymentResult={
                paymentResult
              }
              onDone={
                completeBuyFlow
              }
            />
          )}
        </ModalShell>
      )}

      {resellerModalOpen && (
        <ModalShell title="Become an agent" subtitle="Name and phone. We text you a link to finish." onClose={closeResellerModal}>
          <ShortAgentApplication routerIp={portalRouterIp} routerToken={routerToken} onDone={closeResellerModal} />
        </ModalShell>
      )}
      </PortalBrandName.Provider>
      </PortalBrandingContext.Provider>
    </main>
  );
}
export default function PortalScreen({ initial }: { initial: Record<string, unknown> | null }) {
  return (
    <Suspense
      fallback={
        <PortalLoading />
      }
    >
      <CaptivePortalPageInner initial={initial as LoadedConfig | null} />
    </Suspense>
  );
}
