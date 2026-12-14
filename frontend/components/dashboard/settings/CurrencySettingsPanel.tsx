"use client";

import { useState } from "react";
import { Globe2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import {
  CURRENCIES,
  currencyInfo,
  detectCurrency,
  isCurrencyCode,
  setCurrencySettings,
  useCurrencySettings,
} from "../shared/currency";

// Settings → Currency. The admin can pick the currency by hand ("manual" —
// it then stays put), or let it follow where they sign in from ("auto").
export function CurrencySettingsPanel() {
  const { showToast } = useDashboard();
  const settings = useCurrencySettings();
  const [checking, setChecking] = useState(false);
  const current = currencyInfo(settings.code);

  async function detectNow() {
    setChecking(true);
    const result = await detectCurrency();
    setChecking(false);
    if (result.source === "default") {
      showToast("Couldn't tell where you are — currency left as it is.");
      return;
    }
    setCurrencySettings({ code: result.code, mode: "auto" });
    showToast(`Currency set to ${currencyInfo(result.code).name} from your location.`);
  }

  return (
    <section
      data-testid="currency-settings"
      className="rounded-2xl border border-line bg-surface p-5 shadow-sm md:p-6"
    >
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <Globe2 size={18} /> Currency
        <InfoTip label="About currency">
          Every amount in HotspotPro (revenue, prices, wallets, printouts) uses this currency. Changing it only changes the label: amounts are not converted, so
          re-price your packages if you switch. &ldquo;Check my location&rdquo; looks up your internet address with an outside service; if that fails, your
          browser&apos;s time zone is used.
        </InfoTip>
      </h3>

      <div className="mt-4 grid gap-4">
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted">
            Currency
          </span>
          <select
            data-testid="currency-select"
            value={settings.code}
            onChange={(event) => {
              if (!isCurrencyCode(event.target.value)) return;
              setCurrencySettings({ code: event.target.value, mode: "manual" });
              showToast(`Currency set to ${currencyInfo(event.target.value).name}.`);
            }}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm outline-none focus:border-focus"
          >
            {CURRENCIES.map((entry) => (
              <option key={entry.code} value={entry.code}>
                {entry.symbol} — {entry.name} ({entry.code})
              </option>
            ))}
          </select>
        </label>

        <div>
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted">
            Choice
          </span>
          <label className="flex h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink-2">
            <input
              type="checkbox"
              data-testid="currency-auto"
              checked={settings.mode === "auto"}
              onChange={(event) =>
                setCurrencySettings({ code: settings.code, mode: event.target.checked ? "auto" : "manual" })
              }
              className="h-4 w-4 accent-focus"
            />
            Check my location when I sign in
          </label>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="currency-detect"
          onClick={detectNow}
          disabled={checking}
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-surface disabled:opacity-60"
        >
          {checking ? "Checking…" : "Use my current location"}
        </button>
        <span className="text-sm text-muted">
          Showing <strong className="text-ink">{current.symbol}</strong> ({current.name})
        </span>
      </div>

    </section>
  );
}
