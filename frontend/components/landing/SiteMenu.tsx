"use client";

// The extra menu tabs on the public site (Shop, Categories, Estimate, Book us, Subscriptions, Support,
// Courses) and the footer columns built from the same list. Items without a page yet have no `href`
// and show a "Coming soon" tag: give one an href here when its page exists.

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { SUPPORT_EMAIL, SUPPORT_PHONE, supportHref } from "@/lib/siteContact";

export type MenuItem = { label: string; href?: string; note?: string };
export type MenuGroup = { title?: string; items: MenuItem[] };
export type MenuTab = { label: string; intro: string; groups: MenuGroup[] };

/** A WhatsApp link for the support phone, when one is set (Ghana numbers: 0XX… → 233XX…). */
function whatsappHref() {
  const digits = SUPPORT_PHONE.replace(/[^0-9]/g, "");
  if (!digits) return undefined;
  return `https://wa.me/${digits.startsWith("0") ? `233${digits.slice(1)}` : digits}`;
}

export const MENU_TABS: MenuTab[] = [
  {
    label: "Shop",
    intro: "Networking equipment for Wi‑Fi businesses, paid with Mobile Money.",
    groups: [
      {
        items: [
          { label: "All products", note: "Routers, access points, Starlink, power backup and cable" },
          { label: "Hotspot estimate", note: "What your Wi‑Fi setup will cost" },
          { label: "Cart" },
          { label: "My orders" },
        ],
      },
    ],
  },
  {
    label: "Categories",
    intro: "Find equipment by type or brand.",
    groups: [
      {
        title: "Categories",
        items: [
          { label: "CPE & wireless bridges" },
          { label: "Home & electronics" },
          { label: "Access points" },
          { label: "Routers" },
          { label: "Switches" },
          { label: "Mounts & poles" },
          { label: "Starlink" },
        ],
      },
      {
        title: "Brands",
        items: [
          { label: "Cudy" },
          { label: "Grandstream" },
          { label: "Hikvision" },
          { label: "MikroTik" },
          { label: "Ruijie" },
          { label: "Starlink" },
          { label: "TP-Link" },
          { label: "Ubiquiti" },
        ],
      },
    ],
  },
  {
    label: "Estimate",
    intro: "Know the cost before you start.",
    groups: [
      {
        items: [
          {
            label: "Hotspot estimate calculator",
            note: "Tell us where the Wi‑Fi is needed and get the equipment list and an estimate invoice",
          },
        ],
      },
    ],
  },
  {
    label: "Book us",
    intro: "Talk to us, or let us see your site. Pay ahead with Mobile Money.",
    groups: [
      {
        items: [
          { label: "Consultation", note: "One-on-one: how a hotspot business makes money and what it costs to start" },
          { label: "Site survey", note: "We visit your site and work out the equipment and the cost" },
        ],
      },
    ],
  },
  {
    label: "Subscriptions",
    intro: "Popular app subscriptions, paid with Mobile Money.",
    groups: [
      {
        items: [
          { label: "ChatGPT" },
          { label: "QuillBot" },
          { label: "Grammarly" },
          { label: "Netflix" },
          { label: "All subscriptions" },
        ],
      },
    ],
  },
  {
    label: "Support",
    intro: "Need help with your account, a router or an order?",
    groups: [
      {
        items: [
          { label: "Contact support", href: supportHref() || undefined, note: SUPPORT_EMAIL || SUPPORT_PHONE || undefined },
          { label: "Chat on WhatsApp", href: whatsappHref(), note: SUPPORT_PHONE || undefined },
          { label: "Help & guides" },
        ],
      },
    ],
  },
  {
    label: "Courses",
    intro: "Learn to start and run a Wi‑Fi business.",
    groups: [
      {
        items: [
          { label: "All courses", note: "Videos, practicals and quizzes" },
          { label: "Twi courses" },
          { label: "My courses" },
          { label: "Training", note: "The full hotspot business class, from cable to billing" },
        ],
      },
    ],
  },
];

export function SoonTag() {
  return (
    <span className="ml-2 inline-block rounded-full bg-tint px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-ink-2">
      Coming soon
    </span>
  );
}

const allSoon = (tab: MenuTab) => tab.groups.every((g) => g.items.every((i) => !i.href));

function ItemLink({ item, onPick, className, tag = true }: { item: MenuItem; onPick?: () => void; className: string; tag?: boolean }) {
  if (!item.href) return <span className={`${className} cursor-default`}>{item.label}{tag && <SoonTag />}</span>;
  const external = /^(https?:|mailto:|tel:)/.test(item.href);
  return external ? (
    <a href={item.href} className={className} onClick={onPick} {...(item.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {item.label}
    </a>
  ) : (
    <Link href={item.href} className={className} onClick={onPick}>
      {item.label}
    </Link>
  );
}

/** Desktop: one tab with a dropdown panel that opens on hover or click. */
export function DesktopMenuTab({ tab }: { tab: MenuTab }) {
  const [open, setOpen] = useState(false);
  const wide = tab.groups.length > 1;
  const soon = allSoon(tab);
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 py-2 text-sm font-medium text-muted transition hover:text-ink"
      >
        {tab.label}
        <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-1/2 top-full z-50 -translate-x-1/2 pt-3">
          <div className={`rounded-xl border border-line bg-surface p-5 shadow-xl ${wide ? "w-[460px]" : "w-[320px]"}`}>
            <p className="text-sm text-muted">
              {tab.intro}
              {soon && <SoonTag />}
            </p>
            <div className={`mt-4 grid gap-5 ${wide ? "grid-cols-2" : ""}`}>
              {tab.groups.map((group, i) => (
                <div key={group.title ?? i}>
                  {group.title && <p className="mb-2 text-xs font-bold uppercase tracking-widest text-faint">{group.title}</p>}
                  <ul className="space-y-1">
                    {group.items.map((item) => (
                      <li key={item.label}>
                        <ItemLink item={item} tag={!soon} onPick={() => setOpen(false)} className={`block rounded-lg px-2 py-1.5 text-sm font-semibold ${item.href ? "text-ink hover:bg-soft" : "text-ink-2"}`} />
                        {item.note && <p className="px-2 pb-1 text-xs leading-5 text-muted">{item.note}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Phone menu: each tab folds open to show its items. */
export function MobileMenuTabs({ onPick }: { onPick: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      {MENU_TABS.map((tab) => {
        const isOpen = open === tab.label;
        return (
          <div key={tab.label}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : tab.label)}
              className="flex w-full items-center justify-between rounded-lg px-4 py-3 text-sm font-medium hover:bg-soft"
            >
              <span>
                {tab.label}
                {allSoon(tab) && <SoonTag />}
              </span>
              <ChevronDown size={16} className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div className="mb-2 ml-4 border-l border-line pl-3">
                {tab.groups.map((group, i) => (
                  <div key={group.title ?? i} className="py-1">
                    {group.title && <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-widest text-faint">{group.title}</p>}
                    {group.items.map((item) => (
                      <ItemLink key={item.label} item={item} tag={!allSoon(tab)} onPick={onPick} className="block rounded-lg px-2 py-2 text-sm text-ink-2 hover:bg-soft" />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A footer column: a heading and its links (items without a page show "Coming soon"). */
export function FooterColumn({ title, items }: { title: string; items: MenuItem[] }) {
  return (
    <div>
      <p className="font-bold">{title}</p>
      <div className="mt-5 space-y-3 text-sm text-slate-400">
        {items.map((item) =>
          item.href ? (
            <ItemLink key={item.label} item={item} className="block hover:underline" />
          ) : (
            <p key={item.label} className="cursor-default">
              {item.label}
              <span className="ml-2 rounded-full border border-white/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                Soon
              </span>
            </p>
          ),
        )}
      </div>
    </div>
  );
}

export { whatsappHref };
