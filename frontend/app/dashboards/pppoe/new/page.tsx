"use client";

// PPPoE → Add customer: who they are, their plan and router, how they connect (PPPoE, the hotspot
// login page, or both), their login, and whether they paid now.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { queueRouterAction } from "@/components/dashboard/context/queueRouterAction";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { isLoginDevice } from "@/components/dashboard/routers/deviceBrands";
import { PaymentFields } from "@/components/dashboard/pppoe/PppoeParts";
import {
  addPeriods,
  cleanCredential,
  CONNECT_BY_LABEL,
  dateText,
  newHotspotCode,
  newPassword,
  periodLabel,
  priceNumber,
  suggestUsername,
  type PppoeConnectBy,
  type PppoePayment,
} from "@/components/dashboard/pppoe/pppoe";

const input = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus";
const CONNECT_HELP: Record<PppoeConnectBy, string> = {
  pppoe: "Their router or ONU dials in with the username and password. No login page.",
  hotspot: "They sign in on the Wi-Fi login page with their code, like a voucher that renews with each payment.",
  both: "Wired PPPoE at home, and the same plan on the hotspot Wi-Fi with their code.",
};

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export default function NewPppoeCustomerPage() {
  const { packages, routers: allRouters, pppoeCustomers, vouchers, addPppoeCustomer, updateRouterDetails, showToast } = useDashboard();
  const navigate = useRouter();

  const routers = allRouters.filter((r) => !isLoginDevice(r)); // PPPoE runs on a MikroTik
  const pppoePackages = packages.filter((p) => p.pppoeEnabled);
  const planChoices = pppoePackages.length > 0 ? pppoePackages : packages;
  const takenNames = new Set(pppoeCustomers.map((c) => c.username.toLowerCase()));

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [packageIdPicked, setPackageId] = useState("");
  const [routerIpPicked, setRouterIp] = useState("");
  // Saved data loads after the first render: fall back to the first plan / a PPPoE router until one is picked.
  const packageId = planChoices.some((p) => p.id === packageIdPicked) ? packageIdPicked : (planChoices[0]?.id ?? "");
  const routerIp = routers.some((r) => r.ip === routerIpPicked) ? routerIpPicked : ((routers.find((r) => r.pppoeEnabled) ?? routers[0])?.ip ?? "");
  const [connectBy, setConnectBy] = useState<PppoeConnectBy>("pppoe");
  const [username, setUsername] = useState("");
  const [userEdited, setUserEdited] = useState(false);
  const [password, setPassword] = useState(newPassword);
  const [hotspotCode, setHotspotCode] = useState(newHotspotCode);
  const [paidNow, setPaidNow] = useState(true);
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);

  const pkg = packages.find((p) => p.id === packageId);
  const price = priceNumber(pkg?.price);
  const [payPicked, setPay] = useState({ periods: 1, amount: "", method: "Cash" as PppoePayment["method"], note: "" });
  const pay = payPicked.amount === "" && price ? { ...payPicked, amount: String(price * payPicked.periods) } : payPicked;
  const router = routers.find((r) => r.ip === routerIp);
  const shownUser = userEdited ? username : suggestUsername(name, takenNames);

  const errors: string[] = [];
  if (!name.trim()) errors.push("Enter the customer's name.");
  if (!pkg) errors.push("Pick a plan.");
  if (!router) errors.push("Pick the router they connect to.");
  if (cleanCredential(shownUser).length < 3) errors.push("The username needs at least 3 letters or numbers.");
  if (takenNames.has(shownUser.toLowerCase())) errors.push("Another customer already has this username.");
  if (cleanCredential(password, 64).length < 4) errors.push("The password needs at least 4 characters.");
  if (connectBy !== "pppoe") {
    const code = hotspotCode.toLowerCase();
    if (cleanCredential(hotspotCode).length < 4) errors.push("The hotspot code needs at least 4 characters.");
    else if (pppoeCustomers.some((c) => c.hotspotCode.toLowerCase() === code) || vouchers.some((v) => v.code.toLowerCase() === code))
      errors.push("That hotspot code is already used by a voucher or another customer.");
  }
  if (paidNow && !(Number(pay.amount) >= 0 && pay.amount !== "")) errors.push("Enter the amount paid.");

  // eslint-disable-next-line react-hooks/purity -- preview of the paid-up date
  const now = Date.now();
  const needsPppoe = connectBy !== "hotspot" && router && !router.pppoeEnabled;

  function save() {
    setTried(true);
    if (errors.length || saved) return;
    setSaved(true);
    const customer = addPppoeCustomer({
      name: name.trim(),
      phone: phone.trim() || undefined,
      location: location.trim() || undefined,
      username: cleanCredential(shownUser),
      password: cleanCredential(password, 64),
      packageId,
      routerIp,
      connectBy,
      hotspotCode: cleanCredential(hotspotCode).toUpperCase(),
      notes: notes.trim() || undefined,
      firstPayment: paidNow ? { periods: pay.periods, amount: Number(pay.amount), method: pay.method, note: pay.note || undefined } : undefined,
    });
    navigate.push(`/dashboards/pppoe/${customer.id}`);
  }

  return (
    <section className="mx-auto w-full max-w-3xl" data-testid="pppoe-new-page">
      <h1 className="mb-5 text-3xl font-black tracking-tight text-ink">Add PPPoE customer</h1>

      <div className="space-y-4">
        <article className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-sm font-bold text-ink">Customer</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name *">
              <input data-testid="ppp-name" value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} className={input} />
            </Field>
            <Field label="Phone">
              <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9+ ]/g, "").slice(0, 20))} inputMode="tel" className={input} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Location / address">
                <input value={location} onChange={(e) => setLocation(e.target.value.slice(0, 120))} placeholder="e.g. House 12, Adenta" className={input} />
              </Field>
            </div>
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-sm font-bold text-ink">Plan and router</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Plan *"
              hint={pppoePackages.length === 0 ? "No package has PPPoE switched on yet, so all packages are shown." : undefined}
            >
              <select
                data-testid="ppp-plan"
                value={packageId}
                onChange={(e) => {
                  setPackageId(e.target.value);
                  const p = packages.find((x) => x.id === e.target.value);
                  const pr = priceNumber(p?.price);
                  setPay((cur) => ({ ...cur, amount: pr ? String(pr * cur.periods) : cur.amount }));
                }}
                className={input}
              >
                {planChoices.length === 0 && <option value="">No packages yet</option>}
                {planChoices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {localizeAmountString(p.price)} / {periodLabel(p)} · {p.downloadMbps}/{p.uploadMbps} Mbps
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Router *">
              <select data-testid="ppp-router" value={routerIp} onChange={(e) => setRouterIp(e.target.value)} className={input}>
                {routers.length === 0 && <option value="">No routers yet</option>}
                {routers.map((r) => (
                  <option key={r.ip} value={r.ip}>
                    {r.name.split(" (")[0]} {r.pppoeEnabled ? "· PPPoE on" : "· PPPoE off"}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {planChoices.length === 0 && (
            <p className="mt-2 text-xs text-muted">
              <Link href="/dashboards/packages/create" className="font-semibold text-ink underline">
                Create a package
              </Link>{" "}
              first (turn on PPPoE under Advanced features).
            </p>
          )}

          <p className="mb-2 mt-4 text-xs font-semibold text-ink-2">How they connect</p>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
            {(Object.keys(CONNECT_BY_LABEL) as PppoeConnectBy[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={connectBy === k}
                data-testid={`ppp-connect-${k}`}
                onClick={() => setConnectBy(k)}
                className={`rounded-xl border px-3 py-2.5 text-left ${connectBy === k ? "border-ink bg-soft" : "border-line hover:border-line-strong"}`}
              >
                <span className="block text-sm font-bold text-ink">{CONNECT_BY_LABEL[k]}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted">{CONNECT_HELP[k]}</span>
              </button>
            ))}
          </div>

          {needsPppoe && (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900" data-testid="ppp-router-off">
              <AlertTriangle size={16} className="shrink-0" />
              <span className="min-w-0 flex-1">PPPoE is off on {router?.name.split(" (")[0]}. Turn it on so the router can take PPPoE logins.</span>
              <button
                type="button"
                onClick={() => {
                  updateRouterDetails(router.ip, { pppoeEnabled: true });
                  queueRouterAction(router.ip, "update-script");
                  showToast(`PPPoE turned on for ${router.name.split(" (")[0]}. The router sets it up at its next check-in.`);
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover"
              >
                Turn on PPPoE
              </button>
            </div>
          )}
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-sm font-bold text-ink">Login</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {connectBy !== "hotspot" && (
              <>
                <Field label="PPPoE username *" hint="Typed into their router or ONU.">
                  <input
                    data-testid="ppp-username"
                    value={shownUser}
                    onChange={(e) => {
                      setUserEdited(true);
                      setUsername(cleanCredential(e.target.value));
                    }}
                    className={`${input} font-mono`}
                  />
                </Field>
              </>
            )}
            {(
              <>
                <Field label={connectBy === "hotspot" ? "Password *" : "PPPoE password *"} hint={connectBy !== "pppoe" ? "Also the hotspot password when the login page asks for one." : undefined}>
                  <div className="flex gap-2">
                    <input
                      data-testid="ppp-password"
                      value={password}
                      onChange={(e) => setPassword(cleanCredential(e.target.value, 64))}
                      className={`${input} font-mono`}
                    />
                    <button type="button" aria-label="New password" onClick={() => setPassword(newPassword())} className="rounded-lg border border-line-strong px-2.5 text-ink-2 hover:bg-soft">
                      <RefreshCw size={14} />
                    </button>
                  </div>
                </Field>
              </>
            )}
            {connectBy !== "pppoe" && (
              <Field label="Hotspot login code *" hint="Typed on the Wi-Fi login page, like a voucher code.">
                <div className="flex gap-2">
                  <input
                    data-testid="ppp-code"
                    value={hotspotCode}
                    onChange={(e) => setHotspotCode(cleanCredential(e.target.value).toUpperCase())}
                    className={`${input} font-mono`}
                  />
                  <button type="button" aria-label="New code" onClick={() => setHotspotCode(newHotspotCode())} className="rounded-lg border border-line-strong px-2.5 text-ink-2 hover:bg-soft">
                    <RefreshCw size={14} />
                  </button>
                </div>
              </Field>
            )}
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold text-ink">First payment</h2>
            <div className="ml-auto inline-flex rounded-lg border border-line p-0.5 text-xs font-semibold" role="radiogroup">
              {[
                { on: true, label: "Paid now" },
                { on: false, label: "Not paid yet" },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  role="radio"
                  aria-checked={paidNow === o.on}
                  data-testid={o.on ? "ppp-paid-now" : "ppp-not-paid"}
                  onClick={() => setPaidNow(o.on)}
                  className={`rounded-md px-3 py-1 ${paidNow === o.on ? "bg-primary text-on-primary" : "text-ink-2"}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          {paidNow ? (
            <>
              <PaymentFields pkgPrice={price} period={periodLabel(pkg)} value={pay} onChange={setPay} />
              <p className="mt-3 text-sm text-ink-2">
                Paid up until <b className="text-ink">{dateText(addPeriods(pkg, now, pay.periods))}</b>.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">The account goes on the router but stays off until you record the first payment.</p>
          )}
          <div className="mt-3">
            <Field label="Notes (optional)">
              <input value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 200))} placeholder="e.g. ONU serial, installer" className={input} />
            </Field>
          </div>
        </article>

        {tried && !saved && errors.length > 0 && (
          <ul className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" data-testid="ppp-errors">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <div className="flex justify-end gap-2 pb-6">
          <Link href="/dashboards/pppoe" className="rounded-xl border border-line-strong px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft">
            Cancel
          </Link>
          <button
            type="button"
            data-testid="ppp-save"
            onClick={save}
            disabled={saved}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            Add customer
          </button>
        </div>
      </div>
    </section>
  );
}
