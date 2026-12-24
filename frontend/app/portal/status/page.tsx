import { loadPortalConfig } from "@/lib/portalConfigServer";
import StatusScreen from "./StatusScreen";

// "You're connected". Its settings are read here, on every visit, so it opens straight in the saved theme.
export default async function PortalStatusPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <StatusScreen initial={await loadPortalConfig(await searchParams)} />;
}
