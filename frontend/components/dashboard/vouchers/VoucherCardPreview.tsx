"use client";

export type PrintDesignId = "micro-strip" | "classic-card" | "bold-ribbon" | "minimal-frame";

export const PRINT_DESIGNS: Array<{
  id: PrintDesignId;
  name: string;
  description: string;
  tags: string[];
  accent: string;
}> = [
  {
    id: "micro-strip",
    name: "Micro Strip",
    description: "Dense horizontal strip — the most codes per printed page.",
    tags: ["100 / page", "Lowest cost"],
    accent: "#1a1a1a",
  },
  {
    id: "classic-card",
    name: "Classic Card",
    description: "A clean bordered card with your brand color across the top.",
    tags: ["48 / page", "Most readable"],
    accent: "#1a1a1a",
  },
  {
    id: "bold-ribbon",
    name: "Bold Ribbon",
    description: "A diagonal ribbon badge makes the package pop at a glance.",
    tags: ["54 / page", "Eye-catching"],
    accent: "#1a1a1a",
  },
  {
    id: "minimal-frame",
    name: "Minimal Frame",
    description: "Thin outline, monospace code, nothing extra.",
    tags: ["60 / page", "Minimalist"],
    accent: "#1a1a1a",
  },
];

type CardProps = {
  design: PrintDesignId;
  code: string;
  password?: string | null;
  packageName: string;
  price: string;
  businessName?: string;
  /** Position on the printed sheet (1, 2, 3 …). Always shown on print/PDF cards. */
  number?: number;
};

function NumberBadge({ number }: { number: number }) {
  return (
    <span
      data-testid="voucher-number"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
      className="inline-flex shrink-0 items-center rounded border border-focus bg-surface px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-ink"
    >
      {number}
    </span>
  );
}

/** Username on top, password below it, each clearly labelled. Only used when the voucher has a password. */
function LoginLines({ code, password, size = "text-lg", align = "center" }: { code: string; password: string; size?: string; align?: "center" | "left" }) {
  const row = (label: string, value: string, testId: string) => (
    <div className={align === "center" ? "text-center" : "text-left"}>
      <p className="text-[9px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p data-testid={testId} className={`font-mono ${size} font-black leading-tight text-ink`}>{value}</p>
    </div>
  );
  return (
    <div className="space-y-1.5" data-testid="voucher-login">
      {row("Username", code, "voucher-username")}
      {row("Password", password, "voucher-password")}
    </div>
  );
}

export function VoucherCardPreview({
  number,
  design,
  code,
  password = null,
  packageName,
  price,
  businessName = "HotspotPro",
}: CardProps) {
  const accent = PRINT_DESIGNS.find((d) => d.id === design)?.accent ?? "#1a1a1a";
  const num = number !== undefined ? <NumberBadge number={number} /> : null;

  if (design === "classic-card") {
    return (
      <div className="relative w-56 overflow-hidden rounded-xl border-2 bg-surface shadow-sm" style={{ borderColor: accent }} data-voucher-number={number}>
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-white" style={{ background: accent }}>
          <span className="truncate">{businessName}</span>
          {num}
        </div>
        <div className="px-4 py-4 text-center">
          {password ? (
            <LoginLines code={code} password={password} />
          ) : (
            <p className="font-mono text-xl font-black text-ink">{code}</p>
          )}
          <p className="mt-2 text-xs font-semibold text-ink-2">{packageName}</p>
          <p className="text-xs text-muted">{price}</p>
        </div>
      </div>
    );
  }

  if (design === "bold-ribbon") {
    return (
      <div className="relative w-56 overflow-hidden rounded-xl border border-line-soft bg-surface p-4 text-center shadow-sm" data-voucher-number={number}>
        <div className="absolute left-2 top-2 z-10">{num}</div>
        <div
          className="absolute -right-10 top-3 w-32 rotate-45 py-1 text-center text-[9px] font-bold uppercase text-white"
          style={{ background: accent }}
        >
          {packageName}
        </div>
        {password ? (
          <div className="mt-6">
            <LoginLines code={code} password={password} />
          </div>
        ) : (
          <p className="mt-6 font-mono text-xl font-black text-ink">{code}</p>
        )}
        <p className="mt-2 text-xs font-semibold" style={{ color: accent }}>
          {price}
        </p>
        <p className="text-[10px] text-faint">{businessName}</p>
      </div>
    );
  }

  if (design === "minimal-frame") {
    return (
      <div className="w-56 rounded-lg border border-dashed p-4 text-center" style={{ borderColor: accent }} data-voucher-number={number}>
        <div className="mb-2 flex justify-end">{num}</div>
        {password ? (
          <LoginLines code={code} password={password} size="text-base" />
        ) : (
          <p className="font-mono text-lg font-bold tracking-wider text-ink">{code}</p>
        )}
        <div className="mt-2 flex items-center justify-center gap-2 text-[10px] text-muted">
          <span>{packageName}</span>
          <span>·</span>
          <span>{price}</span>
        </div>
      </div>
    );
  }

  // micro-strip (default)
  return (
    <div className="w-56 overflow-hidden rounded-lg border border-line-soft bg-surface shadow-sm" data-voucher-number={number}>
      <div className="flex items-center justify-between gap-2 px-3 py-1" style={{ background: `${accent}15` }}>
        <span className="truncate text-[9px] font-bold uppercase" style={{ color: accent }}>
          {businessName}
        </span>
        <div className="flex items-center gap-1.5">
          {num}
          <span className="text-[9px] font-bold" style={{ color: accent }}>
            {price}
          </span>
        </div>
      </div>
      <div className="px-3 py-2.5">
        {password ? (
          <LoginLines code={code} password={password} size="text-sm" align="left" />
        ) : (
          <p className="font-mono text-base font-black text-ink">{code}</p>
        )}
        <p className="text-[9px] text-faint">{packageName}</p>
      </div>
    </div>
  );
}
