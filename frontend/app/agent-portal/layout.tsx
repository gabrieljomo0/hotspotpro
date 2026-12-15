import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AgentPortalShell } from "./AgentPortalShell";

// The agent dashboard installs as its own app, "HotspotPro Agent", which opens straight to the
// agent's dashboard (see public/agent.webmanifest and /app).
export const metadata: Metadata = {
  manifest: "/agent.webmanifest",
};

export default function AgentPortalLayout({ children }: { children: ReactNode }) {
  return <AgentPortalShell>{children}</AgentPortalShell>;
}
