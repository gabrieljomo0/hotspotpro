"use client";

import { useEffect, useState, type ReactNode } from "react";

import { REGIONS } from "@/lib/regions";

type Profile = { businessName: string; country: string; location: string; email: string; completedAt: string | null };

/**
 * New accounts sign up with only a name and phone. Before the first router is added, the owner
 * fills in the rest of the business details here. Businesses that already have a router pass straight through.
 */
export function BusinessProfileGate({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState({ businessName: "", country: "", location: "", email: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/business/profile")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((p: Profile) => {
        if (!live) return;
        setProfile(p);
        setForm({ businessName: p.businessName && p.businessName !== "HotspotPro" ? p.businessName : "", country: p.country ?? "", location: p.location ?? "", email: p.email ?? "" });
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  // If the check itself fails, don't lock the owner out of adding routers.
  if (failed || profile?.completedAt) return <>{children}</>;
  if (!profile) return <p className="mx-auto max-w-xl py-10 text-center text-sm text-muted">Loading…</p>;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const r = await fetch("/api/business/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, email: form.email.trim() || undefined }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.message || "Could not save. Try again.");
      setProfile(data as Profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const input = "mt-1 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm outline-none focus:border-focus";
  return (
    <section className="mx-auto w-full max-w-xl">
      <h1 className="mb-1 text-2xl font-black text-ink">Your business</h1>
      <p className="mb-5 text-sm text-muted">One step before your first router.</p>
      <form onSubmit={save} className="space-y-4 rounded-2xl border border-[#e5e5e5] bg-surface p-5" data-testid="business-profile-form">
        <label className="block text-sm text-ink-2">
          Business name
          <input required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} placeholder="e.g. Kofi WiFi" className={input} />
        </label>
        <label className="block text-sm text-ink-2">
          Country
          <select required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={input}>
            <option value="">Choose…</option>
            {REGIONS.map((r) => (
              <option key={r.country} value={r.country}>
                {r.country}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-ink-2">
          Town or area
          <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="e.g. Kumasi, Adum" className={input} />
        </label>
        <label className="block text-sm text-ink-2">
          Email (optional)
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={saving} className="w-full rounded-xl bg-primary py-3 text-sm font-bold text-on-primary disabled:opacity-50">
          {saving ? "Saving…" : "Save and add a router"}
        </button>
      </form>
    </section>
  );
}
