import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  StatisticsForecast,
  StatisticsForecastMonth,
} from "@/api/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatCurrency } from "@/lib/currencies";
import { cn } from "@/lib/utils";
import {
  CHART_COLORS,
  formatBaseAmount,
  formatIsoDate,
  formatRawCycleLabel,
  formatYearMonthLabel,
} from "./helpers";

export type ForecastViewMode = "total" | "stacked";

interface CashflowChartProps {
  forecast: StatisticsForecast;
  baseCurrency: string;
  forecastMonths: 6 | 12;
  onForecastMonthsChange: (months: 6 | 12) => void;
  viewMode: ForecastViewMode;
  onViewModeChange: (mode: ForecastViewMode) => void;
  selectedYearMonth: string | null;
  onSelectYearMonth: (ym: string | null) => void;
}

interface ChartRow {
  year_month: string;
  label: string;
  total: number;
  [categoryKey: string]: string | number;
}

export function CashflowChart({
  forecast,
  baseCurrency,
  forecastMonths,
  onForecastMonthsChange,
  viewMode,
  onViewModeChange,
  selectedYearMonth,
  onSelectYearMonth,
}: CashflowChartProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const fmt = (value: number) => formatBaseAmount(value, baseCurrency, locale);

  const stackLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const meta of forecast.stack_categories) {
      if (meta.key === "uncategorized") {
        map.set(meta.key, t("statistics.uncategorized"));
      } else if (meta.key === "other") {
        map.set(meta.key, t("statistics.otherCategories"));
      } else {
        map.set(meta.key, meta.label ?? t("statistics.uncategorized"));
      }
    }
    return map;
  }, [forecast.stack_categories, t]);

  const chartRows: ChartRow[] = useMemo(() => {
    return forecast.months.map((m) => {
      const row: ChartRow = {
        year_month: m.year_month,
        label: formatYearMonthLabel(m.year_month, locale),
        total: m.total,
      };
      for (const meta of forecast.stack_categories) {
        row[meta.key] = 0;
      }
      for (const entry of m.by_category) {
        row[entry.key] = entry.amount;
      }
      return row;
    });
  }, [forecast.months, forecast.stack_categories, locale]);

  const selectedMonth: StatisticsForecastMonth | null = useMemo(() => {
    if (!selectedYearMonth) return null;
    return (
      forecast.months.find((m) => m.year_month === selectedYearMonth) ?? null
    );
  }, [forecast.months, selectedYearMonth]);

  const handleBarClick = (data: { payload?: unknown }) => {
    const payload = data?.payload as ChartRow | undefined;
    const ym = payload?.year_month;
    if (!ym) return;
    onSelectYearMonth(selectedYearMonth === ym ? null : ym);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>{t("statistics.monthlyForecast")}</CardTitle>
          <CardDescription>
            {t("statistics.monthlyForecastSubtitle", { months: forecastMonths })}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t("statistics.monthlyForecast")}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-muted p-0.5"
          >
            {([6, 12] as const).map((m) => {
              const active = forecastMonths === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onForecastMonthsChange(m)}
                  className={cn(
                    "inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {m === 6 ? t("statistics.months6") : t("statistics.months12")}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label={t("statistics.modeStacked")}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-muted p-0.5"
          >
            {(["total", "stacked"] as const).map((mode) => {
              const active = viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onViewModeChange(mode)}
                  className={cn(
                    "inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {mode === "total"
                    ? t("statistics.modeTotal")
                    : t("statistics.modeStacked")}
                </button>
              );
            })}
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {chartRows.length > 0 ? (
          <>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={chartRows}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--border)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  width={56}
                  tickFormatter={(v: number) =>
                    new Intl.NumberFormat(locale, {
                      notation: "compact",
                      maximumFractionDigits: 1,
                    }).format(v)
                  }
                />
                <Tooltip
                  formatter={(value, name) => {
                    const num = Number(value);
                    if (viewMode === "stacked" && num <= 0) {
                      return [null, null];
                    }
                    const label =
                      viewMode === "stacked"
                        ? (stackLabelMap.get(String(name)) ?? String(name))
                        : t("statistics.modeTotal");
                    return [fmt(num), label];
                  }}
                  labelFormatter={(_, payload) => {
                    const item = payload?.[0]?.payload as ChartRow | undefined;
                    if (!item) return "";
                    return `${item.label} · ${fmt(item.total)}`;
                  }}
                  contentStyle={{
                    backgroundColor: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    color: "var(--popover-foreground)",
                    fontSize: "12px",
                  }}
                  itemStyle={{
                    color: "var(--popover-foreground)",
                  }}
                  labelStyle={{
                    color: "var(--foreground)",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                  cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                />

                {viewMode === "total" || forecast.stack_categories.length === 0 ? (
                  <Bar
                    dataKey="total"
                    radius={[6, 6, 0, 0]}
                    animationDuration={250}
                    cursor="pointer"
                    onClick={handleBarClick}
                  >
                    {chartRows.map((row) => {
                      const isSelected = selectedYearMonth === row.year_month;
                      return (
                        <Cell
                          key={row.year_month}
                          fill={
                            isSelected
                              ? "var(--primary-hover)"
                              : "var(--chart-1)"
                          }
                          fillOpacity={
                            selectedYearMonth && !isSelected ? 0.35 : 1
                          }
                        />
                      );
                    })}
                  </Bar>
                ) : (
                  forecast.stack_categories.map((meta, idx) => {
                    const isTop = idx === forecast.stack_categories.length - 1;
                    const color =
                      CHART_COLORS[meta.color_index % CHART_COLORS.length];
                    return (
                      <Bar
                        key={meta.key}
                        dataKey={meta.key}
                        stackId="cashflow"
                        fill={color}
                        radius={isTop ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                        animationDuration={250}
                        cursor="pointer"
                        onClick={handleBarClick}
                      >
                        {chartRows.map((row) => {
                          const isSelected =
                            selectedYearMonth === row.year_month;
                          return (
                            <Cell
                              key={`${meta.key}-${row.year_month}`}
                              fill={color}
                              fillOpacity={
                                selectedYearMonth && !isSelected ? 0.35 : 1
                              }
                            />
                          );
                        })}
                      </Bar>
                    );
                  })
                )}
              </BarChart>
            </ResponsiveContainer>

            {viewMode === "stacked" && forecast.stack_categories.length > 0 && (
              <ul
                className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-text-secondary"
                aria-label={t("statistics.modeStacked")}
              >
                {forecast.stack_categories.map((meta) => (
                  <li key={meta.key} className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          CHART_COLORS[meta.color_index % CHART_COLORS.length],
                      }}
                      aria-hidden="true"
                    />
                    <span className="max-w-36 truncate">
                      {stackLabelMap.get(meta.key)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {!selectedMonth && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                {t("statistics.forecastClickHint")}
              </p>
            )}

            {selectedMonth && (
              <div className="mt-5 space-y-3 border-t border-border pt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="font-heading text-sm font-semibold text-foreground">
                      {t("statistics.forecastDetailTitle", {
                        month: formatYearMonthLabel(
                          selectedMonth.year_month,
                          locale
                        ),
                      })}
                    </h3>
                    <span className="text-xs font-variant-numeric tabular-nums text-muted-foreground">
                      {t("statistics.forecastItemsCount", {
                        count: selectedMonth.items.length,
                      })}
                    </span>
                  </div>
                  <span className="font-variant-numeric tabular-nums text-sm font-semibold text-foreground">
                    {fmt(selectedMonth.total)}
                  </span>
                </div>

                {selectedMonth.items.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    {t("statistics.forecastEmptyMonth")}
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border bg-muted/25">
                    {selectedMonth.items.map((item, idx) => {
                      const showOriginal =
                        item.currency.toUpperCase() !==
                        baseCurrency.toUpperCase();
                      const categoryText =
                        item.category_name ?? t("statistics.uncategorized");
                      return (
                        <li
                          key={`${item.subscription_id}-${item.billing_date}-${idx}`}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                              <AvatarImage
                                src={item.logo_url ?? undefined}
                                alt={item.name}
                                className="rounded-lg object-contain"
                              />
                              <AvatarFallback className="rounded-lg bg-muted text-xs font-semibold text-text-secondary">
                                {item.name.charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p
                                  className="truncate font-medium text-foreground"
                                  title={item.name}
                                >
                                  {item.name}
                                </p>
                                {item.status === "trial" && (
                                  <Badge variant="pending">
                                    {t("subscriptions.statuses.trial")}
                                  </Badge>
                                )}
                                {!item.auto_renew && (
                                  <Badge variant="outline">
                                    {t("statistics.manualRenewLabel")}
                                  </Badge>
                                )}
                              </div>
                              <p className="truncate font-variant-numeric tabular-nums text-xs text-muted-foreground">
                                {formatIsoDate(item.billing_date, locale)} ·{" "}
                                {categoryText} ·{" "}
                                {formatRawCycleLabel(
                                  item.cycle_count,
                                  item.cycle_unit,
                                  t
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="shrink-0 text-right font-variant-numeric tabular-nums">
                            <p className="font-semibold text-foreground">
                              {fmt(item.amount)}
                            </p>
                            {showOriginal && (
                              <p className="text-xs text-muted-foreground">
                                {formatCurrency(
                                  item.original_price,
                                  item.currency,
                                  locale
                                )}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t("statistics.noData")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
