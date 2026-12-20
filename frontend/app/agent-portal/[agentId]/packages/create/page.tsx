"use client";

import { Suspense, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { PackageForm } from "@/components/dashboard/packages/PackageForm";
import { templateInput } from "@/components/dashboard/packages/packageTemplates";
import type { PackageInput } from "@/components/dashboard/shared/types";

export default function AgentCreatePackagePage({ params }: { params: Promise<{ agentId: string }> }) {
  return (
    <Suspense fallback={null}>
      <AgentCreatePackage params={params} />
    </Suspense>
  );
}

function AgentCreatePackage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addPackage, routers: physicalRouters, cloudGateways, businessLocations, packageTemplates, savePackageTemplate } = useDashboard();
  // An agent can sell on a router or on a virtual gateway.
  const routers = [...physicalRouters, ...cloudGateways];

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="packages.create"
      featureLabel="Creating packages"
      render={(agent) => (
        <section className="mx-auto w-full max-w-3xl">
          <div className="mb-4 flex items-center gap-1.5 text-xs text-faint">
            <Link href={`/agent-portal/${agentId}/packages`} className="hover:text-ink">
              Packages
            </Link>
            <ChevronRight size={12} />
            <span className="text-ink-2">Create</span>
          </div>

          <h1 className="mb-6 text-3xl font-black text-ink md:text-4xl">Create Package</h1>

          <PackageForm
            initialValues={templateInput(searchParams.get("template"), packageTemplates.filter((t) => t.forAgents || t.ownerAgentId === agentId))}
            onSaveTemplate={(input) => savePackageTemplate(input, false, agentId)}
            submitLabel="Create"
            onSubmit={(input: PackageInput) => {
              addPackage(input);
              router.push(`/agent-portal/${agentId}/packages`);
            }}
            onSubmitAndCreateAnother={(input: PackageInput) => addPackage(input)}
            routers={routers}
            businessLocations={businessLocations}
            actingAgent={agent}
          />

          <div className="mt-4">
            <Link
              href={`/agent-portal/${agentId}/packages`}
              className="text-sm font-semibold text-muted hover:text-ink-2"
            >
              Cancel
            </Link>
          </div>
        </section>
      )}
    />
  );
}
