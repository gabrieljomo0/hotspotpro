"use client";

// Configuration → IP Binding: devices that skip the login page (a printer, a TV, the office laptop), or are blocked.
// Saved as "ipBindings"; every router puts its own ones in place within seconds (backend: src/server/ipBindings.ts).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { usePersistedState, useSyncReady } from "@/components/dashboard/context/usePersistedState";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

type Kind = "bypassed" | "blocked";
type IpBinding = { id: string; name: string; type: Kind; mac?: string; ip?: string; routerIp: string; note?: string; expiresAtMs?: number | null; createdAtMs: number };
type Seen = { mac: string; ip: string; label: string };
type Draft = { id: string | null; name: string; type: Kind; address: string; routerIp: string; until: string; note: string };

const KIND: Record<Kind, { label: string; dot: string }> = {
  bypassed: { label: "No login needed", dot: "is-on-dot" },
  blocked: { label: "Blocked", dot: "is-off-dot" },
};
const field = "h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** What was typed, as a MAC address or an IP address of a device on the network. */
function readAddress(text: string): { mac?: string; ip?: string } | null {
  const t = text.trim();
  if (/^[0-9a-f]{12}$/i.test(t) || /^([0-9a-f]{2}[:.-]){5}[0-9a-f]{2}$/i.test(t)) return { mac: t.replace(/[^0-9a-f]/gi, "").toUpperCase().match(/../g)!.join(":") };
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(t) && t.split(".").every((n) => Number(n) <= 255) && !t.startsWith("0.")) return { ip: t };
  return null;
}
/** A date input's value, for the end of that day here. */
const dateValue = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Everyone on a router now, from its network map. Nothing to pick from when the map is not there. */
function useSeen(ip: string, on: boolean): Seen[] {
  const [found, setFound] = useState<{ ip: string; list: Seen[] }>({ ip: "", list: [] });
  useEffect(() => {
    if (!on || !ip) return;
    let live = true;
    const load = async () => {
      try {
        const r = await fetch(`/api/routers/map?ip=${encodeURIComponent(ip)}`, { cache: "no-store", credentials: "same-origin" });
        if (!r.ok) return;
        type P = { mac: string; ip: string; user: string; device: string; known?: string };
        const m = (await r.json()) as Record<"ports" | "devices" | "shared", { people: P[]; waiting: P[] }[]> & { unplaced: P[] };
        if (!live) return;
        const all = [...[...m.ports, ...m.devices, ...m.shared].flatMap((x) => [...x.people, ...x.waiting]), ...m.unplaced];
        const list = [...new Map(all.filter((p) => p.mac).map((p) => [p.mac, { mac: p.mac, ip: p.ip, label: [p.device || "Unnamed device", p.user || p.known].filter(Boolean).join(" · ") }])).values()];
        setFound({ ip, list });
      } catch { /* they can still type the address */ }
    };
    void load();
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 15_000);
    return () => { live = false; window.clearInterval(id); };
  }, [ip, on]);
  return found.ip === ip ? found.list : [];
}

export default function IpBindingPage() {
  const { routers: all, showToast, logActivity } = useDashboard();
  const ready = useSyncReady();
  const [bindings, setBindings] = usePersistedState<IpBinding[]>("ipBindings", []);
  // Only a MikroTik has IP binding; other brands are signed in by their own controller.
  const routers = useMemo(() => all.filter((r) => r.provisioningToken && r.vendor !== "Cloud"), [all]);
  const nameOf = (ip: string) => all.find((r) => r.ip === ip)?.name ?? "Deleted router";
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [now] = useState(() => Date.now());
  const seen = useSeen(draft?.routerIp ?? "", !!draft);

  const q = query.trim().toLowerCase();
  const shown = bindings.filter((b) => (kind === "all" || b.type === kind) && (!q || `${b.name} ${b.mac ?? ""} ${b.ip ?? ""} ${b.note ?? ""} ${nameOf(b.routerIp)}`.toLowerCase().includes(q)));
  const set = (patch: Partial<Draft>) => { setError(""); setDraft((d) => (d ? { ...d, ...patch } : d)); };
  const open = (b?: IpBinding) => {
    setError("");
    setDraft(b
      ? { id: b.id, name: b.name, type: b.type, address: b.mac ?? b.ip ?? "", routerIp: b.routerIp, until: b.expiresAtMs ? dateValue(b.expiresAtMs) : "", note: b.note ?? "" }
      : { id: null, name: "", type: "bypassed", address: "", routerIp: routers.length === 1 ? routers[0].ip : "", until: "", note: "" });
  };

  function save() {
    if (!draft) return;
    const address = readAddress(draft.address);
    if (!draft.routerIp) return setError("Choose the router the device is on.");
    if (!address) return setError("Enter a MAC address like AA:BB:CC:DD:EE:FF, or an IP address like 10.5.50.20.");
    if (!draft.name.trim()) return setError("Give the device a name, so you know later whose it is.");
    const expiresAtMs = draft.until ? new Date(`${draft.until}T23:59:59`).getTime() : null;
    if (expiresAtMs && expiresAtMs < Date.now()) return setError("The end date has passed. Choose a later day, or leave it empty.");
    const same = bindings.find((b) => b.id !== draft.id && b.routerIp === draft.routerIp && (address.mac ? b.mac === address.mac : b.ip === address.ip));
    if (same) return setError(`That device is already in the list on this router: ${same.name}.`);
    const old = bindings.find((b) => b.id === draft.id);
    const at = Date.now();
    const row: IpBinding = {
      id: old?.id ?? `ipb-${at}-${Math.random().toString(36).slice(2, 6)}`, createdAtMs: old?.createdAtMs ?? at,
      name: draft.name.trim().slice(0, 60), type: draft.type, ...address, routerIp: draft.routerIp, note: draft.note.trim().slice(0, 200), expiresAtMs,
    };
    setBindings((list) => (old ? list.map((b) => (b.id === old.id ? row : b)) : [row, ...list]));
    logActivity("Router", `${row.name} (${row.mac ?? row.ip}) on ${nameOf(row.routerIp)}: ${KIND[row.type].label.toLowerCase()}.`);
    const online = all.find((r) => r.ip === row.routerIp)?.status !== "Offline";
    showToast(online ? `Saved. ${nameOf(row.routerIp)} applies it within seconds.` : `Saved. ${nameOf(row.routerIp)} is offline and gets it when it is back.`);
    setDraft(null);
  }

  async function remove(b: IpBinding) {
    const what = b.type === "bypassed" ? "It will have to sign in like everyone else." : "It will be able to reach the login page again.";
    if (!(await askConfirm(`Remove ${b.name}? ${what}`, "Remove"))) return;
    setBindings((list) => list.filter((x) => x.id !== b.id));
    logActivity("Router", `Removed the IP binding of ${b.name} (${b.mac ?? b.ip}) on ${nameOf(b.routerIp)}.`);
    showToast(`${b.name} removed.`);
    if (draft?.id === b.id) setDraft(null);
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          IP Binding
          <InfoTip label="About IP binding">
            Choose what happens to one device. No login needed: it goes online without a voucher, with no time, speed or data limit, and its use is not
            counted. Use it for your own things, like a printer, a TV or the office computer. Blocked: it gets no internet and no login page. A phone
            can change its MAC address in its Wi-Fi settings (private address), and is then a new device.
          </InfoTip>
        </h1>
        {routers.length > 0 && !draft && (
          <button type="button" data-testid="binding-add" onClick={() => open()} className="ml-auto inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover">
            <Plus size={16} /> Add device
          </button>
        )}
      </div>

      {draft && (
        <form data-testid="binding-form" onSubmit={(e) => { e.preventDefault(); save(); }} className="mb-5 rounded-2xl border border-line bg-surface p-5">
          <div className="mb-4 flex w-full gap-1 rounded-lg border border-line p-1 sm:w-max" role="group" aria-label="What happens to it">
            {(["bypassed", "blocked"] as const).map((k) => (
              <button key={k} type="button" data-testid={`binding-kind-${k}`} aria-pressed={draft.type === k} onClick={() => set({ type: k })} className={`inline-flex h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-semibold ${draft.type === k ? "bg-soft text-ink" : "text-muted hover:text-ink"}`}>
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${KIND[k].dot}`} /> {KIND[k].label}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-semibold text-ink">
              Router
              <select value={draft.routerIp} data-testid="binding-router" onChange={(e) => set({ routerIp: e.target.value })} className={`${field} mt-1.5 font-normal`}>
                <option value="">Choose a router</option>
                {routers.map((r) => <option key={r.ip} value={r.ip}>{r.name}</option>)}
              </select>
            </label>
            {seen.length > 0 && (
              <label className="text-sm font-semibold text-ink">
                On the network now
                <select
                  value={seen.some((s) => s.mac === draft.address) ? draft.address : ""}
                  data-testid="binding-seen"
                  onChange={(e) => { const s = seen.find((x) => x.mac === e.target.value); if (s) set({ address: s.mac, ...(draft.name ? {} : { name: s.label.split(" · ")[0].replace("Unnamed device", "") }) }); }}
                  className={`${field} mt-1.5 font-normal`}
                >
                  <option value="">Pick a device, or type it</option>
                  {seen.map((s) => <option key={s.mac} value={s.mac}>{s.label} ({s.mac})</option>)}
                </select>
              </label>
            )}
            <label className="text-sm font-semibold text-ink">
              MAC or IP address
              <input value={draft.address} data-testid="binding-address" onChange={(e) => set({ address: e.target.value })} placeholder="AA:BB:CC:DD:EE:FF" autoComplete="off" spellCheck={false} className={`${field} mt-1.5 font-mono font-normal`} />
            </label>
            <label className="text-sm font-semibold text-ink">
              Name
              <input value={draft.name} data-testid="binding-name" maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="Office printer" className={`${field} mt-1.5 font-normal`} />
            </label>
            <label className="text-sm font-semibold text-ink">
              Until <span className="font-normal text-faint">(empty: no end)</span>
              <input type="date" value={draft.until} data-testid="binding-until" min={dateValue(now)} onChange={(e) => set({ until: e.target.value })} className={`${field} mt-1.5 font-normal`} />
            </label>
            <label className="text-sm font-semibold text-ink">
              Note <span className="font-normal text-faint">(optional)</span>
              <input value={draft.note} maxLength={200} onChange={(e) => set({ note: e.target.value })} className={`${field} mt-1.5 font-normal`} />
            </label>
          </div>
          {error && <p role="alert" data-testid="binding-error" className="mt-3 text-sm font-semibold is-off">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="submit" data-testid="binding-save" className="h-11 rounded-lg bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover">Save</button>
            <button type="button" onClick={() => setDraft(null)} className="h-11 rounded-lg border border-line px-5 text-sm font-semibold text-ink-2 hover:bg-soft">Cancel</button>
          </div>
        </form>
      )}

      {!ready ? (
        <p className="py-16 text-center text-sm text-muted">Loading…</p>
      ) : routers.length === 0 && bindings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="binding-no-router">
          <p className="text-sm font-semibold text-ink">No MikroTik router yet</p>
          <Link href="/dashboards/configuration/routers" className="mt-1 inline-block text-xs font-semibold text-ink underline">Go to Routers</Link>
        </div>
      ) : bindings.length === 0 ? (
        !draft && <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center text-sm text-muted" data-testid="binding-empty">No device added yet. Everyone has to sign in with a voucher.</p>
      ) : (
        <article className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
            {(["all", "bypassed", "blocked"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`h-9 rounded-lg px-3 text-sm font-semibold ${kind === k ? "bg-soft text-ink" : "text-muted hover:text-ink"}`}>
                {k === "all" ? "All" : KIND[k].label} <span className="tabular-nums text-faint">{k === "all" ? bindings.length : bindings.filter((b) => b.type === k).length}</span>
              </button>
            ))}
            <label className="flex h-9 w-full items-center gap-2 rounded-lg border border-line px-2.5 text-sm sm:ml-auto sm:w-60">
              <Search size={14} className="shrink-0 text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, address or router" className="w-full min-w-0 bg-transparent outline-none placeholder:text-faint" />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm" data-testid="binding-table">
              <thead className="bg-soft-2 text-xs text-muted">
                <tr>{["Device", "What happens", "Address", "Router", "Until", ""].map((h) => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((b) => {
                  const ended = !!b.expiresAtMs && b.expiresAtMs <= now;
                  return (
                    <tr key={b.id} className="border-t border-line-soft">
                      <td className="px-5 py-3 font-semibold text-ink">{b.name}{b.note && <span className="block text-xs font-normal text-muted">{b.note}</span>}</td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-2 font-semibold text-ink">
                          <span className={`h-2.5 w-2.5 rounded-full ${ended ? "bg-slate-400" : KIND[b.type].dot}`} /> {ended ? "Ended" : KIND[b.type].label}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-ink-2">{b.mac ?? b.ip}</td>
                      <td className="px-5 py-3 text-ink-2">{nameOf(b.routerIp)}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-ink-2">{b.expiresAtMs ? day(b.expiresAtMs) : "No end"}</td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <button type="button" aria-label={`Edit ${b.name}`} onClick={() => open(b)} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 hover:bg-soft"><Pencil size={15} /></button>
                          <button type="button" aria-label={`Remove ${b.name}`} onClick={() => void remove(b)} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 hover:bg-soft"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-muted">Nothing matches.</td></tr>}
              </tbody>
            </table>
          </div>
        </article>
      )}
    </section>
  );
}
