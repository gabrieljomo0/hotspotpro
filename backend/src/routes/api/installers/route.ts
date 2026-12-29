import { NextResponse } from "next/server";
import { releasedFeatures } from "@/server/features";
import { certifiedInstallers, GHANA_REGIONS, INSTALLER_BRANDS } from "@/server/certifiedInstallers";

// Public: the approved certified installers, plus the regions and brands for the application form.
export async function GET() {
  return NextResponse.json(
    { installers: certifiedInstallers(), regions: GHANA_REGIONS, brands: INSTALLER_BRANDS, invoices: releasedFeatures().includes("invoices") },
    { headers: { "cache-control": "no-store" } },
  );
}
