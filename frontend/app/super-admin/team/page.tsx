"use client";

// Super admin → Support team. The HotspotPro support team: each person's photo (uploaded), name,
// role, a few words about them, and how to reach them; plus the general support contacts.
// Each team shows on the public Team & Support page, on every business dashboard (Help & Support),
// or both.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Camera, Globe2, LayoutDashboard, Plus, Trash2, X } from "lucide-react";

import { compressImage } from "@/components/portal/compressImage";
import { Card, Loading, api, inputClass, primaryButton, quietButton, useApi } from "../ui";

type Member = { id?: string; name: string; role: string; photoUrl?: string; bio?: string; phone?: string; email?: string; whatsapp?: string };
type Team = { id?: string; name: string; members: Member[]; onSite?: boolean; onDashboards?: boolean };
type Support = { whatsapp?: string; email?: string; phone?: string; hours?: string };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

function PhotoPicker({ member, onChange }: { member: Member; onChange: (photoUrl: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  async function pick(file?: File) {
    if (!file) return;
    setError("");
    const data = await compressImage(file, 400, 0.8);
    if (!data) return setError("That file is not a picture.");
    onChange(data);
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={() => input.current?.click()} className="group relative h-20 w-20 overflow-hidden rounded-full border border-line bg-soft" aria-label="Upload photo" data-testid="member-photo-button">
        {member.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded data URL or a saved photo address
          <img src={member.photoUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-xl font-black text-muted">{initials(member.name)}</span>
        )}
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/55 py-1 text-white opacity-90 group-hover:opacity-100">
          <Camera size={13} />
        </span>
      </button>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} data-testid="member-photo-input" />
      {member.photoUrl ? (
        <button type="button" className="text-xs font-semibold text-muted hover:underline" onClick={() => onChange("")}>
          Remove photo
        </button>
      ) : (
        <span className="text-xs text-muted">Upload photo</span>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

export default function SupportTeamPage() {
  const { data, error, reload } = useApi<{ teams: Team[]; support: Support; nav: Record<string, boolean> }>("/api/super/site", 60000);
  const [teams, setTeams] = useState<Team[]>([]);
  const [support, setSupport] = useState<Support>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!data || loaded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the form once from the server
    setTeams(data.teams ?? []);
    setSupport(data.support ?? {});
    setLoaded(true);
  }, [data, loaded]);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/site", { method: "POST", body: JSON.stringify({ action: "save", teams, support }) });
      setMessage({ ok: true, text: "Saved. The website and business dashboards show it the next time they open." });
      setLoaded(false);
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (!data || !loaded) return <Loading error={error} />;

  const setTeam = (ti: number, patch: Partial<Team>) => setTeams((l) => l.map((x, j) => (j === ti ? { ...x, ...patch } : x)));

  return (
    <div className="space-y-6">
      <Card
        title="How people reach support"
        subtitle="Shown on the Team & Support page and on every business dashboard's Help & Support page. Empty fields are not shown."
      >
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          <input className={inputClass} placeholder="WhatsApp number, e.g. 024 123 4567" value={support.whatsapp ?? ""} onChange={(e) => setSupport((s) => ({ ...s, whatsapp: e.target.value }))} data-testid="support-whatsapp" />
          <input className={inputClass} placeholder="Phone for calls" value={support.phone ?? ""} onChange={(e) => setSupport((s) => ({ ...s, phone: e.target.value }))} />
          <input className={inputClass} placeholder="Support email" value={support.email ?? ""} onChange={(e) => setSupport((s) => ({ ...s, email: e.target.value }))} />
          <input className={inputClass} placeholder="Hours, e.g. Mon–Sat, 8am–8pm" value={support.hours ?? ""} onChange={(e) => setSupport((s) => ({ ...s, hours: e.target.value }))} />
        </div>
        {data.nav.team === false && (
          <p className="mt-3 text-xs text-muted">The public Team &amp; Support page is switched off under Landing page, so these contacts are not on the website either. Business dashboards still show teams marked for them.</p>
        )}
      </Card>

      {teams.map((t, ti) => {
        const setMembers = (fn: (m: Member[]) => Member[]) => setTeam(ti, { members: fn(t.members) });
        const setMember = (i: number, patch: Partial<Member>) => setMembers((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
        return (
          <Card key={t.id ?? `team-${ti}`} title={t.name || "New team"} subtitle={`${t.members.length} ${t.members.length === 1 ? "person" : "people"}. A team with nobody in it is not shown.`}>
            <div data-testid="team" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <input className={`${inputClass} max-w-xs font-semibold`} placeholder="Team name, e.g. Support team" maxLength={60} value={t.name} onChange={(e) => setTeam(ti, { name: e.target.value })} data-testid="team-name" />
                <button type="button" className={quietButton} aria-label="Move team up" disabled={ti === 0} onClick={() => setTeams((l) => { const n = [...l]; [n[ti - 1], n[ti]] = [n[ti], n[ti - 1]]; return n; })}><ArrowUp size={14} /></button>
                <button type="button" className={quietButton} onClick={() => { confirmThen(`Remove the team "${t.name || "this team"}" and its people?`, "Remove", () => setTeams((l) => l.filter((_, j) => j !== ti))); }}><Trash2 size={14} /> Remove team</button>
              </div>

              <div>
                <p className="text-sm font-semibold text-ink">Where this team shows</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${t.onSite !== false ? "border-focus bg-tint" : "border-line"}`}>
                    <input type="checkbox" checked={t.onSite !== false} onChange={(e) => setTeam(ti, { onSite: e.target.checked })} data-testid="team-on-site" />
                    <Globe2 size={16} /> Website (Team &amp; Support page)
                  </label>
                  <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${t.onDashboards !== false ? "border-focus bg-tint" : "border-line"}`}>
                    <input type="checkbox" checked={t.onDashboards !== false} onChange={(e) => setTeam(ti, { onDashboards: e.target.checked })} data-testid="team-on-dashboards" />
                    <LayoutDashboard size={16} /> Business dashboards (Help &amp; Support)
                  </label>
                </div>
              </div>

              <div className="space-y-3">
                {t.members.map((m, i) => (
                  <div key={m.id ?? `new-${i}`} className="grid gap-4 rounded-lg border border-line p-4 md:grid-cols-[110px_1fr]" data-testid="team-member">
                    <PhotoPicker member={m} onChange={(photoUrl) => setMember(i, { photoUrl })} />
                    <div className="space-y-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input className={inputClass} placeholder="Full name" maxLength={80} value={m.name} onChange={(e) => setMember(i, { name: e.target.value })} data-testid="member-name" />
                        <input className={inputClass} placeholder="Role, e.g. Support lead" maxLength={80} value={m.role} onChange={(e) => setMember(i, { role: e.target.value })} data-testid="member-role" />
                        <input className={inputClass} placeholder="Phone (optional)" maxLength={30} value={m.phone ?? ""} onChange={(e) => setMember(i, { phone: e.target.value })} data-testid="member-phone" />
                        <input className={inputClass} placeholder="WhatsApp (optional)" maxLength={30} value={m.whatsapp ?? ""} onChange={(e) => setMember(i, { whatsapp: e.target.value })} />
                        <input className={`${inputClass} sm:col-span-2`} type="email" placeholder="Email (optional)" maxLength={120} value={m.email ?? ""} onChange={(e) => setMember(i, { email: e.target.value })} data-testid="member-email" />
                      </div>
                      <textarea className={`${inputClass} min-h-[70px]`} placeholder="Profile: what they help with, languages, experience (optional)" maxLength={600} value={m.bio ?? ""} onChange={(e) => setMember(i, { bio: e.target.value })} data-testid="member-bio" />
                      <div className="flex gap-2">
                        <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => setMembers((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}><ArrowUp size={14} /> Up</button>
                        <button type="button" className={quietButton} onClick={() => { confirmThen(`Remove ${m.name || "this person"}?`, "Remove", () => setMembers((l) => l.filter((_, j) => j !== i))); }}><X size={14} /> Remove</button>
                      </div>
                    </div>
                  </div>
                ))}
                {t.members.length < 40 && (
                  <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setMembers((l) => [...l, { name: "", role: "" }])} data-testid="add-team-member">
                    <Plus size={14} /> Add a person
                  </button>
                )}
              </div>
            </div>
          </Card>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        {teams.length < 20 && (
          <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setTeams((l) => [...l, { name: "", members: [], onSite: true, onDashboards: true }])} data-testid="add-team">
            <Plus size={14} /> Add a team
          </button>
        )}
        <button type="button" className={primaryButton} disabled={busy} onClick={save} data-testid="team-save">
          {busy ? "Saving…" : "Save support team"}
        </button>
        {message && <p className={`text-sm ${message.ok ? "text-ink" : "text-red-600"}`} data-testid="team-message">{message.text}</p>}
      </div>
    </div>
  );
}
