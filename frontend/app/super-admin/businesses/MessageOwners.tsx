"use client";

// Text or email the owners chosen on the Businesses page, with a link if there is one to share.

import Link from "next/link";
import { useState } from "react";
import { Send } from "lucide-react";

import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";
import { plural, unique, type Person } from "../ContactTools";
import { api, inputClass, primaryButton, quietButton } from "../ui";

export type Reach = { smsReady: boolean; emailReady: boolean; ownerLink: string };
const SMS_MAX = 430; // what the server lets through, link included

/** The typed link as a full web address; null when it is not one. */
function webLink(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !/\s/.test(v) ? u.toString() : null;
  } catch {
    return null;
  }
}
/** Networks count longer texts in parts; letters outside the basic set (like emoji) make the parts shorter. */
function smsParts(text: string) {
  const plain = /^[\x20-\x7e£¥èéùìòÇØøÅåÆæßÉÄÖÑÜ§¿¡äöñüà€\n]*$/.test(text);
  return text.length <= (plain ? 160 : 70) ? 1 : Math.ceil(text.length / (plain ? 153 : 67));
}

export function MessageOwners({ people, reach, onClose }: { people: Person[]; reach: Reach; onClose: () => void }) {
  const [by, setBy] = useState<"sms" | "email">("sms");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");

  const email = by === "email";
  const to = unique(people.map((p) => (email ? p.email.trim().toLowerCase() : p.phone)));
  const url = webLink(link);
  const text = [message.trim(), url].filter(Boolean).join(email ? "\n\n" : " ");
  const ready = email ? reach.emailReady : reach.smsReady;

  async function send() {
    setProblem("");
    if (email && subject.trim().length < 3) return setProblem("Write the subject first.");
    if (message.trim().length < 5) return setProblem("Write the message first.");
    if (url === null) return setProblem("That link does not look right. Paste the whole address, like https://…");
    if (!email && text.length > SMS_MAX) return setProblem(`Too long for a text: make it ${text.length - SMS_MAX} letters shorter.`);
    setBusy(true);
    try {
      const r = await api<{ sent: number; failed: number; detail?: string }>("/api/super/contacts", {
        method: "POST",
        body: JSON.stringify(email ? { audience: "holders", channel: "email", subject, message: text, emails: to } : { audience: "holders", message: text, phones: to }),
      });
      const failed = r.failed ? `${r.failed} failed: ${r.detail || "check your SMS account and its balance"}.` : "";
      if (r.sent) setDone(`Sent to ${plural(r.sent, "owner")}. ${failed}`.trim());
      else setProblem(failed || "Nobody was sent this message.");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not send.");
    }
    setBusy(false);
  }

  const close = () => { if (!busy) onClose(); };
  const share = (label: string, address: string) => (
    <button type="button" onClick={() => setLink(address)} className="font-semibold text-ink underline">{label}</button>
  );
  return (
    <ModalFrame title="Send a message" subtitle={`To ${plural(people.length, "owner")}`} onClose={close} testId="message-owners">
      {done ? (
        <>
          <p role="status" className="text-sm font-semibold text-ink">{done}</p>
          <div className="mt-5 flex justify-end"><button type="button" onClick={onClose} className={primaryButton}>Close</button></div>
        </>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
          <div className="inline-flex overflow-hidden rounded-lg border border-line-strong text-sm font-semibold">
            {(["sms", "email"] as const).map((x) => (
              <button key={x} type="button" aria-pressed={by === x} data-testid={`owners-by-${x}`} onClick={() => { setBy(x); setProblem(""); }} className={`px-4 py-2 ${by === x ? "bg-primary text-on-primary" : "bg-surface text-ink-2 hover:bg-soft"}`}>
                {x === "sms" ? "SMS" : "Email"}
              </button>
            ))}
          </div>
          {!ready && (
            <p className="text-sm font-semibold text-ink">
              {email ? "Email" : "SMS"} is not connected yet. <Link href="/super-admin/message-setup" className="underline">Connect it in Message setup</Link>
            </p>
          )}
          {email && <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" className={inputClass} data-testid="owners-subject" />}
          <textarea value={message} rows={email ? 6 : 4} maxLength={email ? 4500 : SMS_MAX} onChange={(e) => setMessage(e.target.value)} placeholder="Write your message" aria-label="Message" className={inputClass} data-testid="owners-message" />
          <div>
            <label className="block text-sm font-semibold text-ink">
              Link to share (optional)
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste any link: a book, a video, a form…" className={`${inputClass} mt-1 font-normal`} data-testid="owners-link" />
            </label>
            <p className="mt-1.5 flex flex-wrap gap-x-4 text-xs text-muted">
              Or use: {reach.ownerLink && share("WhatsApp group", reach.ownerLink)} {share("Sign-in page", `${window.location.origin}/login`)}
            </p>
          </div>
          {text && !email && (
            <p className="rounded-lg bg-soft-2 px-3 py-2 text-sm text-ink-2 [overflow-wrap:anywhere]" data-testid="owners-preview">
              HotspotPro: {text}
              <span className="mt-1 block text-xs text-muted">{plural(smsParts(`HotspotPro: ${text}`), "SMS").replace("SMSs", "SMS")} for each person</span>
            </p>
          )}
          {to.length < people.length && <p className="text-xs text-muted">{people.length - to.length} of them {people.length - to.length === 1 ? "has" : "have"} no {email ? "email" : "number"} of their own on file.</p>}
          {problem && <p role="alert" className="text-sm font-semibold text-red-700">{problem}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={close} className={quietButton}>Cancel</button>
            <button type="submit" disabled={busy || !ready || !to.length} className={`inline-flex items-center gap-1.5 ${primaryButton}`} data-testid="owners-send"><Send size={14} /> {busy ? "Sending…" : `Send to ${to.length}`}</button>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}
