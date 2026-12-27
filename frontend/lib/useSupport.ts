"use client";

// The support contacts on the public pages: what the super admin typed under Support team, else the ones
// set for the whole site (lib/siteContact.ts). Empty when there are none.

import { useEffect, useState } from "react";

import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/siteContact";

export type SupportContacts = { whatsapp?: string; phone?: string; email?: string };

/** A Ghana number written 024… becomes 23324… for WhatsApp links. */
export const waNumber = (n: string) => {
  const d = n.replace(/[^0-9]/g, "");
  return d.startsWith("0") ? `233${d.slice(1)}` : d;
};
const telHref = (n: string) => `tel:${n.replace(/[^0-9+]/g, "")}`;

export const withSiteContacts = (s?: SupportContacts) => ({ whatsapp: s?.whatsapp ?? "", phone: s?.phone || SUPPORT_PHONE, email: s?.email || SUPPORT_EMAIL });

/** Best way to reach support: WhatsApp, then email, then a phone call. "" when there is no contact. */
export function bestContact(s: SupportContacts) {
  if (s.whatsapp) return `https://wa.me/${waNumber(s.whatsapp)}`;
  if (s.email) return `mailto:${s.email}`;
  return s.phone ? telHref(s.phone) : "";
}

export function useSupport() {
  const [support, setSupport] = useState<SupportContacts>();
  useEffect(() => {
    let on = true;
    fetch("/api/site")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (on && d?.support) setSupport(d.support); })
      .catch(() => undefined);
    return () => { on = false; };
  }, []);
  return withSiteContacts(support);
}
