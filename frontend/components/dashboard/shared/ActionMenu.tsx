"use client";

// The look every ⋮ menu shares: groups with a line between them, and a colour that says what an action does.
// green = gives something back, amber = holds it for a while, red = stops or removes it.

import Link from "@/components/shared/AppLink";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type Tone = "plain" | "green" | "amber" | "red";
const TONE: Record<Tone, string> = { plain: "text-ink", green: "tone-green", amber: "tone-amber", red: "tone-red" };

export const menuItemClass = (tone: Tone = "plain") =>
  `menu-item flex w-full items-center gap-2.5 px-3 py-1 text-left text-sm font-semibold ${TONE[tone]}`;

export function MenuIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <span aria-hidden="true" className="menu-icon flex h-6 w-6 shrink-0 items-center justify-center rounded-md"><Icon size={14} /></span>;
}

/** Actions that belong together. A line is drawn between one group and the next. */
export function MenuGroup({ children }: { children: ReactNode }) {
  return <div role="group" className="border-t border-line py-1 first:border-t-0 first:pt-0 last:pb-0 empty:hidden">{children}</div>;
}

export function MenuItem({ icon, tone, href, onClick, testId, children }: { icon: LucideIcon; tone?: Tone; href?: string; onClick?: () => void; testId?: string; children: ReactNode }) {
  const inside = <><MenuIcon icon={icon} />{children}</>;
  return href
    ? <Link href={href} onClick={onClick} data-testid={testId} className={menuItemClass(tone)}>{inside}</Link>
    : <button type="button" onClick={onClick} data-testid={testId} className={menuItemClass(tone)}>{inside}</button>;
}
