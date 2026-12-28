"use client";

// Payment gateway configuration — which gateway is active (PesaPal, etc),
// sandbox mode, and API credentials. "Request a new gateway" lets the
// admin ask for one that isn't in the list yet.

import { useState } from "react";
import { Check, Copy, Download, Eye, EyeOff, X } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { Field, inputClass, textareaClass } from "./SettingsFormControls";
import { onlinePayWith } from "@/lib/momoNetworks";
import { useCountry } from "../shared/useCountry";
import { InfoTip } from "../shared/InfoTip";
import { PaymentAccountsCard } from "./PaymentAccountsCard";
import { AgentPayoutsCard } from "./AgentPayoutsCard";
import { useBusinessAddress } from "./useBusinessAddress";
import { ServerConnectionPanel } from "./ServerConnectionPanel";

// Only gateways the server really takes payments through. More are added on request.
const GATEWAYS = ["Hubtel", "Paystack"];

// What the dropdown shows. The stored value stays the plain name.
const GATEWAY_LABELS: Record<string, string> = { Hubtel: "Hubtel (Ghana)", Paystack: "Paystack" };

type KeyCheck = { ok: boolean; live: boolean; currencies: string[]; message: string; businessCurrency?: string; currencyMatches?: boolean };

/** Live or test, from the start of a Paystack key. */
function keyMode(key: string | undefined): "live" | "test" | null {
  const k = (key ?? "").trim();
  return /^[sp]k_live_/.test(k) ? "live" : /^[sp]k_test_/.test(k) ? "test" : null;
}

function SecretBox({ value, onChange, testId }: { value: string; onChange: (v: string) => void; testId?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex overflow-hidden rounded-xl border border-line-strong bg-surface focus-within:border-focus">
      <input
        data-testid={testId}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        className="h-11 w-full px-3 text-sm outline-none"
      />
      <button type="button" aria-label={show ? "Hide" : "Show"} onClick={() => setShow((c) => !c)} className="flex items-center border-l border-line px-3 text-muted">
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

function HubtelGuide({ callbackUrl, returnUrl }: { callbackUrl: string; returnUrl: string }) {
  return (
    <div data-testid="hubtel-guide" className="rounded-xl bg-soft p-5">
      <p className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
        <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-on-primary">GH</span>
        Hubtel Online Checkout Setup Guide (Ghana)
      </p>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-2">
        <li>
          Register at{" "}
          <a href="https://hubtel.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline">
            hubtel.com
          </a>{" "}
          and create a <strong>Merchant Account</strong>.
        </li>
        <li>
          Complete business verification (KYC) and configure <strong>Online Checkout</strong> for your merchant account.
        </li>
        <li>
          From your <strong>Hubtel Dashboard</strong>, copy the matching <strong>API Key</strong>, <strong>API Secret</strong>, and{" "}
          <strong>Collection Account Number</strong> and enter them above.
        </li>
        <li>
          The <strong>Collection Account Number</strong> is sent to Hubtel as <code className="font-mono text-xs">merchantAccountNumber</code> and is also used in the Transaction Status Check URL.
        </li>
        <li>
          Hubtel Online Checkout redirects customers to <strong>pay.hubtel.com</strong>, where Hubtel handles OTP verification and payment method selection.
        </li>
        <li>Set the callback URL below — applied automatically per transaction.</li>
        <li>
          Submit your server&apos;s <strong>public IP addresses (max 4)</strong> to your Hubtel <strong>Retail Systems Engineer</strong> for Transaction Status Check whitelisting.
        </li>
        <li>
          Test with a small amount (e.g. <code className="font-mono text-xs">GHS 0.10</code>) before going live. If no callback arrives within 5 minutes, we fall back to the Status Check API automatically.
        </li>
      </ol>
      <div className="mt-4 space-y-2">
        <p className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink">
          <strong>Callback URL:</strong> <span data-testid="hubtel-guide-callback" className="break-all">{callbackUrl}</span>
        </p>
        <p className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink">
          <strong>Return URL:</strong> <span data-testid="hubtel-guide-return" className="break-all">{returnUrl}</span>
        </p>
      </div>
      <p className="mt-3 text-sm text-ink-2">
        <strong>Ghana only (GHS).</strong> Supports Mobile Money, Bank Card, Hubtel/G-Money/Zeepay wallets, GhQR, Cash and Cheque through Hubtel Online Checkout.
      </p>
    </div>
  );
}

// A gateway saved before it was taken off the list shows as the one that works.
const supported = <T extends { gateway: string }>(settings: T): T =>
  GATEWAYS.includes(settings.gateway) ? settings : { ...settings, gateway: GATEWAYS[0] };

export function PaymentSettingsPanel() {
  const address = useBusinessAddress();
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState("");
  const {
    paymentSettings,
    updatePaymentSettings,
    requestPaymentGateway,
  } = useDashboard();

  // Edits are a draft over the saved settings; with no draft the form shows what is saved.
  const [draft, setForm] = useState<ReturnType<typeof supported<typeof paymentSettings>> | null>(null);
  // Hubtel works in Ghana only: elsewhere it is offered only to a business that already saved its keys.
  const country = useCountry() ?? "Ghana";
  const payWith = onlinePayWith(country);
  const gateways = country === "Ghana" || paymentSettings.consumerKey?.trim() ? GATEWAYS : GATEWAYS.filter((g) => g !== "Hubtel");
  const kept = supported(paymentSettings);
  const form = draft ?? (gateways.includes(kept.gateway) ? kept : { ...kept, gateway: gateways[0]! });
  const [showKey, setShowKey] = useState(false);
  const [checking, setChecking] = useState(false);
  const [keyCheck, setKeyCheck] = useState<KeyCheck | null>(null);
  async function checkKeys() {
    setChecking(true);
    setKeyCheck(null);
    try {
      const r = await fetch("/api/payments/paystack-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretKey: form.paystackSecretKey ?? "" }),
      });
      const body = (await r.json().catch(() => ({}))) as Partial<KeyCheck> & { message?: string };
      setKeyCheck({ ok: !!body.ok, live: !!body.live, currencies: body.currencies ?? [], message: body.message ?? "", businessCurrency: body.businessCurrency, currencyMatches: body.currencyMatches });
    } catch {
      setKeyCheck({ ok: false, live: false, currencies: [], message: "Could not check right now. Try again." });
    } finally {
      setChecking(false);
    }
  }
  const [showSecret, setShowSecret] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);

  const [reqName, setReqName] = useState("");
  const [reqUrl, setReqUrl] = useState("");
  const [reqUsername, setReqUsername] = useState("");
  const [reqPassword, setReqPassword] = useState("");
  const [reqReason, setReqReason] = useState("");
  const [showReqPassword, setShowReqPassword] = useState(false);

  function save() {
    if (form.gateway === "Hubtel") {
      const missing = [
        !form.consumerKey.trim() && "API Key",
        !form.consumerSecret.trim() && "API Secret",
        !(form.collectionAccountNumber ?? "").trim() && "Collection Account Number",
      ].filter(Boolean);
      if (missing.length) {
        setFormError(`Hubtel needs: ${missing.join(", ")}.`);
        return;
      }
    }
    if (form.gateway === "Paystack" && !/^sk_(live|test)_\w{10,}$/.test((form.paystackSecretKey ?? "").trim())) {
      setFormError("Paystack needs your Secret Key (it starts with sk_live_ or sk_test_).");
      return;
    }
    if (form.gateway === "Paystack" && (form.paystackPublicKey ?? "").trim()) {
      const pub = (form.paystackPublicKey ?? "").trim();
      if (!/^pk_(live|test)_\w{10,}$/.test(pub)) {
        setFormError("The Public Key starts with pk_live_ or pk_test_. You may have pasted the secret key in its place.");
        return;
      }
      if (keyMode(pub) !== keyMode(form.paystackSecretKey)) {
        setFormError("Use both live keys or both test keys. One of them is live and the other is test.");
        return;
      }
    }
    setFormError("");
    updatePaymentSettings(form);
    setForm(null);
  }

  function submitRequest() {
    if (!reqName.trim()) return;
    requestPaymentGateway({
      gatewayName: reqName.trim(),
      loginUrl: reqUrl.trim(),
      testUsername: reqUsername.trim(),
      reason: reqReason.trim(),
    });
    setRequestOpen(false);
    setReqName("");
    setReqUrl("");
    setReqUsername("");
    setReqPassword("");
    setReqReason("");
  }

  return (
    <>
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <div className="-mx-6 mb-6 flex items-start justify-between gap-4 border-b border-line px-6 pb-5 md:-mx-8 md:px-8">
        <div>
          <h3 className="text-lg font-bold text-ink">Payment Gateway Settings</h3>
          <p className="text-sm text-muted">Configure your own payment gateway to receive payments directly.</p>
        </div>
        <button
          type="button"
          data-testid="request-gateway"
          onClick={() => setRequestOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-ink hover:underline"
        >
          <Download size={16} /> Request Payment Gateway
        </button>
      </div>

      <div className="space-y-5">
        <Field
          label="Payment Gateway"
          hint={payWith ? `Your country is ${country}: customers pay with ${payWith}. Need another gateway? Use Request Payment Gateway above.` : `Online payment does not work in ${country} yet. Tell us the company you use with Request Payment Gateway above. Your vouchers can still be sold for cash.`}
        >
          <select
            value={form.gateway}
            onChange={(e) => {
              setForm({ ...form, gateway: e.target.value });
              setFormError("");
            }}
            className={inputClass}
          >
            {gateways.map((g) => (
              <option key={g} value={g}>
                {GATEWAY_LABELS[g] ?? g}
              </option>
            ))}
          </select>
        </Field>

        {form.gateway === "Paystack" ? (
        <div data-testid="paystack-fields" className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
            <span className="font-semibold">Where to find your keys</span>
            <InfoTip label="How to link Paystack">
              1. Sign in at dashboard.paystack.com. 2. Open Settings, then API Keys &amp; Webhooks. 3. Copy the Secret Key and the
              Public Key into the boxes here. Live keys (sk_live_, pk_live_) take real money; test keys (sk_test_, pk_test_) only
              pretend, to try it out. Live keys show only after Paystack has approved your business (Activate account in Paystack).
              4. Copy the Webhook URL below into Paystack&apos;s Live Webhook URL box (and the Test one if you use test keys), then
              press Save changes in Paystack. Paystack&apos;s Callback URL box can stay empty. 5. Press Check keys here, then Save.
            </InfoTip>
            {keyMode(form.paystackSecretKey) && (
              <span
                data-testid="paystack-mode"
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${keyMode(form.paystackSecretKey) === "live" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}
              >
                {keyMode(form.paystackSecretKey) === "live" ? "Live keys · real money" : "Test keys · no real money"}
              </span>
            )}
          </div>
          <Field label="Secret Key" hint="Starts with sk_live_ (real money) or sk_test_ (trying it out). Keep it private: it can take and refund money.">
            <SecretBox
              testId="paystack-secret"
              value={form.paystackSecretKey ?? ""}
              onChange={(v) => {
                setForm({ ...form, paystackSecretKey: v });
                setKeyCheck(null);
              }}
            />
          </Field>
          <Field label="Public Key" hint="Starts with pk_live_ or pk_test_, from the same page. Use the same kind as the Secret Key (both live or both test).">
            <input
              data-testid="paystack-public"
              value={form.paystackPublicKey ?? ""}
              onChange={(e) => setForm({ ...form, paystackPublicKey: e.target.value })}
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="paystack-check"
              onClick={checkKeys}
              disabled={checking || !(form.paystackSecretKey ?? "").trim()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-4 text-sm font-bold text-ink hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checking ? "Checking…" : "Check keys"}
            </button>
            {keyCheck && (
              <p data-testid="paystack-check-result" className={`text-sm font-semibold ${keyCheck.ok && keyCheck.currencyMatches !== false ? "text-emerald-700" : "text-red-600"}`}>
                {!keyCheck.ok
                  ? keyCheck.message
                  : keyCheck.currencyMatches === false
                    ? `The key works, but this Paystack account is in ${keyCheck.currencies.join(", ")} and your business country uses ${keyCheck.businessCurrency}. Use the Paystack account for your country, or change Settings → General → Country & region.`
                    : `Paystack accepted the key (${keyCheck.live ? "live, real money" : "test, no real money"}${keyCheck.currencies.length ? `, ${keyCheck.currencies.join(", ")}` : ""}). Press Save below.`}
              </p>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink-2">Webhook URL (paste it in Paystack)</p>
            <div className="flex items-center gap-2 rounded-xl bg-soft p-2 pl-4">
              <code data-testid="paystack-callback" className="min-w-0 flex-1 break-all font-mono text-sm text-ink">{address}/webhooks/paystack</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${address}/webhooks/paystack`).catch(() => {});
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-faint">
              {payWith ? `Your country is ${country}, so customers pay with ${payWith}.` : `Paystack does not take payments in ${country} yet.`} Change your country in Settings → General (Country &amp; region). Your Paystack account must be in the same country. The money goes to your Paystack account.
            </p>
          </div>
        </div>
        ) : form.gateway === "Hubtel" ? (
        <div data-testid="hubtel-fields" className="space-y-5">
          <Field label="API Key (Basic Auth Username)" hint="Copy the Hubtel API Key exactly as shown. It is used as the Basic Auth username.">
            <SecretBox testId="hubtel-key" value={form.consumerKey} onChange={(v) => setForm({ ...form, consumerKey: v })} />
          </Field>
          <Field label="API Secret (Basic Auth Password)" hint="Copy the Hubtel API Secret exactly as shown. It is used as the Basic Auth password.">
            <SecretBox testId="hubtel-secret" value={form.consumerSecret} onChange={(v) => setForm({ ...form, consumerSecret: v })} />
          </Field>
          <Field
            label="Collection Account Number"
            hint="Enter the Collection Account Number used as merchantAccountNumber in Online Checkout and in the status-check URL. It must belong to the same Hubtel business as the API credentials."
          >
            <input
              data-testid="hubtel-account"
              value={form.collectionAccountNumber ?? ""}
              onChange={(e) => setForm({ ...form, collectionAccountNumber: e.target.value })}
              className={inputClass}
            />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink-2">Your Callback URL (Webhook)</p>
            <div className="flex items-center gap-2 rounded-xl bg-soft p-2 pl-4">
              <code data-testid="hubtel-callback" className="min-w-0 flex-1 break-all font-mono text-sm text-ink">
                {address}/webhooks/hubtel
              </code>
              <button
                type="button"
                data-testid="hubtel-copy"
                onClick={() => {
                  navigator.clipboard?.writeText(`${address}/webhooks/hubtel`).catch(() => {});
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-faint">
              Set automatically per transaction. Hubtel Online Checkout sends customers to pay.hubtel.com for OTP/payment, then posts the final status here.
            </p>
          </div>
          <HubtelGuide callbackUrl={`${address}/webhooks/hubtel`} returnUrl={`${address}/payments/hubtel/return`} />
        </div>
        ) : (
          <>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setForm({ ...form, sandboxMode: !form.sandboxMode })}
            aria-pressed={form.sandboxMode}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              form.sandboxMode ? "bg-emerald-500" : "bg-line"
            }`}
          >
            <span
              className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                form.sandboxMode ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
          <div>
            <p className="text-sm font-semibold text-ink-2">Sandbox Mode</p>
            <p className="text-xs text-faint">For testing only. On the live site, Sandbox turns online payments off, so test payments can never issue real vouchers.</p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Consumer Key" hint={`Your ${form.gateway} Consumer Key (get from ${form.gateway} dashboard).`}>
            <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
              <input
                type={showKey ? "text" : "password"}
                value={form.consumerKey}
                onChange={(e) => setForm({ ...form, consumerKey: e.target.value })}
                className="h-11 w-full px-3 text-sm outline-none"
              />
              <button type="button" onClick={() => setShowKey((c) => !c)} className="flex items-center px-3 text-faint">
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </Field>

          <Field label="Consumer Secret" hint={`Your ${form.gateway} Consumer Secret.`}>
            <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
              <input
                type={showSecret ? "text" : "password"}
                value={form.consumerSecret}
                onChange={(e) => setForm({ ...form, consumerSecret: e.target.value })}
                className="h-11 w-full px-3 text-sm outline-none"
              />
              <button type="button" onClick={() => setShowSecret((c) => !c)} className="flex items-center px-3 text-faint">
                {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </Field>
        </div>

        <Field label="IPN ID" hint="Auto-generated when you save with valid credentials. You can also enter one manually.">
          <input
            value={form.ipnId}
            onChange={(e) => setForm({ ...form, ipnId: e.target.value })}
            className={inputClass}
          />
        </Field>

        <div className="rounded-xl border border-line-soft bg-surface p-4">
          <p className="mb-1 text-sm font-bold text-ink">Callback URL</p>
          <code className="block overflow-x-auto whitespace-nowrap rounded-lg bg-surface px-3 py-2 text-xs text-ink-2">
            {address}/api/hotspot/payment-callback
          </code>
          <p className="mt-2 text-xs text-amber-700">
            ⚠ {form.gateway} charges may apply per transaction. Customers may be redirected to a payment page.
          </p>
        </div>

          </>
        )}

        {formError && (
          <p data-testid="payment-form-error" className="rounded-lg bg-tint px-3 py-2 text-xs font-semibold text-ink">
            {formError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={save}
            className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            Save Payment Settings
          </button>
        </div>
      </div>

      {requestOpen && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
          <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setRequestOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">Request Payment Gateway</h3>
              <button type="button" onClick={() => setRequestOpen(false)} className="rounded-lg p-1.5 text-muted hover:bg-surface">
                <X size={18} />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted">
              Use this form to request a payment gateway to be added. We will contact you once we have added it.
            </p>
            <div className="space-y-4">
              <Field label="Payment Gateway Name" required>
                <input
                  value={reqName}
                  onChange={(e) => setReqName(e.target.value)}
                  placeholder="Name of the payment gateway you want to be added"
                  className={inputClass}
                />
              </Field>
              <Field label="Gateway Login URL">
                <input
                  value={reqUrl}
                  onChange={(e) => setReqUrl(e.target.value)}
                  placeholder="Link to the dashboard/portal where we can sign in and test the gateway"
                  className={inputClass}
                />
              </Field>
              <Field label="Test Username / Email">
                <input
                  value={reqUsername}
                  onChange={(e) => setReqUsername(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Test Password / Token">
                <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
                  <input
                    type={showReqPassword ? "text" : "password"}
                    value={reqPassword}
                    onChange={(e) => setReqPassword(e.target.value)}
                    className="h-11 w-full px-3 text-sm outline-none"
                  />
                  <button type="button" onClick={() => setShowReqPassword((c) => !c)} className="flex items-center px-3 text-faint">
                    {showReqPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>
              <Field label="Reason">
                <textarea
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Why do you need this payment gateway?"
                  rows={3}
                  className={textareaClass}
                />
              </Field>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={submitRequest}
                  disabled={!reqName.trim()}
                  className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Submit Request
                </button>
                <button
                  type="button"
                  onClick={() => setRequestOpen(false)}
                  className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </article>
      <PaymentAccountsCard />
      <AgentPayoutsCard />
      <ServerConnectionPanel />
    </>
  );
}
