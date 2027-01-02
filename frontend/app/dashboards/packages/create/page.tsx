"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/components/shared/useAppRouter";
import Link from "@/components/shared/AppLink";

import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { PackageForm } from "@/components/dashboard/packages/PackageForm";
import { templateInput } from "@/components/dashboard/packages/packageTemplates";
import type { PackageInput } from "@/components/dashboard/shared/types";

function CreatePackageForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addPackage, routers, cloudGateways, businessLocations, agents, packageTemplates, savePackageTemplate } = useDashboard();

  // An agent makes packages for their own router; the business's own agent account like the owner.
  const portal = usePortal();
  const ordinary = portal && !portal.agent.isDefault ? portal.agent : undefined;

  const initialValues: Partial<PackageInput> | undefined = templateInput(searchParams.get("template"), ordinary ? packageTemplates.filter((t) => t.forAgents || t.ownerAgentId === ordinary.id) : packageTemplates);

  function handleSubmit(input: PackageInput) {
    addPackage(input);
    router.push("/dashboards/packages");
  }

  function handleSubmitAndCreateAnother(input: PackageInput) {
    addPackage(input);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">

      <h1 className="mb-6 text-3xl font-black text-ink md:text-4xl">
        Create Package
      </h1>

      <PackageForm
        initialValues={initialValues}
        submitLabel="Create"
        onSubmit={handleSubmit}
        onSubmitAndCreateAnother={handleSubmitAndCreateAnother}
        routers={[...routers, ...cloudGateways]}
        businessLocations={businessLocations}
        agents={portal ? [] : agents}
        actingAgent={ordinary}
        onSaveTemplate={(input, forAgents) => savePackageTemplate(input, ordinary ? false : forAgents, ordinary?.id)}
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
