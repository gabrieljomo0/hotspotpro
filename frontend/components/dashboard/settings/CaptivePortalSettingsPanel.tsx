"use client";

import Link from "next/link";
import { LayoutTemplate, ArrowRight, Palette, Users2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";

export function CaptivePortalSettingsPanel() {
  const { routers } = useDashboard();

  return (
    <div className="space-y-6">
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
          <LayoutTemplate size={20} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-ink">Captive Portal</h3>
          <p className="text-sm text-muted">
            All hotspot and captive portal design lives under each router now, not here.
          </p>
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-blue-200 bg-surface p-5">
        <p className="text-sm leading-6 text-ink-2">
          Each router&apos;s login page (template, colours, text, login method, free trial and ads) is set on that
          router&apos;s <strong>Captive Portal</strong> tab. Routers in the same site share one design.
        </p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-xl border border-line-soft p-4">
          <Palette size={18} className="mt-0.5 shrink-0 text-ink" />
          <div>
            <p className="text-sm font-bold text-ink">Template &amp; Design</p>
            <p className="text-xs text-muted">Pick a template, override colors, fonts, logo, and background per business.</p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-line-soft p-4">
          <Users2 size={18} className="mt-0.5 shrink-0 text-ink" />
          <div>
            <p className="text-sm font-bold text-ink">Customer Experience</p>
            <p className="text-xs text-muted">Control what customers see and do on that business&apos;s login page.</p>
          </div>
        </div>
      </div>

      <Link
        href={routers[0] ? `/dashboards/configuration/routers/${encodeURIComponent(routers[0].ip)}?tab=captive-portal` : "/dashboards/configuration/routers"}
        className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
      >
        Go to Hotspot Configuration
        <ArrowRight size={15} />
      </Link>
    </article>
    </div>
  );
}
