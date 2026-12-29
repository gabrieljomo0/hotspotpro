import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in or create an account",
  description: "Sign in to Hotspot Pro (HotspotPro), or create a free account to sell WiFi vouchers and manage your hotspot.",
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
