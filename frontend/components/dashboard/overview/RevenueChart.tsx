"use client";

import { sym } from "@/components/dashboard/shared/currency";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useDashboard } from "../context/DashboardContext";
import { useDashboardScope } from "./useDashboardScope";
import { priceLookup, revenueByRouter, revenueSeries } from "./revenueSeries";

type Metric = "revenue" | "router-revenue";
type Timeframe = "Today" | "Daily" | "Weekly" | "Monthly" | "Yearly";

const METRICS: Array<{ key: Metric; label: string; unit: string; color: string }> = [
  { key: "revenue", label: "Total Revenue", unit: "CUR", color: "#1a1a1a" },
  { key: "router-revenue", label: "Revenue per Router", unit: "CUR", color: "#1a1a1a" },
];

export function RevenueChart() {
  const { darkMode, packages, voucherBatches } = useDashboard();
  // Everything below follows the dashboard filter (everything, by default).
  const { vouchers, routers: scopedRouters, allRouters, resolved } = useDashboardScope();
  const [metric, setMetric] = useState<Metric>("revenue");
  const [timeframe, setTimeframe] = useState<Timeframe>("Daily");

  const activeMetric = METRICS.find((m) => m.key === metric) ?? METRICS[0];
  const isHourly = timeframe === "Today";

  const priceByPackage = useMemo(() => priceLookup(packages), [packages]);

  // Revenue is REAL: used vouchers at their package price (the same
  // definition as the Revenue card above), inside the dashboard filter.
  const realRevenue = useMemo(
    () => revenueSeries(vouchers, priceByPackage, timeframe, new Date()),
    [vouchers, priceByPackage, timeframe],
  );
  // An agent's sales can land on any router, so their view lists every router.
  const routerRevenueData = useMemo(
    () =>
      revenueByRouter(
        vouchers,
        voucherBatches,
        resolved.agentId ? allRouters : scopedRouters,
        priceByPackage,
        timeframe,
        new Date(),
      ),
    [vouchers, voucherBatches, resolved.agentId, allRouters, scopedRouters, priceByPackage, timeframe],
  );

  const isRouterBreakdown = metric === "router-revenue";
  const chartData = isRouterBreakdown ? routerRevenueData : realRevenue;
  const noSalesHere = chartData.every((point) => point.value === 0);

  return (
    <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white shadow-[0_8px_24px_rgba(26,26,26,0.06)]  ">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e6e6] px-5 py-4 ">
        <div className="flex flex-wrap gap-1.5">
          {METRICS.map((item) => (
            <button
              type="button"
              key={item.key}
              onClick={() => setMetric(item.key)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                metric === item.key
                  ? "bg-[#f4f4f4] text-[#1a1a1a]"
                  : "text-[#737373] hover:bg-[#ffffff]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {(
          <div className="flex overflow-hidden rounded-lg border border-[#e6e6e6] text-xs ">
            {(["Today", "Daily", "Weekly", "Monthly", "Yearly"] as Timeframe[]).map(
              (period) => (
                <button
                  type="button"
                  key={period}
                  onClick={() => setTimeframe(period)}
                  className={`px-3 py-2 transition ${
                    timeframe === period
                      ? "bg-[#f4f4f4] font-semibold text-[#1a1a1a]"
                      : "bg-white hover:bg-[#ffffff]  "
                  }`}
                >
                  {period}
                </button>
              ),
            )}
          </div>
        )}
      </div>

      <p className="px-5 pt-3 text-[11px] text-[#a3a3a3]">
        Drag the bottom-right corner to resize this chart.
      </p>
      {resolved.filtered && (
        <p data-testid="chart-scope" className="px-5 pt-1 text-[11px] font-semibold text-[#1a1a1a]">
          Showing: {resolved.label}
        </p>
      )}
      {noSalesHere && (
        <p data-testid="chart-empty" className="px-5 pt-1 text-[11px] text-[#a3a3a3]">
          No sales in this period{resolved.filtered ? " for this view" : ""}.
        </p>
      )}

      <div className="h-[360px] min-h-[220px] resize-y overflow-hidden p-4">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              stroke={darkMode ? "#333333" : "#d4d4d4"}
              opacity={0.7}
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              interval={isRouterBreakdown ? 0 : isHourly ? 2 : 0}
              tick={{ fontSize: 11, fill: darkMode ? "#a3a3a3" : "#525252" }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: darkMode ? "#a3a3a3" : "#525252" }}
            />
            <Tooltip
              formatter={(value) => [
                metric === "revenue" || metric === "router-revenue"
                  ? `${sym()} ${Number(value).toLocaleString()}`
                  : `${Number(value).toLocaleString()} ${activeMetric.unit === "CUR" ? sym() : activeMetric.unit}`,
                activeMetric.label,
              ]}
              contentStyle={{
                borderRadius: "12px",
                border: darkMode ? "1px solid #333333" : "1px solid #e6e6e6",
                fontSize: "13px",
                background: darkMode ? "#1a1a1a" : "#ffffff",
                color: darkMode ? "#ffffff" : "#1a1a1a",
              }}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={activeMetric.color}
              strokeWidth={2.5}
              dot={isRouterBreakdown ? { r: 4 } : false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}
