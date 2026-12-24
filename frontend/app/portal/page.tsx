import { loadPortalConfig } from "@/lib/portalConfigServer";
import PortalScreen from "./PortalScreen";

// The WiFi login page. Its settings are read here, on every visit, so it opens straight in the saved theme.
export default async function CaptivePortalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <PortalScreen initial={await loadPortalConfig(await searchParams)} />;
}
