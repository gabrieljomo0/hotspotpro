"use client";

import { isPaidSale } from "@/components/dashboard/shared/sale";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { sym } from "@/components/dashboard/shared/currency";
import { BarChart3, LineChart as LineIcon } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useDashboard } from "../context/DashboardContext";
import { useDashboardScope } from "./useDashboardScope";
import { priceLookup, revenueByRouterBetween, revenueInBars } from "./revenueSeries";
import { bucketsFor } from "../revenue/PeriodCharts";
import { periodLabel } from "../agents/directory/revenuePeriod";

type Metric = "revenue" | "router-revenue";

const METRICS: Array<{ key: Metric; label: string; unit: string; color: string }> = [
  { key: "revenue", label: "Total Revenue", unit: "CUR", color: "var(--hp-chart)" },
  { key: "router-revenue", label: "Revenue per Router", unit: "CUR", color: "var(--hp-chart)" },
];

type Shape = "line" | "bar";
const SHAPE_KEY = "hotspotpro:home-chart-shape";
const SHAPES = [{ key: "line", label: "Line", Icon: LineIcon }, { key: "bar", label: "Bar", Icon: BarChart3 }] as const;
const noChanges = () => () => {};
/** The look chosen last on this device. */
function savedShape(): Shape {
  try { return window.localStorage.getItem(SHAPE_KEY) === "bar" ? "bar" : "line"; } catch { return "line"; }
}

export function RevenueChart() {
  // The date comes from the one picker at the top of the dashboard.
  const { packages, voucherBatches, dashboardPeriod: period } = useDashboard();
  // Everything below follows the dashboard filter (everything, by default).
  const { sales: vouchers, routers: scopedRouters, allRouters, resolved } = useDashboardScope();
  const [metric, setMetric] = useState<Metric>("revenue");

  const saved = useSyncExternalStore(noChanges, savedShape, () => "line" as Shape);
  const [picked, setShape] = useState<Shape | null>(null);
  const shape = picked ?? saved;
  function pickShape(next: Shape) {
    setShape(next);
    try { window.localStorage.setItem(SHAPE_KEY, next); } catch { /* private window: only for now */ }
  }

  const activeMetric = METRICS.find((m) => m.key === metric) ?? METRICS[0];


  const priceByPackage = useMemo(() => priceLookup(packages), [packages]);

  // Revenue is REAL: used vouchers at their package price (the same
  // definition as the Revenue card above), inside the dashboard filter.
  const firstMs = useMemo(() => vouchers.reduce<number | undefined>((m, v) => (isPaidSale(v) && (m === undefined || saleTimeMs(v) < m) ? saleTimeMs(v) : m), undefined), [vouchers]);
  // Worked out every render so a change in Revenue Settings (day start, week start) shows at once.
  const bars = bucketsFor(period, undefined, firstMs);
  const isHourly = bars.length === 24 && (period.kind === "today" || period.kind === "yesterday" || period.kind === "day");
  const realRevenue = revenueInBars(vouchers, priceByPackage, bars);
  // An agent's sales can land on any router, so their view lists every router.
  const routerRevenueData = revenueByRouterBetween(
    vouchers,
    voucherBatches,
    resolved.agentId ? allRouters : scopedRouters,
    priceByPackage,
    bars[0]?.start ?? 0,
    bars[bars.length - 1]?.end ?? 0,
  );

  const isRouterBreakdown = metric === "router-revenue";
  const chartData = isRouterBreakdown ? routerRevenueData : realRevenue;
  const noSalesHere = chartData.every((point) => point.value === 0);

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]  ">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 ">
        <div className="flex flex-wrap gap-1.5">
          {METRICS.map((item) => (
            <button
              type="button"
              key={item.key}
              onClick={() => setMetric(item.key)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                metric === item.key
                  ? "bg-soft text-ink"
                  : "text-muted hover:bg-surface"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Chart type" className="flex rounded-lg border border-line p-0.5">
          {SHAPES.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={shape === key}
              data-testid={`chart-${key}`}
              onClick={() => pickShape(key)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${shape === key ? "bg-primary text-on-primary" : "text-muted hover:bg-soft"}`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      <p className="px-5 pt-3 text-[11px] font-semibold text-ink" data-testid="home-chart-label">{periodLabel(period)}</p>
      <p className="px-5 pt-1 text-[11px] text-faint">
        Drag the bottom-right corner to resize this chart.
      </p>
      {resolved.filtered && (
        <p data-testid="chart-scope" className="px-5 pt-1 text-[11px] font-semibold text-ink">
          Showing: {resolved.label}
        </p>
      )}
      {noSalesHere && (
        <p data-testid="chart-empty" className="px-5 pt-1 text-[11px] text-faint">
          No sales in this period{resolved.filtered ? " for this view" : ""}.
        </p>
      )}

      <div className="h-[300px] min-h-[220px] resize-y overflow-hidden p-4">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData}>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              stroke="var(--hp-line)"
              opacity={0.7}
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              interval={isRouterBreakdown ? 0 : isHourly ? 2 : "preserveStartEnd"}
              tick={{ fontSize: 11, fill: "var(--hp-muted)" }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "var(--hp-muted)" }}
            />
            <Tooltip
              cursor={shape === "bar" ? { fill: "var(--hp-soft)" } : { stroke: "var(--hp-line)" }}
              formatter={(value) => [
                metric === "revenue" || metric === "router-revenue"
                  ? `${sym()} ${Number(value).toLocaleString()}`
                  : `${Number(value).toLocaleString()} ${activeMetric.unit === "CUR" ? sym() : activeMetric.unit}`,
                activeMetric.label,
              ]}
              contentStyle={{
                borderRadius: "12px",
                border: "1px solid var(--hp-line)",
                fontSize: "13px",
                background: "var(--hp-surface)",
                color: "var(--hp-ink)",
              }}
            />
            {shape === "bar" ? (
              <Bar isAnimationActive={false} dataKey="value" fill={activeMetric.color} radius={[4, 4, 0, 0]} maxBarSize={36} />
            ) : (
            <Line
              type="monotone"
              dataKey="value"
              stroke={activeMetric.color}
              strokeWidth={2.5}
              isAnimationActive={false}
              dot={isRouterBreakdown || chartData.length === 1 ? { r: 4 } : false}
            />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}
