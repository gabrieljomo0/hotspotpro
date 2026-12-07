"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Ban,
  Clock,
  Gift,
  PauseCircle,
} from "lucide-react";

const TABS = [
  { href: "/dashboards/users", label: "Active Users", icon: Activity },
  { href: "/dashboards/users/inactive", label: "Connected but Inactive", icon: PauseCircle },
  { href: "/dashboards/users/expired", label: "Expired", icon: Clock },
  { href: "/dashboards/users/blocked", label: "Blocked Devices", icon: Ban },
  { href: "/dashboards/users/loyalty-points", label: "Loyalty Points", icon: Gift },
];

export function UsersNavTabs() {
  const pathname = usePathname();

  return (
    <nav className="mb-6 flex flex-wrap gap-2 border-b border-line-soft pb-4">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = pathname === tab.href;

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              isActive
                ? "bg-soft text-ink"
                : "text-muted hover:bg-surface hover:text-ink-2"
            }`}
          >
            <Icon size={14} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
