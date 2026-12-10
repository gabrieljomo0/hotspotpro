"use client";

// Voucher cards for printing. Seven designs, each with its own shape and size; the print sheet
// lays them out on A4 using each design's size (widthMm × heightMm, `cols` across). Sizes are in
// mm/pt so the printout matches the preview exactly. A username-and-password voucher shows the
// two side by side (Username | Password); a code-only voucher shows just the code.

import type { CSSProperties, ReactNode } from "react";

export type PrintDesignId = "minimal-frame" | "dark-band" | "coin" | "hang-tag" | "wide-ticket" | "receipt" | "pill";

export type PrintDesign = {
  id: PrintDesignId;
  name: string;
  description: string;
  tags: string[];
  accent: string;
  widthMm: number;
  heightMm: number;
  cols: number;
};

/** Printable area of an A4 page with 6 mm margins. */
const PAGE_H = 285;
export const SHEET_GAP_MM = 0.8;

const perPage = (h: number, cols: number) => cols * Math.floor((PAGE_H + SHEET_GAP_MM) / (h + SHEET_GAP_MM));
const design = (d: Omit<PrintDesign, "tags"> & { tag: string }): PrintDesign => ({
  ...d,
  tags: [`${perPage(d.heightMm, d.cols)} / page`, d.tag],
});

export const PRINT_DESIGNS: PrintDesign[] = [
  design({ id: "minimal-frame", name: "Minimal", description: "Small dashed strip, black ink only — cheapest to print.", tag: "Ink saver", accent: "#1a1a1a", widthMm: 39, heightMm: 12.4, cols: 5 }),
  design({ id: "dark-band", name: "Dark", description: "Small strip, white code on black, yellow price.", tag: "Bold", accent: "#FACC15", widthMm: 39, heightMm: 12.4, cols: 5 }),
  design({ id: "coin", name: "Coin", description: "Round token with the price on top and the code across the middle.", tag: "Round", accent: "#B45309", widthMm: 31, heightMm: 31, cols: 6 }),
  design({ id: "hang-tag", name: "Hang Tag", description: "Tall tag with a punch hole, big price, code at the bottom.", tag: "Tall", accent: "#0F766E", widthMm: 30, heightMm: 44, cols: 6 }),
  design({ id: "wide-ticket", name: "Big Ticket", description: "Large ticket with how-to-connect steps for new customers.", tag: "Large", accent: "#1D4ED8", widthMm: 97, heightMm: 30, cols: 2 }),
  design({ id: "receipt", name: "Receipt", description: "Till-receipt style with dotted lines and a zigzag edge.", tag: "Receipt", accent: "#111111", widthMm: 62, heightMm: 32, cols: 3 }),
  design({ id: "pill", name: "Pill", description: "Rounded capsule with the price in a circle on the left.", tag: "Rounded", accent: "#BE185D", widthMm: 48, heightMm: 15, cols: 4 }),
];

/** Saved batches may name a design that no longer exists; they print as Minimal. */
export function normalizeDesign(id: string | null | undefined): PrintDesignId {
  return PRINT_DESIGNS.some((d) => d.id === id) ? (id as PrintDesignId) : "minimal-frame";
}

export function designSpec(id: string | null | undefined): PrintDesign {
  return PRINT_DESIGNS.find((d) => d.id === normalizeDesign(id))!;
}

type CardProps = {
  design: PrintDesignId | string;
  code: string;
  password?: string | null;
  packageName: string;
  price: string;
  businessName?: string;
  validity?: string;
  /** Position on the printed sheet (1, 2, 3 …). Left out on a single sample card. */
  number?: number;
};

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const SANS = "Arial, Helvetica, sans-serif";

/** Largest font (pt) that fits `text` in `widthMm` of monospace, capped at `maxPt`. */
function fitPt(text: string, widthMm: number, maxPt: number, spacingEm = 0) {
  const perCharMm = (0.6 + spacingEm) * 0.3528;
  return Math.max(4.5, Math.min(maxPt, widthMm / (Math.max(text.length, 1) * perCharMm)));
}

const exact: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };

function Card({ children, style, number, spec }: { children: ReactNode; style?: CSSProperties; number?: number; spec: PrintDesign }) {
  return (
    <div
      data-voucher-number={number}
      data-design={spec.id}
      style={{
        ...exact,
        width: `${spec.widthMm}mm`,
        height: `${spec.heightMm}mm`,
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

function Num({ n, color = "#111", bg = "transparent", size = 4.6 }: { n?: number; color?: string; bg?: string; size?: number }) {
  if (n === undefined) return null;
  return (
    <span data-testid="voucher-number" style={{ fontSize: `${size}pt`, fontWeight: 700, color, background: bg, padding: bg === "transparent" ? 0 : "0 0.6mm", borderRadius: "0.5mm", lineHeight: 1.2 }}>
      {n}
    </span>
  );
}

/** The login: one big code, or Username | Password side by side. */
function Login({ code, password, widthMm, maxPt, color = "#111", labelColor = "#666", center = false }: { code: string; password?: string | null; widthMm: number; maxPt: number; color?: string; labelColor?: string; center?: boolean }) {
  if (!password) {
    return (
      <span style={{ fontFamily: MONO, fontWeight: 800, letterSpacing: "0.08em", fontSize: `${fitPt(code, widthMm, maxPt, 0.08)}pt`, color, lineHeight: 1, whiteSpace: "nowrap" }}>
        {code}
      </span>
    );
  }
  const half = (widthMm - 1.5) / 2;
  const col = (label: string, value: string, testId: string) => (
    <div style={{ width: `${half}mm`, minWidth: 0, textAlign: center ? "center" : "left" }}>
      <div style={{ fontSize: "3.6pt", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: labelColor, lineHeight: 1.1 }}>{label}</div>
      <div data-testid={testId} style={{ fontFamily: MONO, fontWeight: 800, fontSize: `${fitPt(value, half, maxPt * 0.72)}pt`, color, lineHeight: 1.05, whiteSpace: "nowrap" }}>
        {value}
      </div>
    </div>
  );
  return (
    <div data-testid="voucher-login" style={{ display: "flex", gap: "1.5mm", alignItems: "flex-end", justifyContent: center ? "center" : "flex-start" }}>
      {col("Username", code, "voucher-username")}
      {col("Password", password, "voucher-password")}
    </div>
  );
}

const tiny = (size: number, extra?: CSSProperties): CSSProperties => ({ fontSize: `${size}pt`, lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...extra });
const col = (extra?: CSSProperties): CSSProperties => ({ display: "flex", flexDirection: "column", ...extra });
const row = (extra?: CSSProperties): CSSProperties => ({ display: "flex", alignItems: "center", ...extra });

export function VoucherCardPreview({ number, design: rawDesign, code, password = null, packageName, price, businessName = "HotspotPro", validity }: CardProps) {
  const spec = designSpec(rawDesign);
  const accent = spec.accent;
  const valid = validity ? `Valid for ${validity}` : "";

  // Coin: a round token.
  if (spec.id === "coin") {
    return (
      <Card spec={spec} number={number} style={{ borderRadius: "50%", border: `0.5mm solid ${accent}`, ...col({ alignItems: "center", justifyContent: "center", textAlign: "center", gap: "0.6mm" }) }}>
        <div style={{ ...exact, position: "absolute", inset: "1.2mm", borderRadius: "50%", border: `0.2mm dashed ${accent}` }} />
        <Num n={number} color="#fff" bg={accent} />
        <span style={tiny(7.5, { fontWeight: 900, color: accent })}>{price}</span>
        <Login code={code} password={password} widthMm={password ? 25 : 22} maxPt={10} center />
        <span style={tiny(4.4, { color: "#444", maxWidth: "20mm" })}>{packageName}</span>
        <span style={tiny(3.6, { fontWeight: 700, textTransform: "uppercase", color: accent, maxWidth: "16mm" })}>{businessName}</span>
      </Card>
    );
  }

  // Hang tag: tall, punch hole at the top, price big in the middle, code at the bottom.
  if (spec.id === "hang-tag") {
    return (
      <Card spec={spec} number={number} style={{ border: `0.3mm solid ${accent}`, borderRadius: "5mm 5mm 1.5mm 1.5mm", ...col({ alignItems: "center", textAlign: "center" }) }}>
        <div style={{ ...exact, width: "100%", background: accent, color: "#fff", ...col({ alignItems: "center", paddingTop: "1.8mm", paddingBottom: "1mm", gap: "0.6mm" }) }}>
          <div style={{ width: "3.2mm", height: "3.2mm", borderRadius: "50%", background: "#fff", border: "0.3mm solid #fff" }} />
          <span style={tiny(4.2, { fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", maxWidth: "26mm" })}>{businessName}</span>
        </div>
        <div style={col({ alignItems: "center", justifyContent: "center", flex: 1, gap: "0.4mm" })}>
          <span style={tiny(13, { fontWeight: 900, color: accent })}>{price}</span>
          <span style={tiny(5, { fontWeight: 700, maxWidth: "27mm" })}>{packageName}</span>
          {valid && <span style={tiny(4.2, { color: "#555", maxWidth: "27mm" })}>{valid}</span>}
        </div>
        <div style={{ width: "100%", borderTop: `0.3mm dashed ${accent}`, padding: "1mm 1mm 0.8mm", ...col({ alignItems: "center", gap: "0.4mm" }) }}>
          <Login code={code} password={password} widthMm={27} maxPt={10} center />
          <Num n={number} color="#fff" bg={accent} />
        </div>
      </Card>
    );
  }

  // Big ticket: wide, with a side panel and how-to-connect steps.
  if (spec.id === "wide-ticket") {
    return (
      <Card spec={spec} number={number} style={{ border: `0.4mm solid ${accent}`, borderRadius: "2mm", display: "flex" }}>
        <div style={{ ...exact, width: "26mm", background: accent, color: "#fff", padding: "2mm", ...col({ justifyContent: "space-between" }) }}>
          <span style={tiny(5.4, { fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em" })}>{businessName}</span>
          <div style={col({ gap: "0.5mm" })}>
            <span style={{ fontSize: "14pt", fontWeight: 900, lineHeight: 1 }}>{price}</span>
            <span style={tiny(5.6, { fontWeight: 700 })}>{packageName}</span>
            {valid && <span style={tiny(4.6, { opacity: 0.85 })}>{valid}</span>}
          </div>
          <div style={row()}>
            <Num n={number} color={accent} bg="#fff" size={5.4} />
          </div>
        </div>
        <div style={{ ...exact, width: 0, borderLeft: `0.4mm dashed ${accent}`, margin: "1.5mm 0" }} />
        <div style={{ flex: 1, minWidth: 0, padding: "2mm 3mm", ...col({ justifyContent: "space-between" }) }}>
          <span style={tiny(5, { fontWeight: 700, color: accent, textTransform: "uppercase", letterSpacing: "0.08em" })}>{password ? "Your login" : "Your voucher code"}</span>
          <div style={{ background: `${accent}12`, ...exact, borderRadius: "1.2mm", padding: "1.2mm 2mm" }}>
            <Login code={code} password={password} widthMm={58} maxPt={18} />
          </div>
          <span style={tiny(4.8, { color: "#333" })}>1. Connect to our Wi-Fi  ·  2. A login page opens  ·  3. Enter the {password ? "username and password" : "code"}</span>
        </div>
      </Card>
    );
  }

  // Receipt: till-receipt look, zigzag top edge, dotted rows.
  if (spec.id === "receipt") {
    const dotted: CSSProperties = { borderTop: "0.25mm dotted #555", margin: "0.6mm 0" };
    const line = (l: string, r: string, bold = false) => (
      <div style={row({ justifyContent: "space-between", fontFamily: MONO, fontSize: "5.2pt", fontWeight: bold ? 800 : 500, lineHeight: 1.25 })}>
        <span>{l}</span>
        <span style={{ maxWidth: "38mm", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r}</span>
      </div>
    );
    return (
      <Card spec={spec} number={number} style={{ background: "#fff", borderLeft: "0.25mm solid #999", borderRight: "0.25mm solid #999", borderBottom: "0.25mm solid #999", padding: "2.6mm 2.5mm 1.2mm" }}>
        <div
          style={{
            ...exact,
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "1.6mm",
            background: "linear-gradient(135deg, #fff 33%, transparent 33%) 0 0 / 2mm 2mm, linear-gradient(225deg, #fff 33%, transparent 33%) 0 0 / 2mm 2mm, #999",
          }}
        />
        <div style={row({ justifyContent: "space-between" })}>
          <span style={tiny(5.6, { fontFamily: MONO, fontWeight: 800, textTransform: "uppercase" })}>{businessName}</span>
          <span style={{ fontFamily: MONO, fontSize: "5pt" }}>{number !== undefined ? <>#<Num n={number} size={5} /></> : null}</span>
        </div>
        <div style={dotted} />
        <div style={row({ justifyContent: "center", padding: "0.4mm 0" })}>
          <Login code={code} password={password} widthMm={54} maxPt={13} center />
        </div>
        <div style={dotted} />
        {line("PACKAGE", packageName)}
        {valid ? line("VALID", validity ?? "") : null}
        {line("TOTAL", price, true)}
      </Card>
    );
  }

  // Pill: rounded capsule, price in a circle on the left.
  if (spec.id === "pill") {
    return (
      <Card spec={spec} number={number} style={{ borderRadius: "7.5mm", border: `0.4mm solid ${accent}`, ...row({ gap: "1.5mm", paddingRight: "4mm" }) }}>
        <div style={{ ...exact, width: "13.4mm", height: "13.4mm", marginLeft: "0.4mm", borderRadius: "50%", background: accent, color: "#fff", flexShrink: 0, ...col({ alignItems: "center", justifyContent: "center" }) }}>
          <span style={{ fontSize: "6.4pt", fontWeight: 900, lineHeight: 1, textAlign: "center" }}>{price}</span>
          <Num n={number} color="#fff" size={4.2} />
        </div>
        <div style={{ flex: 1, minWidth: 0, ...col({ gap: "0.3mm" }) }}>
          <span style={tiny(4, { fontWeight: 700, color: accent, textTransform: "uppercase" })}>{businessName}</span>
          <Login code={code} password={password} widthMm={28} maxPt={11} />
          <span style={tiny(4.4, { color: "#444" })}>{packageName}{valid ? ` · ${valid}` : ""}</span>
        </div>
      </Card>
    );
  }

  // Dark: small strip, white on black.
  if (spec.id === "dark-band") {
    return (
      <Card spec={spec} number={number} style={{ background: "#111", color: "#fff", padding: "0.6mm 1.2mm", ...col({ justifyContent: "space-between" }) }}>
        <div style={row({ justifyContent: "space-between" })}>
          <span style={tiny(4, { fontWeight: 700, textTransform: "uppercase", color: "#ddd" })}>{businessName}</span>
          <Num n={number} color="#111" bg={accent} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "1mm" }}>
          <Login code={code} password={password} widthMm={password ? 36 : 25} maxPt={11} color="#fff" labelColor="#aaa" />
          {!password && <span style={tiny(6.4, { fontWeight: 900, color: accent })}>{price}</span>}
        </div>
        <div style={row({ justifyContent: "space-between" })}>
          <span style={tiny(4.4, { color: accent })}>{packageName}</span>
          <span style={tiny(4.4, { color: password ? accent : "#ccc", fontWeight: password ? 800 : 400 })}>{password ? price : valid}</span>
        </div>
      </Card>
    );
  }

  // Minimal (default): small dashed strip, black ink only.
  return (
    <Card spec={spec} number={number} style={{ border: "0.3mm dashed #333", padding: "0.6mm 1.2mm", ...col({ justifyContent: "space-between" }) }}>
      <div style={row({ justifyContent: "space-between" })}>
        <span style={tiny(4, { color: "#333" })}>{businessName}</span>
        <Num n={number} />
      </div>
      <div style={row({ justifyContent: "center" })}>
        <Login code={code} password={password} widthMm={35} maxPt={11} />
      </div>
      <div style={row({ justifyContent: "center", gap: "1mm" })}>
        <span style={tiny(4.4)}>{packageName}</span>
        <span style={tiny(4.4)}>·</span>
        <span style={tiny(4.4, { fontWeight: 700 })}>{price}</span>
      </div>
    </Card>
  );
}
