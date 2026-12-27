"use client";

// The contact lines at the end of the Privacy Policy and the Terms.

import { bestContact, useSupport } from "@/lib/useSupport";

export function ContactLines() {
  const { whatsapp, phone, email } = useSupport();
  return (
    <>
      {email && <li>Email: <a className="underline" href={`mailto:${email}`}>{email}</a></li>}
      {whatsapp && <li>WhatsApp: <a className="underline" href={bestContact({ whatsapp })} target="_blank" rel="noreferrer">{whatsapp}</a></li>}
      {phone && <li>Phone: <a className="underline" href={bestContact({ phone })}>{phone}</a></li>}
    </>
  );
}
