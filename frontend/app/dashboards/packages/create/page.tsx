"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { PackageForm } from "@/components/dashboard/packages/PackageForm";
import { PACKAGE_TEMPLATES } from "@/components/dashboard/packages/packageTemplates";
import type { PackageInput } from "@/components/dashboard/shared/types";

function CreatePackageForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addPackage, routers, businessLocations, agents, addBusinessLocation } = useDashboard();

  const templateKey = searchParams.get("template");
  const initialValues: Partial<PackageInput> | undefined = templateKey
    ? PACKAGE_TEMPLATES.find((t) => t.key === templateKey)?.input
    : undefined;

  function handleSubmit(input: PackageInput) {
    addPackage(input);
    router.push("/dashboards/packages");
  }

  function handleSubmitAndCreateAnother(input: PackageInput) {
    addPackage(input);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-4 flex items-center gap-1.5 text-xs text-faint">
        <Link href="/dashboards/packages" className="hover:text-ink">
          Packages
        </Link>
        <ChevronRight size={12} />
        <span className="text-ink-2">Create</span>
      </div>

      <h1 className="mb-6 text-3xl font-black text-ink md:text-4xl">
        Create Package
      </h1>

      <PackageForm
        initialValues={initialValues}
        submitLabel="Create"
        onSubmit={handleSubmit}
        onSubmitAndCreateAnother={handleSubmitAndCreateAnother}
        routers={routers}
        businessLocations={businessLocations}
        agents={agents}
        onAddSite={addBusinessLocation}
      />

      <div className="mt-4">
        <Link
          href="/dashboards/packages"
          className="text-sm font-semibold text-muted hover:text-ink-2"
        >
          Cancel
        </Link>
      </div>
    </section>
  );
}

export default function CreatePackagePage() {
  return (
    <Suspense fallback={null}>
      <CreatePackageForm />
    </Suspense>
  );
}
