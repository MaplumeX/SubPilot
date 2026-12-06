import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight } from "lucide-react";
import type { StatisticsForecastMonth } from "@/api/types";
import type { PeakMonthInfo, TopCategorySlice } from "@/lib/dashboard";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CHART_COLORS,
  formatBaseAmount,
  formatShortMonthLabel,
  formatYearMonthLabel,
} from "@/components/statistics/helpers";

interface SpendPulseColumnProps {
  months: StatisticsForecastMonth[];
  peakMonth: PeakMonthInfo | null;
  topCategories: TopCategorySlice[];
  baseCurrency: string;
  locale: string;
}

interface PulseBarDatum {
  yearMonth: string;
  label: string;
  total: number;
  count: number;
  isPeak: boolean;
}

export function SpendPulseColumn({
  months,
  peakMonth,
  topCategories,
  baseCurrency,
  locale,
}: SpendPulseColumnProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const chartData: PulseBarDatum[] = months.map((m) => ({
    yearMonth: m.year_month,
    label: formatShortMonthLabel(m.year_month, locale),
    total: m.total,
    count: m.items.length,
    isPeak: peakMonth != null && m.year_month === peakMonth.yearMonth,
  }));

  const hasCashflow = chartData.some((d) => d.total > 0);

  return (
    <div className="flex flex-col gap-5 lg:col-span-5">
      {/* 6-Month Cashflow Mini-Bar */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
          <div className="min-w-0">
            <CardTitle className="font-heading text-base font-semibold">
              {t("dashboard.pulseCashflowTitle")}
            </CardTitle>
            <CardDescription className="mt-1 text-xs">
              {t("dashboard.pulseCashflowSubtitle")}
            </CardDescription>
          </div>
          {peakMonth && (
            <Badge variant="pending" className="shrink-0 tabular-nums">
              {t("dashboard.pulsePeakBadge", {
                month: formatShortMonthLabel(peakMonth.yearMonth, locale),
              })}
            </Badge>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {!hasCashflow ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-xs text-muted-foreground">
              {t("dashboard.pulseCashflowEmpty")}
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 4, left: 4, bottom: 0 }}
                >
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{
                      fontSize: 12,
                      fill: "var(--muted-foreground)",
                    }}
                    dy={4}
                  />
                  <YAxis hide domain={[0, "auto"]} />
                  <Tooltip
                    cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const datum = payload[0].payload as PulseBarDatum;
                      return (
                        <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-ledger-md">
                          <p className="font-medium text-foreground">
                            {formatYearMonthLabel(datum.yearMonth, locale)}
                          </p>
                          <p className="mt-1 font-semibold tabular-nums text-foreground">
                            {formatBaseAmount(datum.total, baseCurrency, locale)}
                          </p>
                          <p className="mt-0.5 tabular-nums text-muted-foreground">
                            {t("dashboard.pulseChargesCount", {
                              count: datum.count,
                            })}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="total"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                    animationDuration={250}
                    className="cursor-pointer"
                    onClick={() => navigate("/statistics?months=6")}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.yearMonth}
                        fill={
                          entry.isPeak ? "var(--chart-3)" : "var(--chart-1)"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="border-t border-border pt-3 text-sm">
            <Link
              to="/statistics?months=6"
              className="inline-flex items-center gap-1 font-medium text-text-secondary hover:text-foreground hover:underline underline-offset-4"
            >
              <span>{t("dashboard.viewStatistics")}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Top 4 Categories (+ Other) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="font-heading text-base font-semibold">
            {t("dashboard.pulseCategoriesTitle")}
          </CardTitle>
          <CardDescription className="mt-1 text-xs">
            {t("dashboard.pulseCategoriesSubtitle")}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {topCategories.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">
              {t("dashboard.pulseCategoriesEmpty")}
            </div>
          ) : (
            <ul className="flex flex-col gap-2" role="list">
              {topCategories.map((slice, idx) => {
                const label = slice.isOther
                  ? t("dashboard.pulseOtherCategory")
                  : (slice.label ?? t("dashboard.pulseUncategorized"));
                const color = CHART_COLORS[idx % CHART_COLORS.length];
                const href = slice.statisticsQueryParam
                  ? `/statistics?cat=${encodeURIComponent(slice.statisticsQueryParam)}`
                  : "/statistics";

                return (
                  <li key={slice.key}>
                    <Link
                      to={href}
                      className="block rounded-lg px-2 py-1.5 -mx-2 transition-[background-color] duration-150 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: color }}
                            aria-hidden="true"
                          />
                          <span
                            className="truncate font-medium text-foreground"
                            title={label}
                          >
                            {label}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums text-xs font-medium text-text-secondary">
                          {formatBaseAmount(
                            slice.monthlyAmount,
                            baseCurrency,
                            locale
                          )}
                          <span className="ml-1.5 text-muted-foreground">
                            {slice.percentage.toFixed(0)}%
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(3, Math.min(100, slice.percentage))}%`,
                            backgroundColor: color,
                          }}
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
