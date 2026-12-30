"use client";

// The three dots at the end of a row in super admin.

import { useState, type ReactNode } from "react";
import { Mail, MessageCircle, MoreVertical, Phone } from "lucide-react";

import { MenuIcon, menuItemClass } from "@/components/dashboard/shared/ActionMenu";
import { DropdownMenuPortal } from "@/components/dashboard/shared/DropdownMenuPortal";
import { intlDigits } from "./ui";

/** Call, WhatsApp and Email entries for somebody. */
export function ContactItems({ phone, whatsapp, email }: { phone: string; whatsapp?: string; email: string }) {
  const call = intlDigits(phone || whatsapp || ""), wa = intlDigits(whatsapp || phone);
  return (
    <>
      {call && <a href={`tel:${call.startsWith("0") ? "" : "+"}${call}`} className={menuItemClass()}><MenuIcon icon={Phone} />Call</a>}
      {wa && !wa.startsWith("0") && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={menuItemClass()}><MenuIcon icon={MessageCircle} />WhatsApp</a>}
      {email.includes("@") && <a href={`mailto:${email}`} className={menuItemClass()}><MenuIcon icon={Mail} />Email</a>}
    </>
  );
}

export function RowMenu({ label, disabled, testId = "row-menu", children }: { label: string; disabled?: boolean; testId?: string; children: ReactNode }) {
  const [at, setAt] = useState<DOMRect | null>(null);
  return (
    <>
      <button type="button" data-testid={testId} aria-label={label} title="Actions" aria-haspopup="menu" aria-expanded={!!at} disabled={disabled} onClick={(e) => setAt(e.currentTarget.getBoundingClientRect())} className="inline-flex rounded-lg border border-line-strong bg-surface p-1.5 text-ink-2 hover:bg-soft disabled:opacity-50">
        <MoreVertical size={16} />
      </button>
      {/* Any choice closes it. Clicks in it, or beside it to close it, never reach the row it belongs to. */}
      {at && (
        <span onClick={(e) => e.stopPropagation()}>
          <DropdownMenuPortal anchorRect={at} onClose={() => setAt(null)} width={240} minSpace={360}><div onClick={() => setAt(null)}>{children}</div></DropdownMenuPortal>
        </span>
      )}
    </>
  );
}
