"use client";

// A business's public page, at /b/<name> (the name the owner chose under Settings -> Sites).
// Shown only while HotspotPro has public business pages switched on; otherwise a short "not open yet".

import { use, useEffect, useState } from "react";
import { Mail, MapPin, MessageCircle, Phone, Users, Wifi } from "lucide-react";

type Business = {
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  place: string;
  group: string;
  packages: { name: string; price: string; duration: string }[];
};

const digits = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.startsWith("0") && d.length === 10 ? `233${d.slice(1)}` : d;
};

export default function BusinessPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const [data, setData] = useState<Business | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let stop = false;
    fetch(`/api/public/business/${encodeURIComponent(handle)}`, { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (stop) return;
        if (r.ok) setData(body as Business);
        else setMessage((body as { message?: string }).message ?? "This page is not available.");
      })
      .catch(() => !stop && setMessage("Could not load this page. Check your connection."));
    return () => {
      stop = true;
    };
  }, [handle]);

  if (!data)
    return (
      <main className="flex min-h-screen items-center justify-center bg-soft px-4">
        <div className="max-w-sm rounded-2xl border border-line bg-surface p-8 text-center">
          <Wifi size={28} className="mx-auto text-muted" />
          <p className="mt-3 text-base font-semibold text-ink" data-testid="business-page-message">
            {message || "Loading…"}
          </p>
        </div>
      </main>
    );

  return (
    <main className="min-h-screen bg-soft px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-5" data-testid="business-page">
        <header className="rounded-2xl border border-line bg-surface p-6">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
            <Wifi size={24} /> {data.name}
          </h1>
          {data.place && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <MapPin size={14} /> {data.place}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {data.phone && (
              <a href={`tel:+${digits(data.phone)}`} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-soft">
                <Phone size={14} /> Call
              </a>
            )}
            {(data.whatsapp || data.phone) && (
              <a href={`https://wa.me/${digits(data.whatsapp || data.phone)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-soft">
                <MessageCircle size={14} /> WhatsApp
              </a>
            )}
            {data.email && (
              <a href={`mailto:${data.email}`} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-soft">
                <Mail size={14} /> Email
              </a>
            )}
            {data.group && (
              <a href={data.group} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-on-primary">
                <Users size={14} /> Join our WhatsApp group
              </a>
            )}
          </div>
        </header>

        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-lg font-bold text-ink">WiFi packages</h2>
          <p className="mt-1 text-sm text-muted">Connect to our WiFi and buy any package on the login page.</p>
          {data.packages.length === 0 ? (
            <p className="mt-4 text-sm text-faint">No packages listed yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line-soft">
              {data.packages.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center justify-between gap-3 py-3">
                  <span>
                    <span className="block font-semibold text-ink">{p.name}</span>
                    {p.duration && <span className="text-xs text-muted">{p.duration}</span>}
                  </span>
                  <span className="font-bold text-ink">{p.price}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-center text-xs text-faint">Powered by Great PJ Enterprise</p>
      </div>
    </main>
  );
}
