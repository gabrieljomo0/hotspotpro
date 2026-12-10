"use client";

// Voucher cards for printing. Every design is the same small size (39 mm × 12.4 mm), five across an
// A4 page, about 105 per page. Sizes are in mm/pt so the printout matches the preview exactly.
// A username-and-password voucher shows the two side by side (Username | Password); a code-only
// voucher shows just the code.

import type { CSSProperties, ReactNode } from "react";

export type PrintDesignId = "micro-strip" | "classic-card" | "bold-ribbon" | "minimal-frame" | "ticket-stub" | "dark-band";

export const CARD_WIDTH_MM = 39;
export const CARD_HEIGHT_MM = 12.4;

export const PRINT_DESIGNS: Array<{
  id: PrintDesignId;
  name: string;
  description: string;
  tags: string[];
  accent: string;
}> = [
  { id: "micro-strip", name: "Micro Strip", description: "Coloured top band, big code, price on the right.", tags: ["~105 / page", "Most popular"], accent: "#9A3412" },
  { id: "classic-card", name: "Side Bar", description: "A coloured bar down the left edge, clean and readable.", tags: ["~105 / page", "Clean"], accent: "#1D4ED8" },
  { id: "bold-ribbon", name: "Price Block", description: "The price in a bold coloured block on the left.", tags: ["~105 / page", "Eye-catching"], accent: "#15803D" },
  { id: "minimal-frame", name: "Minimal", description: "Dashed outline, black ink only — cheapest to print.", tags: ["~105 / page", "Ink saver"], accent: "#1a1a1a" },
  { id: "ticket-stub", name: "Ticket Stub", description: "Looks like a ticket, with a tear-off price stub.", tags: ["~105 / page", "Fun"], accent: "#7C3AED" },
  { id: "dark-band", name: "Dark", description: "White code on black, yellow price. Stands out.", tags: ["~105 / page", "Bold"], accent: "#FACC15" },
];

type CardProps = {
  design: PrintDesignId;
  code: string;
  password?: string | null;
  packageName: string;
  price: string;
  businessName?: string;
  validity?: string;
  /** Position on the printed sheet (1, 2, 3 …). */
  number?: number;
};

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const SANS = "Arial, Helvetica, sans-serif";

/** Largest font (pt) that fits `text` in `widthMm` of monospace, capped at `maxPt`. */
function fitPt(text: string, widthMm: number, maxPt: number, spacingEm = 0) {
  const perCharMm = (0.6 + spacingEm) * 0.3528; // mm per pt of one monospace character
  return Math.max(4.5, Math.min(maxPt, widthMm / (Math.max(text.length, 1) * perCharMm)));
}

const exact: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };

function Card({ children, style, number }: { children: ReactNode; style?: CSSProperties; number?: number }) {
  return (
    <div
      data-voucher-number={number}
      style={{
        ...exact,
        width: `${CARD_WIDTH_MM}mm`,
        height: `${CARD_HEIGHT_MM}mm`,
        boxSizing: "border-box",
        overflow: "hidden",
        position: "relative",
        background: "#fff",
        color: "#111",
        fontFamily: SANS,
        breakInside: "avoid",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Num({ n, color = "#fff", bg = "transparent" }: { n?: number; color?: string; bg?: string }) {
  if (n === undefined) return null;
  return (
    <span data-testid="voucher-number" style={{ fontSize: "4.6pt", fontWeight: 700, color, background: bg, padding: bg === "transparent" ? 0 : "0 0.6mm", borderRadius: "0.5mm", lineHeight: 1.2 }}>
      {n}
    </span>
  );
}

/** The login: one big code, or Username | Password side by side. */
function Login({ code, password, widthMm, maxPt, color = "#111", labelColor = "#666" }: { code: string; password?: string | null; widthMm: number; maxPt: number; color?: string; labelColor?: string }) {
  if (!password) {
    return (
      <span style={{ fontFamily: MONO, fontWeight: 800, letterSpacing: "0.08em", fontSize: `${fitPt(code, widthMm, maxPt, 0.08)}pt`, color, lineHeight: 1, whiteSpace: "nowrap" }}>
        {code}
      </span>
    );
  }
  const half = (widthMm - 1.5) / 2;
  const col = (label: string, value: string, testId: string) => (
    <div style={{ width: `${half}mm`, minWidth: 0 }}>
      <div style={{ fontSize: "3.6pt", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: labelColor, lineHeight: 1.1 }}>{label}</div>
      <div data-testid={testId} style={{ fontFamily: MONO, fontWeight: 800, fontSize: `${fitPt(value, half, maxPt * 0.72)}pt`, color, lineHeight: 1.05, whiteSpace: "nowrap" }}>
        {value}
      </div>
    </div>
  );
  return (
    <div data-testid="voucher-login" style={{ display: "flex", gap: "1.5mm", alignItems: "flex-end" }}>
      {col("Username", code, "voucher-username")}
      {col("Password", password, "voucher-password")}
    </div>
  );
}

const tiny = (size: number, extra?: CSSProperties): CSSProperties => ({ fontSize: `${size}pt`, lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...extra });

export function VoucherCardPreview({ number, design, code, password = null, packageName, price, businessName = "HotspotPro", validity }: CardProps) {
  const accent = PRINT_DESIGNS.find((d) => d.id === design)?.accent ?? "#1a1a1a";
  const footRight = validity ? `Valid for ${validity}` : "";

  if (design === "classic-card") {
    return (
      <Card number={number} style={{ border: "0.3mm solid #222", display: "flex" }}>
        <div style={{ ...exact, width: "1.6mm", background: accent, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0, padding: "0.6mm 1.2mm", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={tiny(4, { fontWeight: 700, textTransform: "uppercase", color: accent })}>{businessName}</span>
            <Num n={number} color="#fff" bg={accent} />
          </div>
          <Login code={code} password={password} widthMm={34} maxPt={11} />
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={tiny(4.4, { color: "#444" })}>{packageName}</span>
            <span style={tiny(5, { fontWeight: 800 })}>{price}</span>
          </div>
        </div>
      </Card>
    );
  }

  if (design === "bold-ribbon") {
    return (
      <Card number={number} style={{ border: `0.3mm solid ${accent}`, display: "flex" }}>
        <div style={{ ...exact, width: "9mm", background: accent, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0, gap: "0.3mm" }}>
          <Num n={number} color={accent} bg="#fff" />
          <span style={{ fontSize: "5.4pt", fontWeight: 900, textAlign: "center", lineHeight: 1 }}>{price}</span>
        </div>
        <div style={{ flex: 1, minWidth: 0, padding: "0.6mm 1.2mm", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <span style={tiny(4, { fontWeight: 700, textTransform: "uppercase", color: "#555" })}>{businessName}</span>
          <Login code={code} password={password} widthMm={27} maxPt={10.5} />
          <span style={tiny(4.4, { fontWeight: 700, color: accent })}>{packageName}{footRight ? ` · ${footRight}` : ""}</span>
        </div>
      </Card>
    );
  }

  if (design === "minimal-frame") {
    return (
      <Card number={number} style={{ border: "0.3mm dashed #333", padding: "0.6mm 1.2mm", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={tiny(4, { color: "#333" })}>{businessName}</span>
          <Num n={number} color="#111" />
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <Login code={code} password={password} widthMm={35} maxPt={11} />
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: "1mm" }}>
          <span style={tiny(4.4)}>{packageName}</span>
          <span style={tiny(4.4)}>·</span>
          <span style={tiny(4.4, { fontWeight: 700 })}>{price}</span>
        </div>
      </Card>
    );
  }

  if (design === "ticket-stub") {
    return (
      <Card number={number} style={{ border: `0.3mm solid ${accent}`, borderRadius: "1.2mm", display: "flex" }}>
        <div style={{ flex: 1, minWidth: 0, padding: "0.6mm 1.2mm", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <span style={tiny(4, { fontWeight: 700, color: accent, textTransform: "uppercase" })}>{businessName}</span>
          <Login code={code} password={password} widthMm={27} maxPt={10.5} />
          <span style={tiny(4.4, { color: "#444" })}>{packageName}</span>
        </div>
        <div style={{ ...exact, width: "8.5mm", borderLeft: `0.3mm dashed ${accent}`, background: `${accent}18`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "0.4mm", flexShrink: 0 }}>
          <Num n={number} color="#fff" bg={accent} />
          <span style={{ fontSize: "5pt", fontWeight: 900, color: accent, textAlign: "center", lineHeight: 1 }}>{price}</span>
        </div>
      </Card>
    );
  }

  if (design === "dark-band") {
    return (
      <Card number={number} style={{ background: "#111", color: "#fff", padding: "0.6mm 1.2mm", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={tiny(4, { fontWeight: 700, textTransform: "uppercase", color: "#ddd" })}>{businessName}</span>
          <Num n={number} color="#111" bg={accent} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "1mm" }}>
          <Login code={code} password={password} widthMm={password ? 36 : 25} maxPt={11} color="#fff" labelColor="#aaa" />
          {!password && <span style={tiny(6.4, { fontWeight: 900, color: accent })}>{price}</span>}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={tiny(4.4, { color: accent })}>{packageName}</span>
          <span style={tiny(4.4, { color: password ? accent : "#ccc", fontWeight: password ? 800 : 400 })}>{password ? price : footRight}</span>
        </div>
      </Card>
    );
  }

  // micro-strip (default): matches the printed example — coloured band, code + price, package line.
  return (
    <Card number={number} style={{ border: "0.3mm solid #000" }}>
      <div style={{ ...exact, height: "2.2mm", background: accent, color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 0.9mm" }}>
        <span style={tiny(3.8, { fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" })}>{businessName}</span>
        <Num n={number} />
      </div>
      <div style={{ padding: "0.5mm 1.2mm 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1mm", height: "6.6mm" }}>
        <Login code={code} password={password} widthMm={password ? 36 : 24} maxPt={11.5} />
        {!password && <span style={tiny(6.6, { fontWeight: 700 })}>{price}</span>}
      </div>
      <div style={{ padding: "0 1.2mm", display: "flex", justifyContent: "space-between" }}>
        <span style={tiny(4.4, { color: accent, fontWeight: 700 })}>{packageName}</span>
        <span style={tiny(4.4, { fontWeight: password ? 800 : 400 })}>{password ? price : footRight}</span>
      </div>
    </Card>
  );
}
