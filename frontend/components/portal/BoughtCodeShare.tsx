"use client";

// Under a voucher that was just bought: whether the SMS with the code went out, and a WhatsApp button for it.

import { MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { payCountry } from "./payCountry";

type Sms = "sending" | "sent" | "failed";

/** 0244123456 -> 233244123456, in the country the customer pays in. */
function international(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const dial = (payCountry()?.dialCode ?? "233").replace(/\D/g, "");
  if (phone.trim().startsWith("+") || digits.startsWith(dial)) return digits;
  return dial + digits.replace(/^0+/, "");
}

export function BoughtCodeShare({ reference, phone, code, packageName, onWifi }: { reference: string; phone: string; code: string; packageName: string; /** On the hotspot, where web links do not open before sign-in: the WhatsApp app is opened directly. */ onWifi: boolean }) {
  const [sms, setSms] = useState<Sms>("sending");

  useEffect(() => {
    let tries = 0;
    let timer = 0;
    let gone = false;
    const look = async () => {
      tries += 1;
      const answer = (await fetch(`/api/portal/purchase/${reference}`).then((r) => r.json()).catch(() => null)) as { sms?: Sms } | null;
      if (gone) return;
      if (answer?.sms === "sent" || answer?.sms === "failed") setSms(answer.sms);
      else if (tries < 12) timer = window.setTimeout(() => void look(), 2500);
      else setSms("failed");
    };
    void look();
    return () => { gone = true; window.clearTimeout(timer); };
  }, [reference]);

  const to = international(phone);
  const text = encodeURIComponent(`Your ${packageName} WiFi code: ${code}\nEnter it on the WiFi login page.\nRef ${reference}`);
  return (
    <div className="mt-4" data-testid="bought-share">
      <p className="text-sm leading-6 text-muted" data-testid="bought-sms">
        {sms === "sent" ? `The code was sent by SMS to ${phone}.` : sms === "failed" ? "The SMS could not be sent. Write the code down or send it by WhatsApp." : `Sending the code by SMS to ${phone}…`}
      </p>
      <a
        href={onWifi ? `whatsapp://send?phone=${to}&text=${text}` : `https://wa.me/${to}?text=${text}`}
        target={onWifi ? undefined : "_blank"}
        rel="noopener noreferrer"
        data-testid="bought-whatsapp"
        className="mt-3 inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-bold text-link"
      >
        <MessageCircle size={16} /> Send to WhatsApp
      </a>
    </div>
  );
}
