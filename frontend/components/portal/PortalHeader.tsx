"use client";

import { createContext, useContext, useState } from "react";
import { Wifi, Headphones, MapPin, Mail, Globe, MessageCircle, Phone, Megaphone, X } from "lucide-react";

import {
  socialHref,
  telHref,
  webHref,
  whatsappHref,
  type PortalBranding,
} from "@/lib/portalBranding";
import { ENGLISH_DEFAULTS, portalText } from "@/lib/portalText";

/** The branding chosen for this portal (Captive Portal → Design). Empty until the config loads. */
export const PortalBrandingContext = createContext<Partial<PortalBranding>>({});

/** Kept for older callers: the business name only. */
export const PortalBrandName = createContext<string | undefined>(undefined);

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
}

export function PortalHeader({ businessName }: { businessName?: string }) {
  const brand = useContext(PortalBrandingContext);
  const name = brand.businessName || businessName;
  const support = brand.showSupport !== false ? telHref(brand.supportPhone ?? "") : "";
  return (
    <header className="pt-header border-b border-line-strong bg-soft">
      <div className="flex h-16 items-center justify-between px-5">
        <div className="pt-brand flex min-w-0 items-center gap-3">
          {brand.logoImage ? (
            <img src={brand.logoImage} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
          ) : (
            <Wifi size={28} strokeWidth={3} className="shrink-0 text-link" />
          )}

          <div className="min-w-0">
            {name ? (
              <p className="truncate text-base font-black text-link">{name}</p>
            ) : (
              <p className="text-base font-black text-link">
                Hotspot<span className="text-link">Pro</span>
              </p>
            )}
            <p className="text-[10px] text-muted">{portalText(brand.language, "wifiPortal")}</p>
          </div>
        </div>

        {support && (
          <a
            href={support}
            data-testid="portal-support"
            className="flex shrink-0 items-center gap-2 rounded-lg border border-line-strong px-3 py-2 text-xs font-semibold text-link transition hover:border-focus hover:text-link"
          >
            <Headphones size={15} />
            {portalText(brand.language, "support")}
          </a>
        )}
      </div>
    </header>
  );
}

/** A strip above the card with the owner's announcement (promo, opening hours…). */
export function PortalAnnouncement() {
  const brand = useContext(PortalBrandingContext);
  if (!brand.announcement) return null;
  return (
    <div
      data-testid="portal-announcement"
      className="mx-auto mb-3 flex w-full max-w-md items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow"
      style={{ background: "var(--pt-accent)", color: "var(--pt-on-accent)" }}
    >
      <Megaphone size={16} className="shrink-0" />
      <span>{brand.announcement}</span>
    </div>
  );
}

export function BrandHeader() {
  const brand = useContext(PortalBrandingContext);
  const legacyName = useContext(PortalBrandName);
  const name = brand.businessName || legacyName;
  const size = brand.logoSize ?? 64;
  return (
    <div className="text-center">
      {brand.logoImage ? (
        <img
          src={brand.logoImage}
          alt=""
          data-testid="portal-logo"
          className="mx-auto rounded-full object-cover"
          style={{ width: size, height: size }}
        />
      ) : brand.logoText || brand.logoSize ? (
        <div
          className="mx-auto flex items-center justify-center rounded-full font-black"
          style={{ width: size, height: size, fontSize: size / 2.6, background: "var(--pt-accent)", color: "var(--pt-on-accent)" }}
        >
          {(brand.logoText || initials(name || "WiFi")).slice(0, 4)}
        </div>
      ) : (
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-soft">
          <Wifi size={35} strokeWidth={3} className="text-link" />
        </div>
      )}

      <h1 data-testid="portal-name" className="mt-3 text-3xl font-black tracking-tight text-link">
        {name ? name : (<>Hotspot<span className="text-link">Pro</span></>)}
      </h1>

      <p className="mt-1 text-sm text-muted">{brand.tagline && brand.tagline !== ENGLISH_DEFAULTS.tagline ? brand.tagline : portalText(brand.language, "tagline")}</p>
    </div>
  );
}

function Social({ label, href }: { label: string; href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line-strong px-3 py-1 text-xs font-semibold text-link">
      {label}
    </a>
  );
}

/** Contact details, social links and the owner's footer note, under the card. */
export function PortalFooter() {
  const brand = useContext(PortalBrandingContext);
  // Switched off by the owner: no number, WhatsApp or email.
  const shown = brand.showSupport !== false;
  const phone = shown ? telHref(brand.supportPhone ?? "") : "";
  const whatsapp = shown ? whatsappHref(brand.whatsapp ?? "", brand.whatsappIntl) : "";
  const email = shown ? brand.email : "";
  const website = webHref(brand.website ?? "");
  const socials = (
    [
      ["Facebook", socialHref("facebook", brand.facebook ?? "")],
      ["Instagram", socialHref("instagram", brand.instagram ?? "")],
      ["TikTok", socialHref("tiktok", brand.tiktok ?? "")],
    ] as const
  ).filter(([, href]) => href);
  const hasContact = phone || whatsapp || email || website || brand.address;

  return (
    <footer
      data-testid="portal-footer"
      className={`mx-auto mt-5 max-w-md space-y-3 text-center text-xs text-muted ${brand.backgroundImage ? "pt-card rounded-2xl bg-white/90 p-3" : ""}`}
    >
      {hasContact && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {phone && (
            <a href={phone} className="inline-flex items-center gap-1 font-semibold text-link">
              <Phone size={13} /> {brand.supportPhone}
            </a>
          )}
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-link">
              <MessageCircle size={13} /> WhatsApp
            </a>
          )}
          {email && (
            <a href={`mailto:${email}`} className="inline-flex items-center gap-1 font-semibold text-link">
              <Mail size={13} /> {email}
            </a>
          )}
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-link">
              <Globe size={13} /> {brand.website?.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
            </a>
          )}
          {brand.address && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={13} /> {brand.address}
            </span>
          )}
        </div>
      )}
      {socials.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {socials.map(([label, href]) => (
            <Social key={label} label={label} href={href} />
          ))}
        </div>
      )}
      {brand.footerText && <p data-testid="portal-footer-text">{brand.footerText}</p>}
      {brand.showPoweredBy !== false ? (
        <p data-testid="portal-powered-by">{portalText(brand.language, "poweredBy")}</p>
      ) : (
        brand.poweredByName && <p data-testid="portal-powered-own">{portalText(brand.language, "poweredByOwn")} {brand.poweredByName}</p>
      )}
    </footer>
  );
}

/**
 * When the owner hides the "Powered by Great PJ Enterprise" line, the customer still sees where the portal
 * comes from: a small pop-up while they type their voucher. It does not cover the form and can be
 * closed; it does not come back on this page once closed.
 */
export function PoweredByPopup({ typing }: { typing: boolean }) {
  const brand = useContext(PortalBrandingContext);
  const [closed, setClosed] = useState(false);
  // A Pro business that put its own "Powered by" name shows that instead, with no Great PJ Enterprise pop-up.
  if (brand.showPoweredBy !== false || brand.poweredByName || !typing || closed) return null;
  return (
    <div
      role="status"
      data-testid="portal-powered-popup"
      className="fixed inset-x-3 top-3 z-[80] mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.25)]"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
        <Wifi size={18} strokeWidth={3} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-black text-ink">{portalText(brand.language, "poweredBy")}</p>
        <p className="text-xs text-muted">{portalText(brand.language, "poweredByNote")}</p>
      </div>
      <button type="button" onClick={() => setClosed(true)} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
        <X size={16} />
      </button>
    </div>
  );
}
