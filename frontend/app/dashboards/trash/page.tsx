"use client";

import { TrashView } from "@/components/dashboard/trash/TrashView";
import { BackLink } from "@/components/dashboard/shared/BackLink";

export default function TrashPage() {
  return (
    <section className="w-full">
      <BackLink />
      <TrashView />
    </section>
  );
}
