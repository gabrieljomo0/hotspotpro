"use client";

// Old address: Agent messages now live on the Agents page, under Messages.

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function Go() {
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    const agent = params.get("agent");
    router.replace(agent ? `/dashboards/agents/${encodeURIComponent(agent)}?chat=1` : "/dashboards/agents?tab=messages");
  }, [params, router]);
  return null;
}

export default function AgentMessagesRedirect() {
  return (
    <Suspense fallback={null}>
      <Go />
    </Suspense>
  );
}
