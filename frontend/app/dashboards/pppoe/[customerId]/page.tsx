"use client";

// One PPPoE customer: status, paid-up date, plan, router, login details, payments, and the
// actions (record payment, suspend, change plan, new password, delete).

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { Banknote, Copy, Eye, EyeOff, Pause, Pencil, Play, RefreshCw, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { sym } from "@/components/dashboard/shared/currency";
import { isLoginDevice } from "@/components/dashboard/routers/deviceBrands";
import { RecordPaymentModal, StatePill } from "@/components/dashboard/pppoe/PppoeParts";
import {
  cleanCredential,
  CONNECT_BY_LABEL,
  customerState,
  dateText,
  dueText,
  newHotspotCode,
  newPassword,
  periodLabel,
  type PppoeConnectBy,
} from "@/components/dashboard/pppoe/pppoe";

const box = "rounded-2xl border border-line bg-surface";
const select = "h-9 w-full rounded-lg border border-line-strong bg-surface px-2 text-sm outline-none focus:border-focus";

function CopyButton({ text, label }: { text: string; label: string }) {
  const { showToast } = useDashboard();
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        showToast(`${label} copied.`);
      }}
      className="rounded-md p-1.5 text-ink-2 hover:bg-soft"
    >
      <Copy size={14} />
    </button>
  );
}

export default function PppoeCustomerPage({ params }: { params: Promise<{ customerId: string }> }) {
  const { customerId } = use(params);
  const { pppoeCustomers, packages, routers, vouchers, storeReady, updatePppoeCustomer, removePppoePayment, deletePppoeCustomer, showToast } =
    useDashboard();
  const navigate = useRouter();
  const [paying, setPaying] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", location: "", notes: "" });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const c = pppoeCustomers.find((x) => x.id === customerId);
  // eslint-disable-next-line react-hooks/purity -- paid-up state is read against the time of this render
  const now = Date.now();

  if (!c) {
    return (
      <section className="w-full">
        <p className="mt-10 text-center text-sm text-muted">{storeReady ? "This customer was not found." : "Loading…"}</p>
      </section>
    );
  }

  const pkg = packages.find((p) => p.id === c.packageId);
  const router = routers.find((r) => r.ip === c.routerIp);
  const online = (router?.pppOnline ?? []).some((u) => u.toLowerCase() === c.username.toLowerCase());
  const state = customerState(c, online, now);
  const pppoePackages = packages.filter((p) => p.pppoeEnabled || p.id === c.packageId);
  const totalPaid = c.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  return (
    <section className="w-full" data-testid="pppoe-customer-page">

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3 text-3xl font-black tracking-tight text-ink">
            {c.name}
            <StatePill state={state} />
          </h1>
          <p className="mt-1 text-sm text-muted">
            {[c.phone, c.location, `Customer since ${dateText(c.createdAtMs)}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="ppp-detail-pay"
            onClick={() => setPaying(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Banknote size={16} /> Record payment
          </button>
          <button
            type="button"
            data-testid="ppp-suspend"
            onClick={async () => {
              if (!c.suspended && !(await askConfirm(`Suspend ${c.name}? Their internet goes off until you resume it.`, "Suspend"))) return;
              updatePppoeCustomer(c.id, { suspended: !c.suspended });
              showToast(c.suspended ? `${c.name} switched back on.` : `${c.name} suspended. The line goes off at the router's next check-in.`);
            }}
            className={`inline-flex items-center gap-2 rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold hover:bg-soft ${c.suspended ? "tone-green" : "tone-red"}`}
          >
            {c.suspended ? <Play size={15} /> : <Pause size={15} />}
            {c.suspended ? "Resume" : "Suspend"}
          </button>
        </div>
      </div>

      {state === "cut-off" && (
        <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Not paid: the paid-up date passed {dueText(c.dueAtMs, now).replace("ended ", "")}, so the line is off on the router. Record a payment to switch it back on.
        </p>
      )}

      {/* Key facts in one row */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`${box} p-4`}>
          <p className="text-xs font-semibold text-muted">Paid until</p>
          <p className="mt-1 text-lg font-black text-ink" data-testid="ppp-due">
            {dateText(c.dueAtMs)}
          </p>
          <p className={`text-xs ${c.dueAtMs <= now ? "text-red-600" : "text-muted"}`}>{dueText(c.dueAtMs, now)}</p>
        </div>
        <div className={`${box} p-4`}>
          <p className="mb-1 text-xs font-semibold text-muted">Plan</p>
          <select
            aria-label="Plan"
            value={c.packageId}
            onChange={(e) => {
              updatePppoeCustomer(c.id, { packageId: e.target.value });
              showToast("Plan changed. The new speed applies at the router's next check-in.");
            }}
            className={select}
          >
            {pppoePackages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.downloadMbps}/{p.uploadMbps} Mbps
              </option>
            ))}
            {!pkg && <option value={c.packageId}>Plan deleted</option>}
          </select>
          {pkg && (
            <p className="mt-1 text-xs text-muted">
              {sym()} {pkg.price.replace(/[^\d.,]/g, "")} per {periodLabel(pkg)}
            </p>
          )}
        </div>
        <div className={`${box} p-4`}>
          <p className="mb-1 text-xs font-semibold text-muted">Router</p>
          <select
            aria-label="Router"
            value={c.routerIp}
            onChange={(e) => {
              updatePppoeCustomer(c.id, { routerIp: e.target.value });
              showToast("Router changed. The account moves at the next check-in of both routers.");
            }}
            className={select}
          >
            {routers.filter((r) => !isLoginDevice(r) || r.ip === c.routerIp).map((r) => (
              <option key={r.ip} value={r.ip}>
                {r.name.split(" (")[0]}
              </option>
            ))}
            {!router && <option value={c.routerIp}>Router deleted</option>}
          </select>
          {router && (
            <Link href={`/dashboards/configuration/routers/${router.ip}`} className="mt-1 inline-block text-xs font-semibold text-ink-2 hover:underline">
              {router.status} · open router
            </Link>
          )}
        </div>
        <div className={`${box} p-4`}>
          <p className="mb-1 text-xs font-semibold text-muted">Connects by</p>
          <select
            aria-label="Connects by"
            data-testid="ppp-connect-select"
            value={c.connectBy}
            onChange={(e) => {
              const connectBy = e.target.value as PppoeConnectBy;
              updatePppoeCustomer(c.id, { connectBy, hotspotCode: c.hotspotCode || newHotspotCode() });
            }}
            className={select}
          >
            {(Object.keys(CONNECT_BY_LABEL) as PppoeConnectBy[]).map((k) => (
              <option key={k} value={k}>
                {CONNECT_BY_LABEL[k]}
              </option>
            ))}
          </select>
          {router && c.connectBy !== "hotspot" && !router.pppoeEnabled && (
            <p className="mt-1 text-xs text-amber-700">PPPoE is off on this router. Turn it on under Settings.</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {/* Login details */}
        <article className={`${box} p-5`} data-testid="ppp-login">
          <h2 className="mb-3 text-sm font-bold text-ink">Login details</h2>
          <dl className="space-y-3 text-sm">
            {c.connectBy !== "hotspot" && (
              <>
                <div className="flex items-center gap-2">
                  <dt className="w-28 shrink-0 text-xs font-semibold text-muted">PPPoE username</dt>
                  <dd className="min-w-0 flex-1 truncate font-mono text-ink">{c.username}</dd>
                  <CopyButton text={c.username} label="Username" />
                </div>
              </>
            )}
            {(
              <>
                <div className="flex items-center gap-2">
                  <dt className="w-28 shrink-0 text-xs font-semibold text-muted">{c.connectBy === "pppoe" ? "PPPoE password" : "Password"}</dt>
                  <dd className="min-w-0 flex-1 truncate font-mono text-ink" data-testid="ppp-password-shown">
                    {showPass ? c.password : "••••••••"}
                  </dd>
                  <button type="button" aria-label={showPass ? "Hide password" : "Show password"} onClick={() => setShowPass(!showPass)} className="rounded-md p-1.5 text-ink-2 hover:bg-soft">
                    {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <CopyButton text={c.password} label="Password" />
                  <button
                    type="button"
                    aria-label="New password"
                    title="New password"
                    onClick={() => {
                      updatePppoeCustomer(c.id, { password: newPassword() });
                      setShowPass(true);
                      showToast("New password made. Put it on the customer's router; the old one stops at the next check-in.");
                    }}
                    className="rounded-md p-1.5 text-ink-2 hover:bg-soft"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
              </>
            )}
            {c.connectBy !== "pppoe" && (
              <div className="flex items-center gap-2">
                <dt className="w-28 shrink-0 text-xs font-semibold text-muted">Hotspot code</dt>
                <dd className="min-w-0 flex-1 truncate font-mono text-ink" data-testid="ppp-code-shown">
                  {c.hotspotCode}
                </dd>
                <CopyButton text={c.hotspotCode} label="Hotspot code" />
                <button
                  type="button"
                  aria-label="New hotspot code"
                  title="New code"
                  onClick={() => {
                    let code = newHotspotCode();
                    while (vouchers.some((v) => v.code.toUpperCase() === code)) code = newHotspotCode();
                    updatePppoeCustomer(c.id, { hotspotCode: cleanCredential(code) });
                    showToast("New hotspot code made. The old one stops at the next check-in.");
                  }}
                  className="rounded-md p-1.5 text-ink-2 hover:bg-soft"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            )}
          </dl>
          <p className="mt-4 rounded-lg bg-soft px-3 py-2 text-xs leading-relaxed text-ink-2">
            {c.connectBy === "hotspot"
              ? "On the Wi-Fi login page, the customer types the hotspot code (and the password, if the page asks for one)."
              : c.connectBy === "both"
                ? "Wired: set their router or ONU to PPPoE with the username and password. On the hotspot Wi-Fi: type the hotspot code on the login page (and the password, if the page asks for one)."
                : "On the customer's router or ONU, set the internet (WAN) type to PPPoE and enter this username and password."}
          </p>
        </article>

        {/* Payments */}
        <article className={box} data-testid="ppp-payments">
          <header className="flex items-center gap-2 border-b border-line px-5 py-3">
            <h2 className="text-sm font-bold text-ink">Payments</h2>
            <span className="rounded-full bg-soft px-2 text-xs font-semibold tabular-nums text-ink-2">{c.payments.length}</span>
            <span className="ml-auto text-xs text-muted">
              Total <b className="text-ink">{sym()} {totalPaid.toLocaleString()}</b>
            </span>
          </header>
          {c.payments.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No payments yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {c.payments.map((p, i) => (
                <li key={p.id} data-testid="ppp-payment-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-[110px_minmax(0,1fr)_110px_auto]">
                  <span className="text-xs text-muted">{dateText(p.atMs)}</span>
                  <span className="min-w-0 truncate">
                    <b className="tabular-nums text-ink">
                      {sym()} {Number(p.amount).toLocaleString()}
                    </b>{" "}
                    <span className="text-xs text-muted">
                      · {p.periods} × {periodLabel(pkg)} · {p.method}
                      {p.note ? ` · ${p.note}` : ""}
                    </span>
                  </span>
                  <span className="text-xs text-ink-2">to {dateText(p.untilMs)}</span>
                  {i === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        removePppoePayment(c.id, p.id);
                        showToast("Payment removed. The paid-up date went back.");
                      }}
                      className="justify-self-end text-xs font-semibold text-ink-2 hover:text-red-600 hover:underline"
                    >
                      Undo
                    </button>
                  ) : (
                    <span />
                  )}
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      {/* Details + delete */}
      <article className={`${box} mt-4 p-5`}>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-sm font-bold text-ink">Details</h2>
          {!editing && (
            <button
              type="button"
              onClick={() => {
                setDraft({ name: c.name, phone: c.phone ?? "", location: c.location ?? "", notes: c.notes ?? "" });
                setEditing(true);
              }}
              className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:underline"
            >
              <Pencil size={13} /> Edit
            </button>
          )}
        </div>
        {editing ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["name", "Full name"],
                ["phone", "Phone"],
                ["location", "Location / address"],
                ["notes", "Notes"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">{label}</span>
                <input
                  value={draft[k]}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value.slice(0, k === "notes" ? 200 : 120) })}
                  className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
            ))}
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="button"
                disabled={!draft.name.trim()}
                onClick={() => {
                  updatePppoeCustomer(c.id, {
                    name: draft.name.trim(),
                    phone: draft.phone.trim() || undefined,
                    location: draft.location.trim() || undefined,
                    notes: draft.notes.trim() || undefined,
                  });
                  setEditing(false);
                }}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
              >
                Save
              </button>
              <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {[
              ["Phone", c.phone],
              ["Location", c.location],
              ["Notes", c.notes],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt className="w-20 shrink-0 text-xs font-semibold text-muted">{k}</dt>
                <dd className="min-w-0 text-ink">{v || <span className="text-faint">—</span>}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line-soft pt-4">
          {confirmDelete ? (
            <>
              <span className="text-sm text-ink-2">Delete {c.name}? Their account is removed from the router and their payment history is lost.</span>
              <button
                type="button"
                data-testid="ppp-delete-yes"
                onClick={() => {
                  deletePppoeCustomer(c.id);
                  navigate.push("/dashboards/pppoe");
                }}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
              >
                Delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="text-xs font-semibold text-ink-2 hover:underline">
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid="ppp-delete"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:underline"
            >
              <Trash2 size={14} /> Delete customer
            </button>
          )}
        </div>
      </article>

      {paying && <RecordPaymentModal customer={c} onClose={() => setPaying(false)} />}
    </section>
  );
}
