"use client";

// The "Template" sub-tab: a gallery of captive portal designs, each drawn as a small preview from
// its real design tokens (the same ones the customer portal uses). Clicking one calls
// set("template", ...); the parent panel owns the form state and Save / Cancel.

import { Check, Wifi } from "lucide-react";

import type { CaptivePortalConfig } from "@/components/dashboard/shared/types";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { PORTAL_THEMES, type PortalTheme } from "@/lib/portalThemes";

function MiniPortal({ t }: { t: PortalTheme }) {
  return (
    <div className="flex h-44 items-center justify-center p-3" style={{ background: t.pageBg }}>
      <div
        className="w-[78%] overflow-hidden border shadow-lg"
        style={{
          background: t.card,
          borderColor: t.cardBorder,
          borderRadius: `min(${t.radius}, 18px)`,
          fontFamily: t.font,
          backdropFilter: t.cardStyle === "glass" ? "blur(10px)" : undefined,
          boxShadow: t.cardStyle === "glow" ? "0 0 22px rgba(163,230,53,.25)" : undefined,
        }}
      >
        <div className="flex items-center gap-1.5 px-2.5 py-2" style={{ background: t.headerBg, color: t.headerInk }}>
          <Wifi size={12} />
          <span className="text-[9px] font-black" style={t.cardStyle === "stripe" ? { background: "rgba(0,0,0,.55)", borderRadius: 4, padding: "0 4px" } : undefined}>
            Your WiFi
          </span>
        </div>
        <div className="space-y-1.5 p-2.5">
          <div className="h-1.5 w-2/3 rounded-full" style={{ background: t.ink, opacity: 0.8 }} />
          <div className="h-1.5 w-1/2 rounded-full" style={{ background: t.muted, opacity: 0.6 }} />
          <div className="h-5 border" style={{ borderColor: t.line, borderRadius: `min(${t.buttonRadius}, 8px)` }} />
          <div className="flex h-5 items-center justify-center text-[8px] font-black" style={{ background: t.accent, color: t.onAccent, borderRadius: `min(${t.buttonRadius}, 8px)` }}>
            CONNECT
          </div>
          <div className="flex gap-1">
            {[0, 1, 2].map((n) => (
              <div key={n} className="h-4 flex-1" style={{ background: t.soft, borderRadius: 4 }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TemplateTab({
  router,
  form,
  set,
}: {
  router: Pick<RouterInfo, "name">;
  form: CaptivePortalConfig;
  set: <K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) => void;
}) {
  return (
    <article className="rounded-2xl border border-[#e6e6e6] bg-white p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <h3 className="text-lg font-bold text-[#2563eb]">Template Gallery</h3>
      <p className="mb-6 text-sm text-[#737373]">
        Pick the look of {router.name.split(" (")[0]}&apos;s customer login page. Each template has its own colours, background,
        card shape and font, and the real portal on customers&apos; phones uses it. Your logo, name and colour from the
        Design tab are added on top. Press Save to apply.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
        {PORTAL_THEMES.map((t) => {
          const active = form.template === t.key;
          return (
            <button
              key={t.key}
              type="button"
              data-testid={`template-${t.key}`}
              onClick={() => {
                set("template", t.key as CaptivePortalConfig["template"]);
                // Show the template as designed; a colour can still be set on the Design tab afterwards.
                set("primaryColorOverride", "");
                set("secondaryColorOverride", "");
              }}
              className={`relative overflow-hidden rounded-2xl border-2 text-left transition hover:-translate-y-0.5 ${
                active ? "border-[#2563eb] ring-2 ring-[#bfdbfe]" : "border-[#e6e6e6] hover:border-[#d4d4d4]"
              }`}
            >
              <MiniPortal t={t} />
              {t.isNew && (
                <span className="absolute left-2 top-2 rounded-full bg-[#1a1a1a] px-2 py-0.5 text-[10px] font-bold text-white">NEW</span>
              )}
              {active && (
                <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#2563eb] text-white">
                  <Check size={14} />
                </span>
              )}
              <div className="border-t border-[#f0f0f0] p-3">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-[#1a1a1a]">{t.key}</p>
                  <span className="rounded-full bg-[#f4f4f4] px-2 py-0.5 text-[10px] font-semibold text-[#525252]">{t.tag}</span>
                  {t.dark && <span className="rounded-full bg-[#1a1a1a] px-2 py-0.5 text-[10px] font-semibold text-white">Dark</span>}
                </div>
                <p className="mt-1 text-xs text-[#737373]">{t.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </article>
  );
}
