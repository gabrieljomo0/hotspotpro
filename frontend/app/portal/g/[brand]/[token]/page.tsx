"use client";

// Virtual Gateway login address: /portal/g/<brand>/<gateway code>. Access points add their own
// query parameters to it (Omada: target, clientMac…; OpenWrt: uamip, challenge…); this passes
// them all on to the portal with the gateway and brand, so no "?" is ever doubled.

import { use, useEffect } from "react";

export default function CloudGatewayEntry({ params }: { params: Promise<{ brand: string; token: string }> }) {
  const { brand, token } = use(params);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search.replace(/\?/g, "&").replace(/^&/, ""));
    query.set("rt", token);
    query.set("vendor", brand.toLowerCase());
    window.location.replace(`/portal?${query}`);
  }, [brand, token]);
  return <p style={{ padding: 24, fontFamily: "sans-serif" }}>Opening the WiFi login…</p>;
}
