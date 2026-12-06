"use client";

// Features still being built (Analysis, Marketing, Client Sites). They are kept here, in one place, so the super
// admin can work on and test them. Business owners don't see them anywhere until they are released.

import Link from "next/link";
import { ExternalLink, FlaskConical } from "lucide-react";

import { UNRELEASED_GROUPS } from "@/components/dashboard/data/dashboard-data";
import { Card } from "../ui";

const ABOUT: Record<string, string> = {
  Analysis: "Charts and usage reports across routers and packages.",
  Marketing: "Point of sale, orders, marketing transactions, top sellers and reports.",
  "Client Sites": "Businesses an installer sets up and manages for their clients.",
};

export default function InProgressPage() {
  return (
    <>
      <h1 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight"><FlaskConical size={26} /> In progress</h1>
      <p className="mb-6 text-sm text-[#737373]">
        Features that are not released yet. Only you can open them; business owners do not see them in their menu. Each page opens in your own business dashboard so you can test it with real data.
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        {UNRELEASED_GROUPS.map((group) => (
          <Card key={group.title} title={group.title} subtitle={ABOUT[group.title]}>
            <ul data-testid={`in-progress-${group.title.toLowerCase().replace(/\s+/g, "-")}`} className="divide-y divide-[#f4f4f4]">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link href={item.href ?? "#"} className="flex items-center gap-3 px-5 py-3 text-sm font-semibold text-[#1a1a1a] hover:bg-[#f7f7f7]">
                      <Icon size={17} className="text-[#737373]" />
                      <span className="flex-1">{item.label}</span>
                      <ExternalLink size={14} className="text-[#a3a3a3]" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
