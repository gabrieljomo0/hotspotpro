import type { Metadata } from "next";

import { SITE_ABOUT, SITE_TITLE, SITE_URL } from "@/lib/site";
import LandingPage from "./landing-page/page";

export const metadata: Metadata = { title: { absolute: SITE_TITLE }, description: SITE_ABOUT };

// Tells Google what this site is and the other ways people write its name.
const ABOUT = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#site`, url: `${SITE_URL}/`, name: "HotspotPro", alternateName: ["Hotspot Pro", "Jomolin HotspotPro", "Jomolin Hotspot Pro"], publisher: { "@id": `${SITE_URL}/#org` } },
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "HotspotPro", alternateName: "Hotspot Pro", url: `${SITE_URL}/`, logo: `${SITE_URL}/icons/icon-512.png`, parentOrganization: { "@type": "Organization", name: "Jomolin", url: "https://jomolin.com/" } },
    { "@type": "WebApplication", name: "HotspotPro", url: `${SITE_URL}/`, applicationCategory: "BusinessApplication", operatingSystem: "Any", description: SITE_ABOUT, publisher: { "@id": `${SITE_URL}/#org` } },
  ],
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ABOUT) }} />
      <LandingPage />
    </>
  );
}
