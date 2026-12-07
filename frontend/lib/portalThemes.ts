// Captive portal templates: one set of design tokens per template, used by the dashboard gallery,
// the live preview and the real customer portal (/portal). The backend keeps the accent and page
// colours of each in step (hotspotPages.ts TEMPLATE_COLORS) for the router's own fallback login page.

export type PortalTemplateKey =
  | "Classic"
  | "Dark"
  | "Ocean Blue"
  | "Sunset"
  | "Midnight Glass"
  | "Aurora"
  | "Minimal Mono"
  | "Emerald Fresh"
  | "Royal Gold"
  | "Coral Pop"
  | "Kente"
  | "Neon Night"
  | "Cafe Latte"
  | "Skyline";

export type PortalTheme = {
  key: PortalTemplateKey;
  description: string;
  tag: string;
  /** Full CSS background for the page behind the card. */
  pageBg: string;
  /** Header band / hero area of the card. */
  headerBg: string;
  headerInk: string;
  card: string;
  cardBorder: string;
  /** Pale tint of the accent (chips, soft panels). */
  soft: string;
  accent: string;
  accentStrong: string;
  /** Text on the accent (buttons). */
  onAccent: string;
  /** Links and accent-coloured text, when the accent itself is too pale to read on white. */
  link?: string;
  ink: string;
  muted: string;
  line: string;
  radius: string;
  buttonRadius: string;
  font: string;
  dark: boolean;
  /** Extra card treatment. */
  cardStyle: "plain" | "glass" | "glow" | "stripe";
  isNew?: boolean;
};

const SANS = '"Inter", "Segoe UI", system-ui, sans-serif';

export const PORTAL_THEMES: PortalTheme[] = [
  {
    key: "Classic", tag: "Default", description: "Clean white card on a warm page with sunny yellow buttons.",
    pageBg: "#fffbeb", headerBg: "#facc15", headerInk: "#18181b", card: "#ffffff", cardBorder: "#eee9d6", soft: "#fef9c3",
    accent: "#facc15", accentStrong: "#eab308", onAccent: "#18181b", link: "#a16207", ink: "#18181b", muted: "#71717a", line: "#ddd5bb",
    radius: "28px", buttonRadius: "12px", font: SANS, dark: false, cardStyle: "plain",
  },
  {
    key: "Dark", tag: "Dark", description: "Sleek dark theme with green accents.",
    pageBg: "#0b0f0e", headerBg: "#111816", headerInk: "#e6fff4", card: "#141b19", cardBorder: "#22302c", soft: "#13261f",
    accent: "#10b981", accentStrong: "#059669", onAccent: "#04140d", ink: "#e6fff4", muted: "#8aa39a", line: "#2b3a35",
    radius: "24px", buttonRadius: "12px", font: SANS, dark: true, cardStyle: "plain",
  },
  {
    key: "Ocean Blue", tag: "Bright", description: "Fresh blue theme with a deep ocean header.",
    pageBg: "linear-gradient(180deg,#e0f2fe 0%,#f0f9ff 100%)", headerBg: "linear-gradient(135deg,#0369a1,#0ea5e9)", headerInk: "#ffffff",
    card: "#ffffff", cardBorder: "#bae6fd", soft: "#e0f2fe", accent: "#0284c7", accentStrong: "#0369a1", onAccent: "#ffffff",
    ink: "#0c4a6e", muted: "#64748b", line: "#bae6fd", radius: "24px", buttonRadius: "14px", font: SANS, dark: false, cardStyle: "plain",
  },
  {
    key: "Sunset", tag: "Warm", description: "Warm amber-to-coral sunset with a soft cream card.",
    pageBg: "linear-gradient(160deg,#fde68a 0%,#fdba74 50%,#fb7185 100%)", headerBg: "linear-gradient(135deg,#f59e0b,#f43f5e)", headerInk: "#ffffff",
    card: "#fffbf5", cardBorder: "#fed7aa", soft: "#fff1e6", accent: "#ea580c", accentStrong: "#c2410c", onAccent: "#ffffff",
    ink: "#7c2d12", muted: "#9a6b50", line: "#fed7aa", radius: "26px", buttonRadius: "14px", font: SANS, dark: false, cardStyle: "plain",
  },
  {
    key: "Midnight Glass", tag: "Glass", description: "Frosted glass card floating over a deep night gradient.", isNew: true,
    pageBg: "radial-gradient(circle at 20% 10%,#1e3a8a 0%,#0f172a 45%,#020617 100%)", headerBg: "rgba(255,255,255,0.06)", headerInk: "#e0f2fe",
    card: "rgba(15,23,42,0.55)", cardBorder: "rgba(148,163,184,0.25)", soft: "rgba(56,189,248,0.12)", accent: "#38bdf8", accentStrong: "#0ea5e9",
    onAccent: "#04111d", ink: "#e2e8f0", muted: "#94a3b8", line: "rgba(148,163,184,0.3)", radius: "28px", buttonRadius: "999px",
    font: SANS, dark: true, cardStyle: "glass",
  },
  {
    key: "Aurora", tag: "Gradient", description: "Northern-lights gradient in violet and teal, crisp white card.", isNew: true,
    pageBg: "linear-gradient(135deg,#7c3aed 0%,#2563eb 45%,#14b8a6 100%)", headerBg: "linear-gradient(135deg,#7c3aed,#14b8a6)", headerInk: "#ffffff",
    card: "#ffffff", cardBorder: "#ede9fe", soft: "#f5f3ff", accent: "#7c3aed", accentStrong: "#6d28d9", onAccent: "#ffffff",
    ink: "#2e1065", muted: "#6b7280", line: "#ddd6fe", radius: "30px", buttonRadius: "16px", font: '"Poppins", "Segoe UI", system-ui, sans-serif',
    dark: false, cardStyle: "plain",
  },
  {
    key: "Minimal Mono", tag: "Minimal", description: "Black and white, square corners, nothing extra. Very fast to read.", isNew: true,
    pageBg: "#fafafa", headerBg: "#ffffff", headerInk: "#0a0a0a", card: "#ffffff", cardBorder: "#0a0a0a", soft: "#f4f4f4",
    accent: "#0a0a0a", accentStrong: "#262626", onAccent: "#ffffff", ink: "#0a0a0a", muted: "#6b6b6b", line: "#d4d4d4",
    radius: "4px", buttonRadius: "2px", font: '"Helvetica Neue", Arial, sans-serif', dark: false, cardStyle: "plain",
  },
  {
    key: "Emerald Fresh", tag: "Fresh", description: "Mint page, emerald buttons and pill shapes. Calm and friendly.", isNew: true,
    pageBg: "linear-gradient(180deg,#ecfdf5 0%,#d1fae5 100%)", headerBg: "#059669", headerInk: "#ffffff", card: "#ffffff",
    cardBorder: "#a7f3d0", soft: "#ecfdf5", accent: "#059669", accentStrong: "#047857", onAccent: "#ffffff", ink: "#064e3b",
    muted: "#4b6b60", line: "#a7f3d0", radius: "32px", buttonRadius: "999px", font: '"Nunito", "Segoe UI", system-ui, sans-serif',
    dark: false, cardStyle: "plain",
  },
  {
    key: "Royal Gold", tag: "Premium", description: "Charcoal and gold for hotels, lounges and premium spots.", isNew: true,
    pageBg: "linear-gradient(180deg,#18181b 0%,#09090b 100%)", headerBg: "linear-gradient(135deg,#27272a,#18181b)", headerInk: "#fde68a",
    card: "#1c1c1f", cardBorder: "#3f3f46", soft: "#2a2414", accent: "#d4a017", accentStrong: "#b8860b", onAccent: "#1a1203",
    ink: "#fafaf9", muted: "#a8a29e", line: "#3f3f46", radius: "18px", buttonRadius: "10px",
    font: '"Georgia", "Times New Roman", serif', dark: true, cardStyle: "plain",
  },
  {
    key: "Coral Pop", tag: "Playful", description: "Peach and coral with big rounded corners. Fun for cafés and campuses.", isNew: true,
    pageBg: "linear-gradient(180deg,#fff1eb 0%,#ffe4d6 100%)", headerBg: "#ff6b6b", headerInk: "#ffffff", card: "#ffffff",
    cardBorder: "#ffd5c2", soft: "#fff1eb", accent: "#ff6b6b", accentStrong: "#e85555", onAccent: "#ffffff", ink: "#5b1f1f",
    muted: "#9a6a62", line: "#ffd5c2", radius: "36px", buttonRadius: "20px", font: '"Poppins", "Segoe UI", system-ui, sans-serif',
    dark: false, cardStyle: "plain",
  },
  {
    key: "Kente", tag: "Ghana", description: "Bold gold, green and red Kente stripes on a warm card.", isNew: true,
    pageBg: "#fdf6e3", headerBg: "repeating-linear-gradient(90deg,#d4a017 0 22px,#0b7a3b 22px 34px,#c8102e 34px 46px,#111111 46px 52px)",
    headerInk: "#ffffff", card: "#fffdf7", cardBorder: "#e9d8a6", soft: "#fbf3dc", accent: "#0b7a3b", accentStrong: "#08602e", onAccent: "#ffffff",
    ink: "#3b2a06", muted: "#7a6a45", line: "#e9d8a6", radius: "20px", buttonRadius: "12px", font: SANS, dark: false, cardStyle: "stripe",
  },
  {
    key: "Neon Night", tag: "Night", description: "Black with electric lime glow. Stands out in bars and game centres.", isNew: true,
    pageBg: "radial-gradient(circle at 50% 0%,#1a2e05 0%,#050505 60%)", headerBg: "#0a0a0a", headerInk: "#bef264", card: "#0d0d0d",
    cardBorder: "#365314", soft: "#141f06", accent: "#a3e635", accentStrong: "#84cc16", onAccent: "#0a0a0a", ink: "#ecfccb",
    muted: "#9ca38f", line: "#2a3a12", radius: "22px", buttonRadius: "12px", font: '"Roboto Mono", Consolas, monospace', dark: true, cardStyle: "glow",
  },
  {
    key: "Cafe Latte", tag: "Cozy", description: "Cream and coffee tones with a classic serif. Made for cafés and restaurants.", isNew: true,
    pageBg: "linear-gradient(180deg,#f5ebe0 0%,#ede0d4 100%)", headerBg: "#6f4e37", headerInk: "#fdf8f3", card: "#fffaf5",
    cardBorder: "#e3d5ca", soft: "#f5ebe0", accent: "#8b5e3c", accentStrong: "#6f4e37", onAccent: "#ffffff", ink: "#3e2723",
    muted: "#8d7b6d", line: "#e3d5ca", radius: "22px", buttonRadius: "10px", font: '"Georgia", "Times New Roman", serif', dark: false, cardStyle: "plain",
  },
  {
    key: "Skyline", tag: "Open", description: "Bright sky gradient with a city-style header. Airy and modern.", isNew: true,
    pageBg: "linear-gradient(180deg,#60a5fa 0%,#93c5fd 35%,#f8fafc 70%)", headerBg: "linear-gradient(180deg,#1d4ed8,#3b82f6)", headerInk: "#ffffff",
    card: "#ffffff", cardBorder: "#dbeafe", soft: "#eff6ff", accent: "#1d4ed8", accentStrong: "#1e40af", onAccent: "#ffffff", ink: "#0f172a",
    muted: "#64748b", line: "#cbd5e1", radius: "26px", buttonRadius: "14px", font: '"Lato", "Segoe UI", system-ui, sans-serif', dark: false, cardStyle: "plain",
  },
];

export function portalTheme(key: string | null | undefined): PortalTheme {
  return PORTAL_THEMES.find((t) => t.key === key) ?? PORTAL_THEMES[0];
}

/** The template's tokens, with the owner's own accent colour on top when one is set. */
export type ThemeExtras = {
  /** Page background colour behind the card. */
  page?: string | null;
  /** Header band colour. */
  header?: string | null;
  /** Main text colour. */
  ink?: string | null;
  /** Corner style: "" = the template's own. */
  corner?: string | null;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

/** White or near-black, whichever reads better on the given colour. */
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#111111" : "#ffffff";
}

const CORNERS: Record<string, { radius: string; buttonRadius: string }> = {
  square: { radius: "6px", buttonRadius: "6px" },
  rounded: { radius: "20px", buttonRadius: "12px" },
  round: { radius: "32px", buttonRadius: "999px" },
};

export function themeWithOverrides(key: string | null | undefined, accentOverride?: string | null, extras: ThemeExtras = {}): PortalTheme {
  let theme = portalTheme(key);
  // The stock default blue is not an override: otherwise every template would look like Classic.
  const raw = (accentOverride ?? "").trim();
  const accent = HEX.test(raw) && raw.toLowerCase() !== "#2563eb" ? raw : null;
  if (accent) theme = { ...theme, accent, accentStrong: accent, onAccent: inkOn(accent), link: undefined };
  const page = (extras.page ?? "").trim();
  // The stock pale blue is the old default, not the owner's choice.
  if (HEX.test(page) && page.toLowerCase() !== "#eff6ff") theme = { ...theme, pageBg: page };
  const header = (extras.header ?? "").trim();
  if (HEX.test(header)) theme = { ...theme, headerBg: header, headerInk: inkOn(header) };
  const ink = (extras.ink ?? "").trim();
  if (HEX.test(ink)) theme = { ...theme, ink };
  const corner = CORNERS[(extras.corner ?? "").toLowerCase()];
  if (corner) theme = { ...theme, ...corner };
  return theme;
}

/** CSS variables for a theme (set on the portal's root element). */
export function themeVars(t: PortalTheme): Record<string, string> {
  return {
    "--pt-page": t.pageBg,
    "--pt-header": t.headerBg,
    "--pt-header-ink": t.headerInk,
    "--pt-card": t.card,
    "--pt-card-border": t.cardBorder,
    "--pt-soft": t.soft,
    "--pt-accent": t.accent,
    "--pt-accent-strong": t.accentStrong,
    "--pt-on-accent": t.onAccent,
    "--pt-link": t.link ?? t.accent,
    "--pt-ink": t.ink,
    "--pt-muted": t.muted,
    "--pt-line": t.line,
    "--pt-radius": t.radius,
    "--pt-btn-radius": t.buttonRadius,
    "--pt-font": t.font,
  };
}

/**
 * The portal page was built with a fixed palette; these rules re-colour it from the theme variables
 * inside [data-pt]. Selectors are assembled at run time from (utility, colour) pairs, so this source
 * file never contains class-like text that the style scanner would try to turn into CSS.
 */
function sel(utility: string, hex: string, state = "") {
  const bs = String.fromCharCode(92); // a CSS escape backslash
  const prefix = state ? `${state}${bs}:` : "";
  const pseudo = state ? `:${state}` : "";
  return `[data-pt] .${prefix}${utility}-${bs}[${bs}#${hex}${bs}]${pseudo}`;
}
function rule(selectors: string[], body: string) {
  return `${selectors.join(",")}{${body}}`;
}

export const PORTAL_THEME_CSS = [
  "[data-pt]{font-family:var(--pt-font);background:var(--pt-page)!important;color:var(--pt-ink)!important}",
  // The site's theme colours (bg-primary, text-ink, border-line...) take the template's colours inside the portal.
  "[data-pt]{--hp-primary:var(--pt-accent);--hp-primary-hover:var(--pt-accent-strong);--hp-on-primary:var(--pt-on-accent);--hp-focus:var(--pt-accent);--hp-link:var(--pt-link);--hp-chart:var(--pt-accent);--hp-tint:var(--pt-soft);--hp-tint-line:var(--pt-line);--hp-ink:var(--pt-ink);--hp-ink-2:var(--pt-muted);--hp-muted:var(--pt-muted);--hp-faint:var(--pt-muted);--hp-line:var(--pt-line);--hp-line-soft:var(--pt-line);--hp-line-strong:var(--pt-line)}",
  "[data-pt][data-pt-dark]{--hp-surface:var(--pt-card);--hp-soft:var(--pt-card);--hp-soft-2:var(--pt-card)}",
  "[data-pt] .pt-card{background:var(--pt-card)!important;border-color:var(--pt-card-border)!important;border-radius:var(--pt-radius)!important}",
  '[data-pt][data-pt-style="glass"] .pt-card{backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 30px 80px rgba(0,0,0,.45)!important}',
  '[data-pt][data-pt-style="glow"] .pt-card{box-shadow:0 0 0 1px var(--pt-card-border),0 0 40px rgba(163,230,53,.18)!important}',
  "[data-pt] .pt-header{background:var(--pt-header)!important;border-color:var(--pt-card-border)!important}",
  "[data-pt] .pt-header,[data-pt] .pt-header *{color:var(--pt-header-ink)!important}",
  '[data-pt][data-pt-style="stripe"] .pt-header{min-height:76px}',
  '[data-pt][data-pt-style="stripe"] .pt-header .pt-brand{background:rgba(0,0,0,.55);border-radius:12px;padding:4px 10px}',
  rule([sel("text", "2563eb"), sel("text", "1d4ed8"), sel("text", "2563eb", "hover")], "color:var(--pt-accent)!important"),
  rule([sel("bg", "2563eb")], "background-color:var(--pt-accent)!important;color:var(--pt-on-accent)!important"),
  rule([sel("bg", "1d4ed8"), sel("bg", "1d4ed8", "hover")], "background-color:var(--pt-accent-strong)!important;color:var(--pt-on-accent)!important"),
  rule([sel("border", "2563eb"), sel("border", "2563eb", "hover")], "border-color:var(--pt-accent)!important"),
  rule([sel("bg", "eff6ff"), sel("bg", "f3f1ec")], "background-color:var(--pt-soft)!important"),
  rule([sel("text", "1e3a8a"), sel("text", "1a1a1a")], "color:var(--pt-ink)!important"),
  rule([sel("text", "737373"), sel("text", "525252"), sel("text", "a3a3a3")], "color:var(--pt-muted)!important"),
  rule([sel("border", "e6e6e6"), sel("border", "d4d4d4"), sel("border", "f4f4f4"), sel("border", "f3f1ec")], "border-color:var(--pt-line)!important"),
  "[data-pt] button.rounded-xl,[data-pt] a.rounded-xl{border-radius:var(--pt-btn-radius)!important}",
  rule(["[data-pt][data-pt-dark] .bg-white", sel("bg", "ffffff").replace("[data-pt]", "[data-pt][data-pt-dark]"), sel("bg", "f4f4f4").replace("[data-pt]", "[data-pt][data-pt-dark]")], "background-color:var(--pt-card)!important"),
  "[data-pt][data-pt-dark] input,[data-pt][data-pt-dark] select,[data-pt][data-pt-dark] textarea{background-color:rgba(255,255,255,.04)!important;color:var(--pt-ink)!important;border-color:var(--pt-line)!important}",
  "[data-pt][data-pt-dark] input::placeholder{color:var(--pt-muted)!important}",
  // The owner picked their own header colour: everything in it uses the readable ink for that colour.
  "[data-pt][data-pt-own-header] .pt-header,[data-pt][data-pt-own-header] .pt-header *{color:var(--pt-header-ink)!important;border-color:currentColor!important}",
].join("\n");
