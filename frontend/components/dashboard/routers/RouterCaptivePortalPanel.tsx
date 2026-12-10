"use client";

// Captive portal / hotspot settings for one router. Apply & Save only appear
// after the owner changes something; they disappear once settings are pushed.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { Crown } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import type { CaptivePortalConfig } from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { masterIsOn } from "./masterPortal";
import { DirtyApplyBar } from "../shared/DirtyApplyBar";
import { queueRouterAction } from "../context/queueRouterAction";

import { LivePreview } from "./captive-portal/LivePreview";
import { NetworkTab } from "./captive-portal/NetworkTab";
import { TemplateTab } from "./captive-portal/TemplateTab";
import { DesignTab } from "./captive-portal/DesignTab";
import { CustomerExperienceTab } from "./captive-portal/CustomerExperienceTab";
import { AdsFreeTrialTab } from "./captive-portal/AdsFreeTrialTab";
import { CleanupTab } from "./captive-portal/CleanupTab";

type SubTab = "Network" | "Template" | "Design" | "Customer Experience" | "Ads & Free Trial" | "Clean-up";
const HOTSPOT_SUB_TABS: SubTab[] = ["Network", "Clean-up"];
const PORTAL_SUB_TABS: SubTab[] = ["Template", "Design", "Customer Experience", "Ads & Free Trial"];

function sameConfig(a: CaptivePortalConfig, b: CaptivePortalConfig) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function RouterCaptivePortalPanel({
  router,
  section,
}: {
  router: RouterInfo;
  section: "hotspot" | "portal";
}) {
  const SUB_TABS = section === "hotspot" ? HOTSPOT_SUB_TABS : PORTAL_SUB_TABS;
  const {
    getCaptivePortalConfigForSite,
    updateCaptivePortalConfigForSite,
    businessLocations,
    masterPortal,
    showToast,
    startRouterTask,
  } = useDashboard();
  const locked = masterIsOn(masterPortal, section);

  const selectedSiteId = router.siteId ?? router.ip;
  const [subTab, setSubTab] = useState<SubTab>(SUB_TABS[0]);
  const [saved, setSaved] = useState<CaptivePortalConfig>(() => getCaptivePortalConfigForSite(selectedSiteId));
  const [form, setForm] = useState<CaptivePortalConfig>(saved);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    const next = getCaptivePortalConfigForSite(selectedSiteId);
    setSaved(next);
    setForm(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSiteId, masterPortal]);

  const dirty = useMemo(() => !sameConfig(form, saved), [form, saved]);

  function set<K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleImageUpload(
    event: ChangeEvent<HTMLInputElement>,
    field: "logoImageDataUrl" | "backgroundImageDataUrl",
  ) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        set(field, reader.result);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  async function applyAndSave() {
    if (locked || !dirty) return;
    setApplying(true);
    try {
      updateCaptivePortalConfigForSite(selectedSiteId, form);
      // One force job: portal + WiFi bridge + packages + vouchers onto this router.
      startRouterTask("push-to-router", router.ip);
      setSaved(form);
      showToast("Settings saved. Packages, vouchers, and captive portal are being pushed to this router.");
    } finally {
      setApplying(false);
    }
  }

  const businessName = businessLocations.find((s) => s.id === router.siteId)?.name ?? router.name.split(" (")[0];

  return (
    <div className="space-y-5">
      <details className="text-sm text-muted">
        <summary className="cursor-pointer select-none font-semibold text-ink-2">About this page (click to show)</summary>
        <p className="mt-1">
          {section === "hotspot"
            ? "Configure the network and clean-up for"
            : "Design and customize the customer login page for"}{" "}
          <strong data-testid="portal-scope-name" className="text-ink">{businessName}</strong>.
          {section === "portal" ? "The preview on the right updates live as you make changes. " : ""}Save and Cancel appear only after you change something.
        </p>
      </details>

      {locked && subTab !== "Clean-up" && (
        <div data-testid="master-lock-banner" className="flex items-start gap-3 rounded-xl border border-focus bg-surface p-4">
          <Crown size={18} className="mt-0.5 shrink-0 text-ink" />
          <div className="text-sm text-ink-2">
            <p className="flex items-center gap-1.5 font-bold text-ink">
              Controlled by your Master {section === "hotspot" ? "Hotspot" : "Captive Portal"} Settings
              <InfoTip>
                These values come from Settings → {section === "hotspot" ? "Hotspot" : "Captive Portal"} and apply to every router, so they can&apos;t be edited here.
                This router&apos;s own settings are kept and come back when the master is switched off.
              </InfoTip>
            </p>
            <Link href={`/dashboards/settings/${section === "hotspot" ? "hotspot" : "captive-portal"}`} className="mt-1 inline-block font-bold text-ink hover:underline">
              Open master settings
            </Link>
          </div>
        </div>
      )}

      {section === "portal" && (
        <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="mb-4 flex items-center gap-1.5 text-base font-bold text-ink">
            Login
            <InfoTip>Choose what a customer types on the WiFi page. Apply to send the change to the router.</InfoTip>
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ["PIN Only", "One login", "Voucher code only"],
              ["Username & Password", "Two logins", "Username and password"],
            ] as const).map(([id, title, detail]) => {
              const selected = form.authMethod === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={locked}
                  onClick={() => set("authMethod", id)}
                  className={`rounded-xl border-2 p-4 text-left disabled:cursor-not-allowed ${selected ? "border-focus bg-soft" : "border-line"}`}
                >
                  <span className="text-sm font-bold text-ink">{title}{selected ? " · in use" : ""}</span>
                  <span className="mt-1 block text-xs text-muted">{detail}</span>
                </button>
              );
            })}
          </div>
        </article>
      )}

      <div className={section === "hotspot" ? "" : "grid gap-6 lg:grid-cols-[1fr_360px]"}>
        <div className="min-w-0 space-y-5">
          <nav className="flex flex-wrap gap-2 border-b border-line-soft pb-4">
            {SUB_TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSubTab(t)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  subTab === t ? "bg-soft text-ink" : "text-muted hover:bg-surface"
                }`}
              >
                {t}
              </button>
            ))}
          </nav>

          {subTab === "Clean-up" && <CleanupTab router={router} />}
          <fieldset disabled={locked} data-testid="router-portal-fields" className="min-w-0 space-y-5 border-0 p-0 disabled:opacity-70">
          {subTab === "Network" && <NetworkTab router={router} form={form} set={set} masterSsid={locked} />}
          {subTab === "Template" && <TemplateTab router={router} form={form} set={set} />}
          {subTab === "Design" && (
            <DesignTab router={router} form={form} set={set} onImageUpload={handleImageUpload} />
          )}
          {subTab === "Customer Experience" && (
            <CustomerExperienceTab router={router} form={form} set={set} />
          )}
          {subTab === "Ads & Free Trial" && (
            <AdsFreeTrialTab router={router} form={form} set={set} />
          )}
          </fieldset>
        </div>

        {section === "portal" && (
        <div className="lg:sticky lg:top-4 lg:self-start">
          <p className="mb-2 text-center text-xs font-bold uppercase tracking-wide text-faint">
            Live Preview
          </p>
          <LivePreview config={form} businessName={businessName} />
        </div>
        )}
      </div>

      {subTab !== "Clean-up" && (
        <DirtyApplyBar
          dirty={dirty}
          applying={applying}
          disabled={locked}
          onApply={applyAndSave}
          onCancel={() => setForm(saved)}
          hint="You have unsaved changes. Save pushes them to this router so voucher login and WiFi update; Cancel puts back what was there."
          testId="router-portal-save"
        />
      )}
    </div>
  );
}
