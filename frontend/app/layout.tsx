import { ConfirmHost } from "@/components/dashboard/shared/ConfirmHost";
import type { Metadata, Viewport } from "next";
import "./globals.css";

import { DashboardProvider } from "@/components/dashboard/context/DashboardContext";
import { CurrencyBoundary } from "@/components/dashboard/shared/CurrencyBoundary";
import { PwaRegister } from "@/components/PwaRegister";
import { IdleGuard } from "@/components/IdleGuard";
import { SITE_ABOUT, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Every page tells Google its one real address.
  alternates: { canonical: "./" },
  openGraph: { type: "website", siteName: "HotspotPro", url: "./" },
  twitter: { card: "summary_large_image" },
  title: {
    default: "HotspotPro Billing System",
    template: "%s | HotspotPro",
  },
  description: SITE_ABOUT,
  applicationName: "HotspotPro",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "HotspotPro",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#1a1a1a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* Catch Chrome's "you can install this" offer the moment it comes, before the page has loaded,
            so the Install button can install in one tap (components/InstallAppButton.tsx). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__hspInstall=e;window.dispatchEvent(new Event('hsp-install-ready'))});window.addEventListener('appinstalled',function(){window.__hspInstall=null;window.__hspInstalled=true});",
          }}
        />
        <CurrencyBoundary>
          <DashboardProvider>{children}</DashboardProvider>
        </CurrencyBoundary>
        <ConfirmHost />
        <PwaRegister />
        <IdleGuard />
      </body>
    </html>
  );
}