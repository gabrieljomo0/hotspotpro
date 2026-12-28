"use client";

// After an order is placed or paid: the buyer's WhatsApp opens with the invoice written to the shop. On a phone by
// itself, once; the button is there for a computer, or when it did not open.

import { useEffect } from "react";
import { MessageCircle } from "lucide-react";

export function SendInvoice({ link, number }: { link: string; number: string }) {
  useEffect(() => {
    const key = `hotspotpro:invoice-sent:${number}`;
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    try { if (sessionStorage.getItem(key)) return; } catch { return; }
    const t = window.setTimeout(() => {
      try { sessionStorage.setItem(key, "1"); } catch { /* opened once all the same */ }
      window.location.href = link;
    }, 1500);
    return () => window.clearTimeout(t);
  }, [link, number]);
  return (
    <div className="mt-5 rounded-xl border border-line p-4" data-testid="send-invoice">
      <p className="text-sm font-semibold">Last step: send us your invoice on WhatsApp</p>
      <p className="mt-1 text-sm text-muted">It is already written. Just press send in WhatsApp.</p>
      <a href={link} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="send-invoice-link"><MessageCircle size={17} /> Send on WhatsApp</a>
    </div>
  );
}
