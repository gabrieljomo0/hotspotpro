"use client";

// Settings -> Payments -> "Who gets paid".
// One account for every router (the main Hubtel account above), or each site or router paid into its own
// Hubtel account: useful when your sites belong to different clients who each want their own money.
// A router's own account wins over its site's; anything without its own account uses the main one.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { Plus, Trash2, Wallet } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { saveSetting } from "../shared/backgroundSave";
import { InfoTip } from "../shared/InfoTip";

type Account = { consumerKey: string; consumerSecret: string; collectionAccountNumber: string };
type Saved = { mode: "one" | "each"; sites: Record<string, Account>; routers: Record<string, Account> };
const EMPTY: Saved = { mode: "one", sites: {}, routers: {} };
const BLANK: Account = { consumerKey: "", consumerSecret: "", collectionAccountNumber: "" };

export function PaymentAccountsCard() {
  const { routers, businessLocations, showToast } = useDashboard();
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const [form, setForm] = useState<Saved>(EMPTY);
  const [addKey, setAddKey] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    fetch("/api/state/paymentAccounts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: Partial<Saved> } | null) => {
        if (stop || !doc?.value) return;
        const v: Saved = { mode: doc.value.mode === "each" ? "each" : "one", sites: doc.value.sites ?? {}, routers: doc.value.routers ?? {} };
        setSaved(v);
        setForm(v);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const split = (key: string) => [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)] as const;
  const rows = [
    ...Object.keys(form.sites).map((id) => ({ key: `site:${id}`, kind: "Site", name: businessLocations.find((s) => s.id === id)?.name ?? "Removed site" })),
    ...Object.keys(form.routers).map((ip) => ({ key: `router:${ip}`, kind: "Router", name: routers.find((r) => r.ip === ip)?.name ?? ip })),
  ];
  const options = [
    ...businessLocations.filter((s) => !(s.id in form.sites)).map((s) => ({ key: `site:${s.id}`, label: `Site · ${s.name} (all its routers)` })),
    ...routers.filter((r) => !(r.ip in form.routers)).map((r) => ({ key: `router:${r.ip}`, label: `Router · ${r.name}` })),
  ];

  function get(key: string): Account {
    const [kind, id] = split(key);
    return (kind === "site" ? form.sites[id] : form.routers[id]) ?? BLANK;
  }
  function put(key: string, next: Account | null) {
    const [kind, id] = split(key);
    setForm((f) => {
      const group = { ...(kind === "site" ? f.sites : f.routers) };
      if (next) group[id] = next;
      else delete group[id];
      return kind === "site" ? { ...f, sites: group } : { ...f, routers: group };
    });
  }

  function save() {
    const incomplete = rows.filter((r) => {
      const a = get(r.key);
      return !a.consumerKey.trim() || !a.consumerSecret.trim() || !a.collectionAccountNumber.trim();
    });
    if (form.mode === "each" && incomplete.length) return setError(`Fill in all three Hubtel details for: ${incomplete.map((r) => r.name).join(", ")}.`);
    setError("");
    const trim = (m: Record<string, Account>) =>
      Object.fromEntries(Object.entries(m).map(([k, a]) => [k, { consumerKey: a.consumerKey.trim(), consumerSecret: a.consumerSecret.trim(), collectionAccountNumber: a.collectionAccountNumber.trim() }]));
    const value: Saved = { mode: form.mode, sites: trim(form.sites), routers: trim(form.routers) };
    const before = saved;
    setSaved(value);
    setForm(value);
    void saveSetting("paymentAccounts", value).then((ok) => {
      if (!ok) {
        setSaved(before);
        setError("Could not save. Try again.");
        return showToast("Who gets paid was NOT saved. Try again.");
      }
      showToast(value.mode === "each" ? "Saved. Each site or router with its own account is paid into it." : "Saved. Every router is paid into the main account.");
    });
  }

  const input = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm";

  return (
    <article className="mt-6 rounded-2xl border border-line bg-surface p-6 md:p-8" data-testid="payment-accounts">
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <Wallet size={18} /> Who gets paid
        <InfoTip label="About who gets paid">
          If your sites or routers belong to different clients, each can have their own Hubtel account, so customers&apos; payments go straight into that
          client&apos;s account. A router&apos;s own account comes first, then its site&apos;s. Anything without its own account is paid into the main account above.
        </InfoTip>
      </h3>

      <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Who gets paid">
        {([
          ["one", "One account for all routers", "Every payment goes into the main account above."],
          ["each", "Each site or router can have its own", "Give a site or router its own Hubtel account. The rest use the main one."],
        ] as const).map(([mode, title, text]) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={form.mode === mode}
            data-testid={`pay-mode-${mode}`}
            onClick={() => setForm({ ...form, mode })}
            className={`rounded-xl border p-4 text-left ${form.mode === mode ? "border-focus ring-1 ring-focus" : "border-line hover:bg-soft"}`}
          >
            <p className="text-sm font-bold text-ink">{title}</p>
            <p className="mt-0.5 text-xs text-muted">{text}</p>
          </button>
        ))}
      </div>

      {form.mode === "each" && (
        <div className="mt-5 space-y-3">
          {rows.length === 0 && <p className="text-sm text-muted">No site or router has its own account yet. Add one below.</p>}
          {rows.map((row) => {
            const a = get(row.key);
            return (
              <div key={row.key} className="rounded-xl border border-line-soft bg-soft p-4" data-testid="pay-account-row">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">
                    <span className="text-xs font-semibold text-muted">{row.kind} · </span>
                    {row.name}
                  </p>
                  <button type="button" aria-label={`Remove ${row.name}`} onClick={() => confirmThen(`Remove the payment account of ${row.name}? Once you save, its money goes into the main account.`, "Remove", () => put(row.key, null))} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink">
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-xs font-semibold text-ink-2">
                    Hubtel API Key
                    <input value={a.consumerKey} onChange={(e) => put(row.key, { ...a, consumerKey: e.target.value })} autoComplete="off" className={`mt-1 ${input}`} />
                  </label>
                  <label className="block text-xs font-semibold text-ink-2">
                    Hubtel API Secret
                    <PasswordInput value={a.consumerSecret} onChange={(e) => put(row.key, { ...a, consumerSecret: e.target.value })} autoComplete="new-password" className={`mt-1 ${input}`} />
                  </label>
                  <label className="block text-xs font-semibold text-ink-2">
                    Collection Account Number
                    <input value={a.collectionAccountNumber} onChange={(e) => put(row.key, { ...a, collectionAccountNumber: e.target.value })} autoComplete="off" className={`mt-1 ${input}`} />
                  </label>
                </div>
              </div>
            );
          })}

          {options.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select value={addKey} onChange={(e) => setAddKey(e.target.value)} aria-label="Site or router" className="h-10 rounded-lg border border-line-strong bg-surface px-2 text-sm">
                <option value="">Choose a site or router…</option>
                {options.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="pay-account-add"
                disabled={!addKey}
                onClick={() => {
                  put(addKey, { ...BLANK });
                  setAddKey("");
                }}
                className="inline-flex h-10 items-center gap-1 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink disabled:opacity-40"
              >
                <Plus size={15} /> Add its own account
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" disabled={!dirty} onClick={() => setForm(saved)} className="rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" data-testid="pay-accounts-save" disabled={!dirty} onClick={save} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          Save
        </button>
      </div>
    </article>
  );
}
