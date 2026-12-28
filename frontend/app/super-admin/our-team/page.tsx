"use client";

// Super admin → Our team. The people who build the system: photo, role, about them, what they have done and
// their qualifications. Published people show at the bottom of the landing page; archived ones only here.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useRef, useState } from "react";
import { Archive, ArrowUp, Camera, Eye, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";

import { compressImage } from "@/components/portal/compressImage";
import { Card, Loading, PageInfo, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

type Status = "draft" | "published" | "archived";
type Person = { id?: string; name: string; role: string; about?: string; work?: string; qualifications?: string; link?: string; photo?: string; status?: Status };

const TABS: { id: Status; label: string; none: string }[] = [
  { id: "published", label: "Published", none: "Nobody is on the landing page yet. Add a person and press Publish." },
  { id: "draft", label: "Drafts", none: "No drafts." },
  { id: "archived", label: "Archived", none: "Nobody is archived." },
];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

function Face({ person, size }: { person: Person; size: string }) {
  return person.photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- an uploaded data URL
    <img src={person.photo} alt="" className={`${size} shrink-0 rounded-full border border-line object-cover`} />
  ) : (
    <span className={`${size} grid shrink-0 place-items-center rounded-full bg-soft text-lg font-black text-muted`}>{initials(person.name)}</span>
  );
}

export default function OurTeamPage() {
  const { data, error, reload } = useApi<{ builders: Person[] }>("/api/super/builders", 60000);
  const [tab, setTab] = useState<Status>("published");
  const [form, setForm] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/builders", { method: "POST", body: JSON.stringify(body) });
      setMessage({ ok: true, text: done });
      await reload();
      return true;
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(publish: boolean) {
    if (!form) return;
    const live = publish || form.status === "published";
    if (await send({ action: "save", person: { ...form, publish } }, live ? `Saved. ${form.name} is on the landing page.` : `Saved ${form.name}.`)) {
      setTab(live ? "published" : form.status ?? "draft");
      setForm(null);
    }
  }
  const status = async (p: Person, to: Status, done: string) => { if (await send({ action: "status", id: p.id, status: to }, done)) setTab(to); };
  async function pick(f?: File) {
    if (!f) return;
    const photo = await compressImage(f, 400, 0.8);
    if (!photo) { setMessage({ ok: false, text: "That file is not a picture." }); return; }
    setForm((x) => (x ? { ...x, photo } : x));
  }

  if (!data) return <Loading error={error} />;
  const people = data.builders.filter((b) => b.status === tab);
  const set = (patch: Partial<Person>) => setForm((x) => (x ? { ...x, ...patch } : x));

  return (
    <>
      <PageInfo>The people who build the system with you. Published people show at the bottom of the landing page with their photo, what they have done and their qualifications. Archived people show only here. People who answer customers are under Support team.</PageInfo>
      <div className="space-y-6">
        {message && <p className={`rounded-lg px-4 py-3 text-sm ${message.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`} data-testid="our-team-message">{message.text}</p>}
        {form ? (
          <Card title={form.id ? `Change ${form.name || "person"}` : "Add a person"}>
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(!form.id || form.status === "draft"); }}>
              <div className="flex items-center gap-4">
                <Face person={form} size="h-20 w-20" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => file.current?.click()}><Camera size={14} /> {form.photo ? "Change photo" : "Add photo"}</button>
                  {form.photo && <button type="button" className={quietButton} onClick={() => set({ photo: "" })}>Remove photo</button>}
                </div>
                <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} data-testid="our-team-photo" />
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <label className="text-sm font-semibold">Name<input required className={`${inputClass} mt-1`} maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} data-testid="our-team-name" /></label>
                <label className="text-sm font-semibold">What they do<input required className={`${inputClass} mt-1`} maxLength={80} placeholder="e.g. Network engineer" value={form.role} onChange={(e) => set({ role: e.target.value })} data-testid="our-team-role" /></label>
                <label className="text-sm font-semibold">Their web page (optional)<input className={`${inputClass} mt-1`} maxLength={300} placeholder="https://… e.g. LinkedIn" value={form.link ?? ""} onChange={(e) => set({ link: e.target.value })} /></label>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <label className="text-sm font-semibold">About them<textarea className={`${inputClass} mt-1 min-h-28`} maxLength={600} value={form.about ?? ""} onChange={(e) => set({ about: e.target.value })} data-testid="our-team-about" /></label>
                <label className="text-sm font-semibold">What they have done so far<textarea className={`${inputClass} mt-1 min-h-28`} maxLength={1500} value={form.work ?? ""} onChange={(e) => set({ work: e.target.value })} data-testid="our-team-work" /></label>
                <label className="text-sm font-semibold">Qualifications<textarea className={`${inputClass} mt-1 min-h-28`} maxLength={600} value={form.qualifications ?? ""} onChange={(e) => set({ qualifications: e.target.value })} data-testid="our-team-qualifications" /></label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={primaryButton} disabled={busy} data-testid="our-team-save">{busy ? "Saving…" : !form.id || form.status === "draft" ? "Save and publish" : "Save"}</button>
                {(!form.id || form.status === "draft") && <button type="button" className={quietButton} disabled={busy} onClick={() => void save(false)} data-testid="our-team-draft">Save as draft</button>}
                <button type="button" className={quietButton} onClick={() => setForm(null)}>Cancel</button>
              </div>
            </form>
          </Card>
        ) : (
          <Card
            title="Our team"
            action={<button type="button" className={`${primaryButton} inline-flex items-center gap-1.5`} onClick={() => { setMessage(null); setForm({ name: "", role: "" }); }} data-testid="our-team-add"><Plus size={14} /> Add a person</button>}
          >
            <div className="mb-4 flex flex-wrap gap-2" role="tablist">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${tab === t.id ? "border-primary bg-tint ring-1 ring-primary" : "border-line hover:border-line-strong"}`} data-testid={`our-team-tab-${t.id}`}>
                  {t.label} ({data.builders.filter((b) => b.status === t.id).length})
                </button>
              ))}
            </div>
            {people.length === 0 ? (
              <p className="text-sm text-muted">{TABS.find((t) => t.id === tab)!.none}</p>
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {people.map((p, i) => (
                  <li key={p.id} className="flex flex-col gap-3 rounded-lg border border-line p-4" data-testid="our-team-person">
                    <div className="flex items-start gap-4">
                      <Face person={p} size="h-16 w-16" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-bold text-ink">{p.name}</p>
                        <p className="break-words text-sm text-muted">{p.role}</p>
                        {(p.about || p.work) && <p className="mt-1 line-clamp-2 break-words text-sm text-ink-2">{p.about || p.work}</p>}
                      </div>
                    </div>
                    <div className="mt-auto flex flex-wrap gap-2">
                      <button type="button" className={`${quietButton} inline-flex items-center gap-1`} onClick={() => { setMessage(null); setForm({ ...p }); }}><Pencil size={14} /> Change</button>
                      {tab === "draft" && <button type="button" disabled={busy} className={`${quietButton} inline-flex items-center gap-1`} onClick={() => void status(p, "published", `${p.name} is on the landing page.`)}><Eye size={14} /> Publish</button>}
                      {tab === "archived" && <button type="button" disabled={busy} className={`${quietButton} inline-flex items-center gap-1`} onClick={() => void status(p, "published", `${p.name} is back on the landing page.`)}><RotateCcw size={14} /> Put back</button>}
                      {tab !== "archived" && <button type="button" disabled={busy} className={`${quietButton} inline-flex items-center gap-1`} onClick={() => void status(p, "archived", `${p.name} is archived and shows only here.`)} data-testid="our-team-archive"><Archive size={14} /> Archive</button>}
                      {tab === "published" && i > 0 && <button type="button" disabled={busy} aria-label={`Move ${p.name} earlier`} className={quietButton} onClick={() => void send({ action: "up", id: p.id }, "Moved.")}><ArrowUp size={14} /></button>}
                      {tab === "archived" && <button type="button" disabled={busy} className={`${dangerButton} inline-flex items-center gap-1`} onClick={async () => { if (await askConfirm(`Delete ${p.name} for good? This cannot be undone.`, "Delete")) void send({ action: "remove", id: p.id }, `Deleted ${p.name}.`); }}><Trash2 size={14} /> Delete</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
