"use client";

// Voucher cards for printing. Four designs, each with its own shape and size; the print sheet
// lays them out on A4 using each design's size (widthMm × heightMm, `cols` across). Sizes are in
// mm/pt so the printout matches the preview exactly. A username-and-password voucher shows the
// two side by side (Username | Password); a code-only voucher shows just the code.

import type { CSSProperties, ReactNode } from "react";

export type PrintDesignId = "minimal-frame" | "dark-band" | "wide-ticket" | "receipt";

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
  design({ id: "minimal-frame", name: "Minimal", description: "Small dashed strip, black ink only — cheapest to print.", tag: "Ink saver", accent: "#1a1a1a", widthMm: 39, heightMm: 14.4, cols: 5 }),
  design({ id: "dark-band", name: "Dark", description: "Small strip, white code on black, yellow price.", tag: "Bold", accent: "#FACC15", widthMm: 39, heightMm: 14.4, cols: 5 }),
  design({ id: "wide-ticket", name: "Big Ticket", description: "Large ticket with how-to-connect steps for new customers.", tag: "Large", accent: "#1D4ED8", widthMm: 97, heightMm: 30, cols: 2 }),
  design({ id: "receipt", name: "Receipt", description: "Till-receipt style with dotted lines and a zigzag edge.", tag: "Receipt", accent: "#111111", widthMm: 62, heightMm: 36, cols: 3 }),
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
  /** Typed in the browser, it opens the login page when that does not open by itself ("http://shop"). */
  address?: string;
  /** "Powered by HotspotPro", for a business without its own brand. */
  brand?: boolean;
  /** The web address, very small, a few times on the card (Super admin → Settings). */
  watermark?: boolean;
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
        isolation: "isolate", // the watermark (z-index -1) stays behind the text and above the background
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

const POWERED = "Powered by HotspotPro";
const SITE = "hotspotpro.jomolin.com";

/** The web address, very small and a few times over, in the open places around the text: it can be read, and so can the code. */
function Watermark({ show, size, at, color = "#111" }: { show?: boolean; size: number; /** Middle of each copy, in % of the card. */ at: [number, number][]; color?: string }) {
  if (!show) return null;
  return (
    <span aria-hidden="true" data-testid="voucher-watermark" style={{ position: "absolute", inset: 0, zIndex: -1, pointerEvents: "none" }}>
      {at.map(([x, y]) => (
        <span key={`${x}-${y}`} style={{ ...exact, position: "absolute", left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%) rotate(-6deg)", color, opacity: 0.42, fontSize: `${size}pt`, fontWeight: 600, lineHeight: 1, whiteSpace: "nowrap" }}>{SITE}</span>
      ))}
    </span>
  );
}

/** The last line of a small card: the login address, and who made it. */
function Foot({ address, brand, widthMm, pt, color, brandColor, mono = false }: { address?: string; brand?: boolean; widthMm: number; pt: number; color: string; brandColor: string; mono?: boolean }) {
  if (!address && !brand) return null;
  const small = pt * 0.78;
  const room = widthMm - (brand ? POWERED.length * small * 0.19 + 1 : 0);
  return (
    <div style={{ display: "flex", justifyContent: address ? "space-between" : "center", alignItems: "baseline", gap: "1mm", lineHeight: 1.15, whiteSpace: "nowrap", fontFamily: mono ? MONO : SANS }}>
      {address && <span data-testid="voucher-address" style={{ fontSize: `${Math.max(2.6, Math.min(pt, room / (address.length * 0.2)))}pt`, fontWeight: 700, color }}>{address}</span>}
      {brand && <span data-testid="voucher-powered" style={{ fontSize: `${small}pt`, color: brandColor, fontFamily: SANS }}>{POWERED}</span>}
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

export function VoucherCardPreview({ number, design: rawDesign, code, password = null, packageName, price, businessName = "", validity, address, brand, watermark }: CardProps) {
  const spec = designSpec(rawDesign);
  const accent = spec.accent;
  const valid = validity ? `Valid for ${validity}` : "";

  // Big ticket: wide, with a side panel and how-to-connect steps.
  if (spec.id === "wide-ticket") {
    return (
      <Card spec={spec} number={number} style={{ border: `0.4mm solid ${accent}`, borderRadius: "2mm", display: "flex" }}>
        <Watermark show={watermark} size={4} at={[[68, 10], [88, 31], [47, 62], [88, 62]]} />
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
          <span style={tiny(4.8, { color: "#333" })}>1. Connect to our Wi-Fi  ·  2. A login page opens  ·  3. Enter {password ? "your login" : "the code"}</span>
          {(address || brand) && (
            <div style={row({ justifyContent: "space-between", gap: "2mm" })}>
              {address ? <span style={tiny(4.8, { color: "#333" })}>No login page? Open <b data-testid="voucher-address">{address}</b></span> : <span />}
              {brand && <span data-testid="voucher-powered" style={tiny(3.8, { color: "#777", flexShrink: 0 })}>{POWERED}</span>}
            </div>
          )}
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
        <Watermark show={watermark} size={3.4} at={[[50, 13], [50, 47], [50, 82]]} />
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
        {address && line("LOGIN PAGE", address)}
        {brand && <div data-testid="voucher-powered" style={tiny(4, { textAlign: "center", color: "#777", marginTop: "0.4mm" })}>{POWERED}</div>}
      </Card>
    );
  }

  // Dark: small strip, white on black.
  if (spec.id === "dark-band") {
    return (
      <Card spec={spec} number={number} style={{ background: "#111", color: "#fff", padding: "0.6mm 1.2mm", ...col({ justifyContent: "space-between" }) }}>
        <Watermark show={watermark} size={2.8} at={password ? [[52, 13], [50, 68]] : [[52, 13], [78, 30], [50, 68]]} color="#fff" />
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
        <Foot address={address} brand={brand} widthMm={36} pt={4.2} color="#fff" brandColor="#bbb" />
      </Card>
    );
  }

  // Minimal (default): small dashed strip, black ink only.
  return (
    <Card spec={spec} number={number} style={{ border: "0.3mm dashed #333", padding: "0.6mm 1.2mm", ...col({ justifyContent: "space-between" }) }}>
      <Watermark show={watermark} size={2.8} at={[[62, 13], [16, 70], [84, 70]]} />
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
      <Foot address={address} brand={brand} widthMm={36} pt={4.2} color="#111" brandColor="#555" />
    </Card>
  );
}
