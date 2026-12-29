"use client";

// The "Design" sub-tab: everything about how this site's customer login page looks and what it
// says — colours, corners, font, logo, background, every heading and button text, contact details
// and social links. Each field left empty uses the chosen template's own look or the built-in text.

import type { ChangeEvent, ReactNode } from "react";
import { X, Upload } from "lucide-react";

import type { CaptivePortalConfig } from "@/components/dashboard/shared/types";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { Field, inputClass } from "@/components/dashboard/settings/SettingsFormControls";
import { DEFAULT_LOGIN_BUTTON, DEFAULT_TAGLINE, DEFAULT_WELCOME_MESSAGE, DEFAULT_WELCOME_TITLE } from "@/lib/portalBranding";
import { portalTheme } from "@/lib/portalThemes";
import { useAccess } from "@/components/dashboard/shared/useAccess";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { FONTS, LANGUAGES } from "./constants";
import { usePortalNames } from "./portalNames";

type SetFn = <K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) => void;

const HEX = /^#[0-9a-fA-F]{6}$/;

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="border-t border-line-soft pt-6 first:border-t-0 first:pt-0">
      <h4 className="text-sm font-bold text-ink">{title}</h4>
      <p className="mb-4 text-xs text-muted">{hint}</p>
      {children}
    </section>
  );
}

function ColorField({
  label,
  value,
  fallback,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
  testId: string;
}) {
  const swatch = HEX.test(value) ? value : HEX.test(fallback) ? fallback : "#2563eb";
  return (
    <Field label={label} hint={value ? undefined : "Template colour"}>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3">
        <input
          type="color"
          value={swatch}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent"
          aria-label={`${label} picker`}
        />
        <input
          data-testid={testId}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder={swatch}
          className="h-11 w-full text-sm outline-none"
        />
        {value && (
          <button type="button" onClick={() => onChange("")} className="text-faint hover:text-red-500" aria-label={`Reset ${label}`}>
            <X size={14} />
          </button>
        )}
      </div>
    </Field>
  );
}

function ImageField({
  label,
  value,
  round,
  hint,
  onClear,
  onUpload,
}: {
  label: string;
  value: string;
  round: boolean;
  hint: string;
  onClear: () => void;
  onUpload: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div>
      <span className="mb-2 block text-sm font-semibold text-ink-2">{label}</span>
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
          <img src={value} alt={`${label} preview`} className={`h-12 w-12 object-cover ${round ? "rounded-full" : "rounded-lg"}`} />
          <div className="flex-1 text-xs text-muted">In use</div>
          <button type="button" onClick={onClear} className="rounded-lg p-1.5 text-red-500 hover:bg-red-50" aria-label={`Remove ${label}`}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-surface p-6 text-center text-sm text-faint hover:border-focus hover:bg-soft/40">
          <Upload size={15} />
          <span>
            Upload or <span className="font-bold text-link">Browse</span>
          </span>
          <input type="file" accept="image/*" className="hidden" onChange={onUpload} />
        </label>
      )}
      <span className="mt-1 block text-xs text-faint">{hint}</span>
    </div>
  );
}

function Toggle({ title, hint, checked, onChange, testId, locked, badge }: { title: string; hint: string; checked: boolean; onChange: () => void; testId: string; locked?: boolean; badge?: string }) {
  return (
    <label className={`flex items-start justify-between gap-4 rounded-xl border border-line p-3 ${locked ? "cursor-not-allowed opacity-80" : "cursor-pointer"}`}>
      <span>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          {title}
          {badge && <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase text-on-primary">{badge}</span>}
        </span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <input type="checkbox" data-testid={testId} checked={checked} disabled={locked} onChange={onChange} className="mt-1 h-4 w-4 accent-focus" />
    </label>
  );
}

export function DesignTab({
  router,
  form,
  set,
  onImageUpload,
}: {
  router: RouterInfo;
  form: CaptivePortalConfig;
  set: SetFn;
  onImageUpload: (event: ChangeEvent<HTMLInputElement>, field: "logoImageDataUrl" | "backgroundImageDataUrl") => void;
}) {
  const { branding } = useDashboard();
  const theme = portalTheme(form.template);
  // Hiding "Powered by Great PJ Enterprise" is a Pro plan option (the server enforces it on the live portal too).
  const access = useAccess();
  const isPro = !!access?.ownBrand;
  const sold = access?.extras?.brand === "buy";
  const site = router.name.split(" (")[0];
  const names = usePortalNames(router, form);
  const text = (key: keyof CaptivePortalConfig, placeholder: string, max = 80, testId?: string) => (
    <input
      data-testid={testId ?? `design-${String(key)}`}
      value={String(form[key] ?? "")}
      onChange={(e) => set(key, e.target.value as never)}
      placeholder={placeholder}
      maxLength={max}
      className={inputClass}
    />
  );

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <h3 className="text-lg font-bold text-link">Portal Design</h3>
      <p className="mb-6 text-sm text-muted">
        Make {site}&apos;s login page your own. Anything left empty uses the {form.template} template or the built-in text.
        Press Save, and customers see it the next time the page opens.
      </p>

      <div className="space-y-6">
        <Section title="Colours, shape and font" hint="The template sets these; pick your own to match your brand.">
          <div className="grid gap-5 2xl:grid-cols-2">
            <ColorField label="Buttons and highlights" testId="design-accent" value={form.primaryColorOverride.toLowerCase() === "#2563eb" ? "" : form.primaryColorOverride} fallback={theme.accent} onChange={(v) => set("primaryColorOverride", v)} />
            <ColorField label="Page background" testId="design-page" value={form.secondaryColorOverride.toLowerCase() === "#eff6ff" ? "" : form.secondaryColorOverride} fallback={HEX.test(theme.pageBg) ? theme.pageBg : theme.soft} onChange={(v) => set("secondaryColorOverride", v)} />
            <ColorField label="Header bar" testId="design-header" value={form.headerColorOverride} fallback={HEX.test(theme.headerBg) ? theme.headerBg : theme.accent} onChange={(v) => set("headerColorOverride", v)} />
            <ColorField label="Text" testId="design-ink" value={form.textColorOverride} fallback={theme.ink} onChange={(v) => set("textColorOverride", v)} />
            <Field label="Corners">
              <select data-testid="design-corners" value={form.cornerStyle} onChange={(e) => set("cornerStyle", e.target.value as CaptivePortalConfig["cornerStyle"])} className={inputClass}>
                <option value="">Template default</option>
                <option value="square">Square</option>
                <option value="rounded">Rounded</option>
                <option value="round">Extra round (pill buttons)</option>
              </select>
            </Field>
            <Field label="Font">
              <select value={form.portalFont} onChange={(e) => set("portalFont", e.target.value)} className={inputClass}>
                {FONTS.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Name, logo and background" hint="Who customers see they are connecting to.">
          <div className="grid gap-5 2xl:grid-cols-2">
            <Field label="Name customers see" hint={names.from === "dns" ? "Change it under Settings on this router (DNS name)." : "At the top of the login page."}>
              <div className="grid gap-2">
                <select data-testid="design-name-from" value={names.from} onChange={(e) => {
                  set("portalNameFrom", e.target.value as CaptivePortalConfig["portalNameFrom"]);
                  // The custom name already in Settings is a good start.
                  if (e.target.value === "own" && !form.businessNameOverride.trim() && branding.voucherOwnName) set("businessNameOverride", branding.voucherOwnName);
                }} className={inputClass}>
                  {names.choices.map((c) => <option key={c.id} value={c.id}>{c.label}{c.name ? `: ${c.name}` : ""}</option>)}
                </select>
                {names.from === "own" && text("businessNameOverride", "e.g., Kasoa Branch WiFi", 48)}
              </div>
            </Field>
            <Field label="Tagline" hint="The line under your name.">
              {text("portalTagline", DEFAULT_TAGLINE, 80)}
            </Field>
            <Field label="Logo text" hint="Up to 4 letters in the logo circle when no logo image is uploaded.">
              {text("logoText", "e.g., KB", 4)}
            </Field>
            <Field label="Logo size" hint="40–120 px. Empty = 64 px.">
              <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
                <input
                  type="number"
                  min={40}
                  max={120}
                  value={form.logoSizePx ?? ""}
                  onChange={(e) => set("logoSizePx", e.target.value ? Math.min(120, Math.max(40, Number(e.target.value))) : null)}
                  className="h-11 w-full px-3 text-sm outline-none"
                />
                <span className="flex items-center bg-surface px-3 text-xs font-semibold text-muted">px</span>
              </div>
            </Field>
            <ImageField
              label="Logo image"
              value={form.logoImageDataUrl}
              round
              hint="Shown instead of the logo text. PNG or JPG, keep it small."
              onClear={() => set("logoImageDataUrl", "")}
              onUpload={(e) => onImageUpload(e, "logoImageDataUrl")}
            />
            <ImageField
              label="Background image"
              value={form.backgroundImageDataUrl}
              round={false}
              hint="Fills the page behind the login card. Large pictures are made smaller for you."
              onClear={() => set("backgroundImageDataUrl", "")}
              onUpload={(e) => onImageUpload(e, "backgroundImageDataUrl")}
            />
          </div>
        </Section>

        <Section title="Words on the page" hint="Write them in your own words or language.">
          <div className="grid gap-5 2xl:grid-cols-2">
            <Field label="Welcome heading">{text("welcomeTitle", DEFAULT_WELCOME_TITLE, 60)}</Field>
            <Field label="Login button" hint="Any words, e.g. Log In, Connect or Get online.">{text("loginButtonText", DEFAULT_LOGIN_BUTTON, 24)}</Field>
            <div className="2xl:col-span-2">
              <Field label="Welcome message">{text("welcomeMessage", DEFAULT_WELCOME_MESSAGE, 200)}</Field>
            </div>
            <div className="2xl:col-span-2">
              <Field label="Announcement banner" hint="A strip at the top of the page, e.g. a promo or opening hours. Empty = no banner.">
                {text("announcementText", "e.g., Weekend offer: 2 GB for GHS 5!", 160)}
              </Field>
            </div>
            <div className="2xl:col-span-2">
              <Field label="Footer note" hint="Small text at the bottom, e.g. terms of use.">
                {text("footerText", "e.g., By connecting you agree to fair use of this network.", 200)}
              </Field>
            </div>
            <Field label="Page language" hint="The portal's built-in words (labels, buttons, the connected page) follow this language. Your own texts above are shown as you typed them.">
              <select value={form.portalLanguage} onChange={(e) => set("portalLanguage", e.target.value)} className={inputClass}>
                {LANGUAGES.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Contact and social" hint="Shown at the bottom of the page so customers can reach you. Leave empty to hide.">
          <div className="grid gap-5 2xl:grid-cols-2">
            <Field label="Support phone" hint={branding.supportNumber.trim() ? `Empty: ${branding.supportNumber.trim()} from Settings is used.` : "Customers can call this number. Empty: the one under Settings is used."}>{text("supportPhone", "e.g., 024 123 4567", 20)}</Field>
            <Field label="WhatsApp number">{text("whatsappNumber", "e.g., 024 123 4567", 20)}</Field>
            <Field label="Email">{text("supportEmail", "e.g., help@mywifi.com", 80)}</Field>
            <Field label="Website">{text("websiteUrl", "e.g., mywifi.com", 120)}</Field>
            <div className="2xl:col-span-2">
              <Field label="Address / location">{text("businessAddress", "e.g., Opposite Kasoa Market, Central Region", 120)}</Field>
            </div>
            <Field label="Facebook" hint="Page link or name.">{text("facebookUrl", "e.g., mywifi", 120)}</Field>
            <Field label="Instagram" hint="Link or @handle.">{text("instagramUrl", "e.g., @mywifi", 120)}</Field>
            <Field label="TikTok" hint="Link or @handle.">{text("tiktokUrl", "e.g., @mywifi", 120)}</Field>
          </div>
          <div className="mt-5 grid gap-3 2xl:grid-cols-2">
            <Toggle
              testId="design-show-support"
              title="Show your contacts"
              hint="The Support button, phone, WhatsApp and email. Off: customers do not see them. If your subscription runs out they are always shown, so customers can reach you."
              checked={form.showSupportButton}
              onChange={() => set("showSupportButton", !form.showSupportButton)}
            />
            <Toggle
              testId="design-show-powered"
              title="“Powered by Great PJ Enterprise”"
              badge={sold ? "Extra" : "Pro"}
              locked={!isPro}
              hint={
                !isPro
                  ? sold ? "Shown on every portal. To use your own name or hide it, buy “Your own Powered by” under Payment, Plans: you pay once." : "Shown on every portal. Hiding it needs the Pro plan: contact HotspotPro to upgrade."
                  : form.showPoweredBy
                    ? "The small line under the footer."
                    : "Hidden: customers see a small “Powered by Great PJ Enterprise” pop-up while they type their voucher."
              }
              checked={form.showPoweredBy || !isPro}
              onChange={() => {
                if (isPro) set("showPoweredBy", !form.showPoweredBy);
              }}
            />
            {isPro && !form.showPoweredBy && (
              <div className="rounded-xl border border-line p-3 2xl:col-span-2" data-testid="design-powered-own">
                <Field label="Your own brand instead" hint="Shown at the bottom as “Powered by …”. Empty = no line at all (customers then see the small Great PJ Enterprise pop-up while they type).">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 text-sm text-muted">Powered by</span>
                    <input
                      data-testid="design-powered-name"
                      value={form.poweredByName ?? ""}
                      maxLength={60}
                      onChange={(e) => set("poweredByName", e.target.value)}
                      placeholder="e.g., Newtech Network"
                      className={inputClass}
                    />
                  </div>
                </Field>
              </div>
            )}
          </div>
        </Section>
      </div>
    </article>
  );
}
