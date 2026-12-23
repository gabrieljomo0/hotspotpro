"use client";

// Captive portal / hotspot settings for one router. Apply & Save only appear
// after the owner changes something; they disappear once settings are pushed.

import { compressImage } from "@/components/portal/compressImage";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";

import { useDashboard } from "../context/DashboardContext";
import type { CaptivePortalConfig } from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { DirtyApplyBar } from "../shared/DirtyApplyBar";
import { queueRouterAction } from "../context/queueRouterAction";

import { LivePreview } from "./captive-portal/LivePreview";
import { NetworkTab } from "./captive-portal/NetworkTab";
import { TemplateTab } from "./captive-portal/TemplateTab";
import { DesignTab } from "./captive-portal/DesignTab";
import { CustomerExperienceTab } from "./captive-portal/CustomerExperienceTab";
import { AdsFreeTrialTab } from "./captive-portal/AdsFreeTrialTab";
import { CleanupTab } from "./captive-portal/CleanupTab";
import { CopyDesignCard } from "./CopyDesignCard";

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
    showToast,
    startRouterTask,
  } = useDashboard();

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
  }, [selectedSiteId]);

  const dirty = useMemo(() => !sameConfig(form, saved), [form, saved]);

  function set<K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleImageUpload(
    event: ChangeEvent<HTMLInputElement>,
    field: "logoImageDataUrl" | "backgroundImageDataUrl" | "adImageDataUrl",
  ) {
    const file = event.target.files?.[0];
    if (!file) return;

    // Small ones are kept as they are (a logo may be see-through); others are made smaller, because the
    // customer's page does not show very large pictures.
    const small = file.size < 300_000 && /^image\/(png|jpe?g|webp|gif)$/.test(file.type);
    if (!small) {
      void compressImage(file, field === "logoImageDataUrl" ? 400 : 1600, 0.75).then((image) =>
        image ? set(field, image) : showToast("That picture could not be read. Use a PNG or JPG."),
      );
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") set(field, reader.result);
      };
      reader.readAsDataURL(file);
    }
    event.target.value = "";
  }

  async function applyAndSave() {
    if (!dirty) return;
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

      {section === "portal" && <CopyDesignCard router={router} dirty={dirty} />}


      {section === "portal" && (
        <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="text-lg font-bold text-ink">Login</h3>
          <p className="mb-4 text-sm text-muted">Choose what a customer types on the WiFi page. Apply to send the change to the router.</p>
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
          <fieldset data-testid="router-portal-fields" className="min-w-0 space-y-5 border-0 p-0">
          {subTab === "Network" && <NetworkTab router={router} form={form} set={set} />}
          {subTab === "Template" && <TemplateTab router={router} form={form} set={set} />}
          {subTab === "Design" && (
            <DesignTab router={router} form={form} set={set} onImageUpload={handleImageUpload} />
          )}
          {subTab === "Customer Experience" && (
            <CustomerExperienceTab router={router} form={form} set={set} />
          )}
          {subTab === "Ads & Free Trial" && (
            <AdsFreeTrialTab router={router} form={form} set={set} onImageUpload={handleImageUpload} />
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
          onApply={applyAndSave}
          onCancel={() => setForm(saved)}
          hint="You have unsaved changes. Save pushes them to this router so voucher login and WiFi update; Cancel puts back what was there."
          testId="router-portal-save"
        />
      )}
    </div>
  );
}
