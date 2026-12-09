"use client";

// The public Subscribe page: leave your name and WhatsApp number or email, tick what you want to hear
// about. The super admin chooses the topics and switches this page on or off (Super admin → Website).

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, BellRing, CheckCircle2, Wifi } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";

type Topic = { id: string; label: string };
const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";

export function Subscribe() {
  const [state, setState] = useState<{ open: boolean; topics: Topic[] } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/site", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { nav?: Record<string, boolean>; topics?: Topic[] } | null) => {
        if (cancelled) return;
        setState({ open: d?.nav?.subscribe !== false, topics: d?.topics ?? [] });
        setPicked((d?.topics ?? []).map((t) => t.id));
      })
      .catch(() => { if (!cancelled) setState({ open: false, topics: [] }); });
    return () => { cancelled = true; };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, phone, email, topics: picked }),
      });
      const d = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) { setError(d.message || "Something went wrong. Try again."); return; }
      setDone(true);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-soft text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
            <span>
              <span className="block text-xl font-bold leading-none">HotspotPro</span>
              <span className="mt-1 block text-xs text-muted">Subscribe</span>
            </span>
          </Link>
          <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline">
            <ArrowLeft size={16} /> Back to home
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-lg px-4 py-12">
        {!state ? (
          <TowerLoading label="Loading" />
        ) : !state.open ? (
          <div className="rounded-lg border border-line bg-surface p-8 text-center">
            <p className="text-lg font-bold">Subscribing is closed right now</p>
            <Link href="/" className="mt-4 inline-block font-semibold underline">Back to home</Link>
          </div>
        ) : done ? (
          <div className="rounded-lg border border-line bg-surface p-8 text-center" data-testid="subscribe-done">
            <CheckCircle2 className="mx-auto h-12 w-12" />
            <p className="mt-4 text-2xl font-black">You&apos;re subscribed</p>
            <p className="mt-2 text-muted">Thanks, {name.split(" ")[0]}. We&apos;ll send you what you picked.</p>
            <Link href="/" className="mt-6 inline-block rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Back to home</Link>
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-surface p-8">
            <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-on-primary"><BellRing size={24} /></span>
            <h1 className="mt-5 text-2xl font-black">Subscribe for updates</h1>
            <p className="mt-1 text-sm text-muted">Pick what you want to hear about. We only send what you choose.</p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">Your name</span>
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">WhatsApp number</span>
                <input type="tel" className={field} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="024 123 4567" />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">Email (optional if you gave WhatsApp)</span>
                <input type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </label>
              {state.topics.length > 0 && (
                <fieldset>
                  <legend className="mb-2 block text-sm text-ink-2">I want to hear about</legend>
                  <div className="space-y-2">
                    {state.topics.map((t) => (
                      <label key={t.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm font-semibold ${picked.includes(t.id) ? "border-primary bg-tint" : "border-line"}`}>
                        <input type="checkbox" checked={picked.includes(t.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)))} />
                        {t.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <button type="submit" disabled={busy} className="h-12 w-full rounded-lg bg-primary text-sm font-bold text-on-primary transition hover:bg-primary-hover disabled:opacity-60" data-testid="subscribe-submit">
                {busy ? "Please wait…" : "Subscribe"}
              </button>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
