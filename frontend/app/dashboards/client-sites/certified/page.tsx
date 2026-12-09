"use client";

// Client Sites → Certified installer. A signed-in account owner applies to be listed on the public
// Certified Installers page (/installers). The super admin approves under Super admin → Installers.

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { BadgeCheck, CheckCircle2, Clock, XCircle } from "lucide-react";

import { BackLink } from "@/components/dashboard/shared/BackLink";

type Status = "pending" | "approved" | "rejected";
type Data = {
  application: { status: Status; createdAt: string; region: string; brands: string[] } | null;
  regions: string[];
  brands: string[];
  prefill: { name: string; business: string; phone: string; email: string };
};

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink";

function StatusCard({ status, reapply }: { status: Status; reapply: () => void }) {
  if (status === "approved") {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6" data-testid="certified-status">
        <BadgeCheck className="h-10 w-10" />
        <p className="mt-3 text-2xl font-black">You&apos;re a certified installer</p>
        <p className="mt-1 text-muted">Business owners can find you on the <Link href="/installers" className="font-semibold underline">Certified Installers</Link> page.</p>
      </div>
    );
  }
  if (status === "pending") {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6" data-testid="certified-status">
        <Clock className="h-10 w-10" />
        <p className="mt-3 text-2xl font-black">Application received</p>
        <p className="mt-1 text-muted">Our team will check your details and call you. Once approved, you&apos;ll appear on the Certified Installers page.</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-line bg-surface p-6" data-testid="certified-status">
      <XCircle className="h-10 w-10" />
      <p className="mt-3 text-2xl font-black">Not approved this time</p>
      <p className="mt-1 text-muted">You can update your details and apply again.</p>
      <button type="button" onClick={reapply} className="mt-4 h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover">Apply again</button>
    </div>
  );
}

export default function CertifiedInstallerPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState({ name: "", business: "", phone: "", email: "", region: "", town: "", experience: "" });
  const [picked, setPicked] = useState<string[]>(["MikroTik"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);

  async function load() {
    try {
      const r = await fetch("/api/installers/apply", { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Could not load this page.");
      setData(d as Data);
      setForm((f) => ({ ...f, ...(d as Data).prefill }));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load once on open
  useEffect(() => { void load(); }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/installers/apply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, brands: picked }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.message || "Something went wrong. Try again."); return; }
      setShowForm(false);
      await load();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const app = data?.application;
  const formOpen = !!data && (!app || showForm);

  return (
    <section className="mx-auto w-full max-w-3xl">
      <BackLink />
      <h1 className="mb-2 text-3xl font-black text-ink md:text-4xl">Become a certified installer</h1>
      <p className="mb-6 text-sm text-muted md:text-base">
        Set up hotspots for businesses near you and get listed on the public <Link href="/installers" className="font-semibold underline">Certified Installers</Link> page with a badge, Call and WhatsApp buttons.
        Use <Link href="/dashboards/client-sites" className="font-semibold underline">Client Sites</Link> to build and manage your clients&apos; WiFi businesses.
      </p>

      {loadError && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}
      {!data && !loadError && <p className="text-sm text-muted">Loading…</p>}
      {app && !showForm && <StatusCard status={app.status} reapply={() => setShowForm(true)} />}

      {formOpen && (
        <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-sm font-semibold">Full name</span><input className={field} value={form.name} onChange={set("name")} required /></label>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Business name (optional)</span><input className={field} value={form.business} onChange={set("business")} /></label>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Phone / WhatsApp</span><input type="tel" className={field} value={form.phone} onChange={set("phone")} placeholder="024 123 4567" required /></label>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Email (optional)</span><input type="email" className={field} value={form.email} onChange={set("email")} /></label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Region</span>
            <select className={field} value={form.region} onChange={set("region")} required data-testid="apply-region">
              <option value="">Choose…</option>
              {data.regions.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Town (optional)</span><input className={field} value={form.town} onChange={set("town")} /></label>
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 block text-sm font-semibold">Equipment you can install</legend>
            <div className="flex flex-wrap gap-2">
              {data.brands.map((b) => (
                <label key={b} className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${picked.includes(b) ? "border-primary bg-tint" : "border-line"}`}>
                  <input type="checkbox" className="sr-only" checked={picked.includes(b)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, b] : p.filter((x) => x !== b)))} />
                  {picked.includes(b) && <CheckCircle2 size={14} />}{b}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold">Your experience (optional)</span>
            <textarea className={`${field} h-24 py-2`} maxLength={600} value={form.experience} onChange={set("experience")} placeholder="e.g. 3 years setting up hostels and shops in Kumasi" />
          </label>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{error}</p>}
          <button type="submit" disabled={busy} className="h-11 rounded-xl bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60 sm:col-span-2" data-testid="apply-submit">
            {busy ? "Please wait…" : "Send my application"}
          </button>
        </form>
      )}
    </section>
  );
}
