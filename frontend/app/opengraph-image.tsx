import { ImageResponse } from "next/og";

// The picture shown when a link to the site is shared on WhatsApp, Facebook and others.
export const alt = "HotspotPro, WiFi hotspot billing system";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: "#1a1a1a", color: "#ffffff" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 110, height: 110, borderRadius: 26, background: "#facc15" }}>
            <svg width="68" height="68" viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h.01" /><path d="M2 8.82a15 15 0 0 1 20 0" /><path d="M5 12.859a10 10 0 0 1 14 0" /><path d="M8.5 16.429a5 5 0 0 1 7 0" />
            </svg>
          </div>
          <div style={{ marginLeft: 32, fontSize: 64, fontWeight: 700 }}>HotspotPro</div>
        </div>
        <div style={{ marginTop: 56, fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>Run your WiFi business the simple way</div>
        <div style={{ marginTop: 28, fontSize: 34, color: "#d4d4d4" }}>Vouchers, Mobile Money and router management</div>
      </div>
    ),
    size,
  );
}
