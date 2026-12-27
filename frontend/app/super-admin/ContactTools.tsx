"use client";

// Copy, save or message the people in a list (Contacts, Businesses): always exactly the ones it is given.

import { useState, type ReactNode } from "react";
import { Check, Copy, Download } from "lucide-react";

import { dayText } from "@/lib/dates";
import { downloadPdf } from "./ui";

export type Person = { name: string; phone: string; email: string; type: string; business: string; joinedAt: string | null };

export const smallButton = "inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-50";
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const unique = (list: string[]) => [...new Set(list.filter(Boolean))];
const oneLine = (v: string) => v.replace(/\s+/g, " ").trim();

function save(text: string, type: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const table = (people: Person[]) => [
  ["Name", "Phone", "Email", "Type", "Business", "Joined"],
  ...people.map((c) => [c.name, c.phone, c.email, c.type, c.business, c.joinedAt ? dayText(c.joinedAt) : ""]),
];

/** A contacts file phones can open: every person is saved into the phone book in one go. */
function phoneBook(people: Person[]) {
  const esc = (v: string) => oneLine(v).replace(/([\\,;])/g, "\\$1");
  const seen = new Set<string>();
  return people
    .filter((c) => c.phone && !seen.has(c.phone) && seen.add(c.phone))
    .map((c) => {
      const name = esc(c.name || c.business || c.phone);
      return ["BEGIN:VCARD", "VERSION:3.0", `N:;${name};;;`, `FN:${name}`, `ORG:${esc(c.business)}`, `TEL;TYPE=CELL:${c.phone}`, ...(c.email ? [`EMAIL:${esc(c.email)}`] : []), `NOTE:HotspotPro ${c.type.toLowerCase()}`, "END:VCARD"].join("\r\n");
    })
    .join("\r\n");
}

/** title: the heading inside the PDF. children: more buttons for the same people. */
export function ContactTools({ people, title, children }: { people: Person[]; title: string; children?: ReactNode }) {
  const [copied, setCopied] = useState("");
  const [note, setNote] = useState("");
  const phones = unique(people.map((c) => c.phone));
  const emails = unique(people.map((c) => c.email));
  const file = `hotspotpro-${title.toLowerCase().replace(/ /g, "-")}`;

  async function copy(what: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setNote("");
      setTimeout(() => setCopied((c) => (c === what ? "" : c)), 2000);
    } catch {
      setNote("Your browser did not allow copying. Use Download instead.");
    }
  }
  const copyButton = (what: string, label: string, count: number, text: () => string) => (
    <button type="button" data-testid={`copy-${what}`} disabled={!count} onClick={() => void copy(what, text())} className={smallButton}>
      {copied === what ? <Check size={14} /> : <Copy size={14} />} {copied === what ? "Copied" : label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-testid="contact-actions">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-muted">Copy</span>
        {copyButton("phones", plural(phones.length, "number"), phones.length, () => phones.join("\n"))}
        {copyButton("emails", plural(emails.length, "email"), emails.length, () => emails.join(", "))}
        {copyButton("all", "Everything", people.length, () => people.map((c) => [c.name, c.phone, c.email].map(oneLine).join("\t")).join("\n"))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-muted">Download</span>
        <button type="button" data-testid="download-pdf" disabled={!people.length} onClick={() => downloadPdf(title, table(people), file)} className={smallButton}>
          <Download size={14} /> PDF
        </button>
        <button type="button" data-testid="download-vcf" disabled={!phones.length} onClick={() => save(phoneBook(people), "text/vcard", `${file}.vcf`)} className={smallButton}>
          <Download size={14} /> Phone contacts
        </button>
      </div>
      {children}
      {note && <span role="status" className="text-sm font-semibold text-ink">{note}</span>}
    </div>
  );
}
