import type { Metadata } from "next";

import { TeamSupport } from "./TeamSupport";

export const metadata: Metadata = { title: "Team & Support" };

export default function TeamSupportPage() {
  return <TeamSupport />;
}
