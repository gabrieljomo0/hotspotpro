"use client";

// WhatsApp groups. WhatsApp only lets people join a group themselves, so HotspotPro shows each person
// the join link of the group meant for them (owners, installers, agents) and the owner sets the links.

import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

const LINK = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/;

/** "Join our WhatsApp group" for the signed-in person; hidden once joined or closed. */
export function CommunityJoinBanner({ title, text }: { title: string; text: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    let stop = false;
    void fetch("/api/community", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { join?: string | null } | null) => {
        if (stop || !data?.join) return;
        setLink(data.join);
        try {
          setHidden(window.localStorage.getItem(`hp-group-dismissed:${data.join}`) === "1");
        } catch {
          setHidden(false);
        }
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  if (!link || hidden) return null;
  const close = () => {
    try {
      window.localStorage.setItem(`hp-group-dismissed:${link}`, "1");
    } catch {
      /* ignore */
    }
    setHidden(true);
  };
  return (
    <div data-testid="community-banner" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#bbf7d0] bg-[#f0fdf4] px-4 py-3">
      <p className="flex items-start gap-2 text-sm text-[#14532d]">
        <MessageCircle size={18} className="mt-0.5 shrink-0 text-[#16a34a]" />
        <span>
          <b>{title}</b> {text}
        </span>
      </p>
      <div className="flex items-center gap-2">
        <a href={link} target="_blank" rel="noopener noreferrer" onClick={close} className="rounded-xl bg-[#16a34a] px-3 py-2 text-xs font-bold text-white hover:bg-[#15803d]">
          Join on WhatsApp
        </a>
        <button type="button" aria-label="Close" onClick={close} className="rounded-lg p-1.5 text-[#4d7c0f] hover:bg-[#dcfce7]">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

/** Settings → WhatsApp: this business's group links (customers, agents). */
export function WhatsAppGroupsCard() {
  const { showToast } = useDashboard();
  const [saved, setSaved] = useState({ customers: "", agents: "" });
  const [form, setForm] = useState({ customers: "", agents: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    void fetch("/api/community", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { business?: { customers: string; agents: string } } | null) => {
        if (stop || !data?.business) return;
        setSaved(data.business);
        setForm(data.business);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const dirty = form.customers !== saved.customers || form.agents !== saved.agents;
  async function save() {
    for (const v of [form.customers, form.agents]) {
      if (v.trim() && !LINK.test(v.trim())) return setError("Paste the group's invite link, like https://chat.whatsapp.com/AbC123…");
    }
    setError("");
    setBusy(true);
    const response = await fetch("/api/community", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customers: form.customers.trim(), agents: form.agents.trim() }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setError("Could not save. Try again.");
    const data = (await response.json()) as { business: { customers: string; agents: string } };
    setSaved(data.business);
    setForm(data.business);
    showToast("WhatsApp group links saved.");
  }

  return (
    <section data-testid="whatsapp-groups" className="mt-6 rounded-2xl border border-[#e6e6e6] bg-white p-5">
      <h3 className="flex items-center gap-2 text-lg font-bold text-[#1a1a1a]">
        <MessageCircle size={18} className="text-[#16a34a]" /> WhatsApp groups
      </h3>
      <p className="mt-1 text-sm text-[#737373]">
        WhatsApp lets people join a group only themselves, so HotspotPro hands out your groups&apos; join links automatically. In WhatsApp: open the group → group
        info → <b>Invite via link</b> → copy, and paste it here.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold text-[#1a1a1a]">Customers (voucher users)</span>
          <input data-testid="group-customers" value={form.customers} onChange={(e) => setForm({ ...form, customers: e.target.value })} placeholder="https://chat.whatsapp.com/…" className="mt-1.5 w-full rounded-xl border border-[#d4d4d4] px-3 py-2.5 text-sm" />
          <span className="mt-1 block text-xs text-[#737373]">Shown after a customer connects or buys, and sent by SMS to buyers who said yes to offers.</span>
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-[#1a1a1a]">Agents</span>
          <input data-testid="group-agents" value={form.agents} onChange={(e) => setForm({ ...form, agents: e.target.value })} placeholder="https://chat.whatsapp.com/…" className="mt-1.5 w-full rounded-xl border border-[#d4d4d4] px-3 py-2.5 text-sm" />
          <span className="mt-1 block text-xs text-[#737373]">Every agent sees a Join button at the top of their portal.</span>
        </label>
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-[#b91c1c]">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" disabled={!dirty || busy} onClick={() => setForm(saved)} className="rounded-xl border border-[#d4d4d4] px-4 py-2 text-sm font-semibold text-[#525252] disabled:opacity-40">
          Cancel
        </button>
        <button type="button" data-testid="groups-save" disabled={!dirty || busy} onClick={save} className="rounded-xl bg-[#1a1a1a] px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </section>
  );
}
