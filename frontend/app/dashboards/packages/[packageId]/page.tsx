"use client";

import { customersPerPackage } from "@/components/dashboard/packages/packageCustomers";
import { use } from "react";
import { useRouter } from "@/components/shared/useAppRouter";

import { usePortal } from "@/components/shared/portalView";
import { getPackageRights } from "@/components/dashboard/agents/agentPackages";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import {
  ActionPageLayout,
  NotFoundCard,
} from "@/components/dashboard/shared/ActionPageLayout";
import { PackageForm } from "@/components/dashboard/packages/PackageForm";
import type { PackageInput } from "@/components/dashboard/shared/types";

export default function EditPackagePage({
  params,
}: {
  params: Promise<{ packageId: string }>;
}) {
  const { packageId } = use(params);
  const router = useRouter();
  const { findPackage, updatePackage, routers, cloudGateways, businessLocations, agents, vouchers } = useDashboard();

  const pkg = findPackage(packageId);

  const portal = usePortal();

  if (pkg && portal && !getPackageRights(portal.agent, pkg).canEdit) {
    return <NotFoundCard message="You may not change this package. Ask your admin if it needs a change." backHref="/dashboards/packages" />;
  }

  if (!pkg) {
    return (
      <NotFoundCard
        message="This package may have been deleted."
        backHref="/dashboards/packages"
      />
    );
  }

  function handleSubmit(input: PackageInput) {
    updatePackage(packageId, input);
    router.push("/dashboards/packages");
  }

  return (
    <ActionPageLayout
      eyebrow="Edit package"
      title={pkg.name}
      subtitle={`Currently ${pkg.status.toLowerCase()} · ${customersPerPackage(vouchers).get(pkg.name) ?? 0} customers on it now`}
      backHref="/dashboards/packages"
      backLabel="Back to Packages"
    >
      {/* Push to agents now lives inside the form, under "Where it's sold". */}
      <PackageForm
        initialValues={pkg}
        submitLabel="Save & close"
        onSubmit={handleSubmit}
        onApply={(input: PackageInput) => updatePackage(packageId, input)}
        routers={[...routers, ...cloudGateways]}
        businessLocations={businessLocations}
        agents={portal ? [] : agents}
        actingAgent={portal && !portal.agent.isDefault ? portal.agent : undefined}
      />
    </ActionPageLayout>
  );
}
