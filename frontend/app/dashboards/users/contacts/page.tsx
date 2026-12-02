"use client";

// Customer contacts: every number from paid online purchases (the buyer's MoMo number, and the number
// they bought for), with purchases, spending and when they last bought. Offers by SMS go only to people
// who ticked "Send me offers" at checkout; the automatic "we miss you" text can run every day.

import { useEffect, useMemo, useState } from "react";
import { MessageSquareText, Send, Users } from "lucide-react";

import { BackLink } from "@/components/dashboard/shared/BackLink";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { money } from "@/components/dashboard/shared/currency";

type Contact = { phone: string; roles: ("buyer" | "recipient")[]; purchases: number; spent: number; firstAt: string; lastAt: string; lastPackage: string; optIn: boolean; lastOfferAt: string | null };
type Winback = { enabled: boolean; days: number; message: string };

const FILTERS = [
  { id: "all", label: "Everyone", days: 0 },
  { id: "7", label: "No purchase in 7+ days", days: 7 },
  { id: "14", label: "14+ days", days: 14 },
  { id: "30", label: "30+ days", days: 30 },
] as const;

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export default function CustomerContactsPage() {
  const { showToast } = useDashboard();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [winback, setWinback] = useState<Winback>({ enabled: false, days: 14, message: "" });
  const [savedWinback, setSavedWinback] = useState<Winback | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [onlyOptIn, setOnlyOptIn] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);

  async function load() {
    const response = await fetch("/api/customers/contacts", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return setContacts([]);
    const data = (await response.json()) as { contacts: Contact[]; winback: Winback };
    setContacts(data.contacts);
    setWinback(data.winback);
    setSavedWinback(data.winback);
    setNow(Date.now());
  }
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, []);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!;
    return (contacts ?? []).filter((c) => (!f.days || now - Date.parse(c.lastAt) > f.days * 86400000) && (!onlyOptIn || c.optIn));
  }, [contacts, filter, onlyOptIn, now]);

  const pickedOptIn = (contacts ?? []).filter((c) => picked.includes(c.phone) && c.optIn).length;

  async function send() {
    if (message.trim().length < 5) return showToast("Write the message first.");
    setBusy(true);
    const response = await fetch("/api/customers/offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phones: picked, message }) }).catch(() => null);
    setBusy(false);
    const data = (await response?.json().catch(() => ({}))) as { sent?: number; skipped?: number; failed?: number; message?: string } | undefined;
    if (!response?.ok) return showToast(data?.message ?? "Could not send.");
    showToast(`Sent to ${data?.sent ?? 0}. ${data?.skipped ? `${data.skipped} skipped (did not agree to offers). ` : ""}${data?.failed ? `${data.failed} failed (check Settings → SMS).` : ""}`);
    setPicked([]);
    setMessage("");
    void load();
  }

  async function saveWinback() {
    const response = await fetch("/api/customers/offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ winback }) }).catch(() => null);
    if (!response?.ok) return showToast("Could not save.");
    setSavedWinback(winback);
    showToast(winback.enabled ? `Automatic win-back on: after ${winback.days} days without buying.` : "Automatic win-back off.");
  }

  const winbackDirty = savedWinback && JSON.stringify(winback) !== JSON.stringify(savedWinback);

  return (
    <section className="w-full space-y-5">
      <BackLink />
      <div>
        <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Users size={26} /> Customer contacts
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-[#737373]">
          Every number from online purchases: the Mobile Money number that paid, and the number a voucher was bought for. Offers go only to customers who
          ticked <b>Send me offers</b> when buying.
        </p>
      </div>

      <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-[#1a1a1a]">
          <MessageSquareText size={17} /> Automatic &quot;we miss you&quot;
        </h3>
        <p className="mt-1 text-sm text-[#737373]">Once a day, customers who agreed to offers and have not bought for the set days get this text (at most once in that time).</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_auto_1fr] sm:items-center">
          <label className="inline-flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" data-testid="winback-on" checked={winback.enabled} onChange={(e) => setWinback({ ...winback, enabled: e.target.checked })} className="h-4 w-4 accent-[#1a1a1a]" />
            On
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            after
            <input type="number" min={3} max={180} value={winback.days} onChange={(e) => setWinback({ ...winback, days: Number(e.target.value) || 14 })} className="w-20 rounded-lg border border-[#d4d4d4] px-2 py-1.5 text-sm" />
            days
          </label>
          <input value={winback.message} onChange={(e) => setWinback({ ...winback, message: e.target.value.slice(0, 300) })} className="w-full rounded-xl border border-[#d4d4d4] px-3 py-2 text-sm" />
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" disabled={!winbackDirty} onClick={() => savedWinback && setWinback(savedWinback)} className="rounded-xl border border-[#d4d4d4] px-4 py-2 text-sm font-semibold text-[#525252] disabled:opacity-40">
            Cancel
          </button>
          <button type="button" data-testid="winback-save" disabled={!winbackDirty} onClick={saveWinback} className="rounded-xl bg-[#1a1a1a] px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
            Save
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filter === f.id ? "bg-[#1a1a1a] text-white" : "bg-[#f4f4f4] text-[#525252]"}`}>
              {f.label}
            </button>
          ))}
          <label className="ml-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#525252]">
            <input type="checkbox" checked={onlyOptIn} onChange={(e) => setOnlyOptIn(e.target.checked)} className="accent-[#1a1a1a]" /> Only those who agreed to offers
          </label>
          <span className="ml-auto text-xs text-[#737373]">{contacts === null ? "Loading…" : `${shown.length} of ${contacts.length}`}</span>
        </div>

        {contacts !== null && contacts.length === 0 && <p className="mt-6 text-center text-sm text-[#a3a3a3]">No online purchases yet. Numbers appear here after customers buy on the WiFi login page.</p>}

        {shown.length > 0 && (
          <div className="mt-3 overflow-x-auto rounded-xl border border-[#f4f4f4]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f7f7f7] text-xs text-[#525252]">
                <tr>
                  <th className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label="Pick all shown"
                      checked={shown.every((c) => picked.includes(c.phone))}
                      onChange={(e) => setPicked(e.target.checked ? [...new Set([...picked, ...shown.map((c) => c.phone)])] : picked.filter((p) => !shown.some((c) => c.phone === p)))}
                    />
                  </th>
                  <th className="px-3 py-2 font-semibold">Number</th>
                  <th className="px-3 py-2 font-semibold">How</th>
                  <th className="px-3 py-2 font-semibold">Purchases</th>
                  <th className="px-3 py-2 font-semibold">Spent</th>
                  <th className="px-3 py-2 font-semibold">Last bought</th>
                  <th className="px-3 py-2 font-semibold">Offers</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.phone} data-testid="contact-row" className="border-t border-[#f4f4f4]">
                    <td className="px-3 py-2">
                      <input type="checkbox" checked={picked.includes(c.phone)} onChange={() => setPicked((p) => (p.includes(c.phone) ? p.filter((x) => x !== c.phone) : [...p, c.phone]))} />
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold">{c.phone}</td>
                    <td className="px-3 py-2 text-xs text-[#525252]">{c.roles.map((r) => (r === "buyer" ? "Paid" : "Bought for")).join(" · ")}</td>
                    <td className="px-3 py-2">{c.purchases}</td>
                    <td className="px-3 py-2">{money(c.spent)}</td>
                    <td className="px-3 py-2 text-xs text-[#525252]">
                      {day(c.lastAt)} · {c.lastPackage}
                    </td>
                    <td className="px-3 py-2 text-xs">{c.optIn ? <span className="font-semibold text-[#15803d]">Yes</span> : <span className="text-[#a3a3a3]">No</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {picked.length > 0 && (
          <div className="mt-4 rounded-xl bg-[#f7f7f7] p-4">
            <p className="text-sm font-semibold text-[#1a1a1a]">
              Send an offer to {picked.length} picked ({pickedOptIn} agreed to offers; the others are skipped)
            </p>
            <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 300))} rows={2} placeholder="e.g. Weekend bonus: 2 GB for 5 cedis. Buy on the WiFi login page!" className="mt-2 w-full rounded-xl border border-[#d4d4d4] px-3 py-2 text-sm" />
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setPicked([])} className="rounded-xl border border-[#d4d4d4] px-4 py-2 text-sm font-semibold text-[#525252]">
                Cancel
              </button>
              <button type="button" data-testid="offer-send" disabled={busy || pickedOptIn === 0} onClick={send} className="inline-flex items-center gap-1.5 rounded-xl bg-[#1a1a1a] px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
                <Send size={14} /> {busy ? "Sending…" : `Send to ${pickedOptIn}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
