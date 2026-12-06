import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth-hook";
import { getStats, getForecast } from "@/api/subscriptions";
import type {
  SubscriptionStats,
  SubscriptionForecast,
  MonthlyForecast,
} from "@/api/types";
import { isNonAuthError, toastError } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  PieChart,
  Pie,
  Tooltip,
  ResponsiveContainer,
  Sector,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Cell,
} from "recharts";
import type { PieSectorShapeProps } from "recharts";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import { BarChart3, Plus } from "lucide-react";

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
];

interface CategoryData {
  name: string;
  value: number;
}

interface TopSubData {
  name: string;
  cost: number;
}

interface ChartMonth {
  year_month: string;
  total: number;
  label: string;
}

function formatYearMonthLabel(yearMonth: string, locale: string): string {
  const [y, m] = yearMonth.split("-").map(Number);
  if (!y || !m) return yearMonth;
  return new Date(y, m - 1, 1).toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
  });
}

export default function StatisticsPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [stats, setStats] = useState<SubscriptionStats | null>(null);
  const [forecast, setForecast] = useState<SubscriptionForecast | null>(null);
  const [selectedYearMonth, setSelectedYearMonth] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const baseCurrency =
    forecast?.base_currency ??
    stats?.base_currency ??
    user?.base_currency ??
    "CNY";
  const locale = i18n.language;

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [statsData, forecastData] = await Promise.all([
        getStats(),
        getForecast(),
      ]);
      setStats(statsData);
      setForecast(forecastData);
    } catch (err) {
      setLoadError(true);
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const hasData = stats != null && stats.count > 0;

  const categoryData: CategoryData[] = stats
    ? Object.entries(stats.by_category).map(([name, value]) => ({
        name: name || t("statistics.category"),
        value,
      }))
    : [];

  const categoryTotal = categoryData.reduce((s, c) => s + c.value, 0);

  const topSubs: TopSubData[] = (stats?.monthly_prices ?? [])
    .slice(0, 5)
    .map((s) => ({ name: s.name, cost: s.amount }));
  const maxTopCost = topSubs.reduce((m, s) => Math.max(m, s.cost), 0);

  const chartMonths: ChartMonth[] =
    forecast?.months.map((m) => ({
      year_month: m.year_month,
      total: m.total,
      label: formatYearMonthLabel(m.year_month, locale),
    })) ?? [];

  const selectedMonth: MonthlyForecast | null =
    forecast && selectedYearMonth
      ? (forecast.months.find((m) => m.year_month === selectedYearMonth) ??
        null)
      : null;

  const fmt = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: baseCurrency,
    }).format(value);

  const fmtDate = (iso: string) =>
    new Date(iso + "T00:00:00").toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  return (
    <div className="space-y-6 [&_.recharts-text]:fill-muted-foreground [&_.recharts-pie-label-text]:fill-foreground">
      <header>
        <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
          {t("statistics.title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("statistics.subtitle")}
        </p>
      </header>

      {loading ? (
        <div
          className="space-y-5"
          role="status"
          aria-live="polite"
          aria-label={t("statistics.loading")}
        >
          <div className="h-80 rounded-xl border border-border bg-card/70 animate-pulse" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="h-72 rounded-xl border border-border bg-card/70 animate-pulse" />
            <div className="h-72 rounded-xl border border-border bg-card/70 animate-pulse" />
          </div>
        </div>
      ) : loadError ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={() => void fetchData()}
        />
      ) : !hasData ? (
        <EmptyState
          icon={<BarChart3 className="size-6" />}
          title={t("statistics.noData")}
          description={t("statistics.addFirst")}
          action={
            <Button render={<Link to="/subscriptions" />}>
              <Plus className="size-4" aria-hidden="true" />
              {t("subscriptions.addSubscription")}
            </Button>
          }
        />
      ) : (
        <>
          {/* 12-month cashflow forecast */}
          {forecast && (
            <Card>
              <CardHeader>
                <CardTitle>{t("statistics.monthlyForecast")}</CardTitle>
                <CardDescription>
                  {t("statistics.monthlyForecastSubtitle")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {chartMonths.length > 0 ? (
                  <>
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart
                        data={chartMonths}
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
                          formatter={(value) => fmt(Number(value))}
                          labelFormatter={(_, payload) => {
                            const item = payload?.[0]?.payload as
                              | ChartMonth
                              | undefined;
                            return item?.label ?? "";
                          }}
                          contentStyle={{
                            backgroundColor: "var(--popover)",
                            border: "1px solid var(--border)",
                            borderRadius: "var(--radius)",
                            color: "var(--popover-foreground)",
                          }}
                          itemStyle={{
                            color: "var(--popover-foreground)",
                          }}
                          labelStyle={{
                            color: "var(--foreground)",
                            fontWeight: 600,
                          }}
                          cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                        />
                        <Bar
                          dataKey="total"
                          radius={[6, 6, 0, 0]}
                          cursor="pointer"
                          onClick={(data) => {
                            const payload = data?.payload as
                              | ChartMonth
                              | undefined;
                            const ym = payload?.year_month;
                            if (!ym) return;
                            setSelectedYearMonth((prev) =>
                              prev === ym ? null : ym
                            );
                          }}
                        >
                          {chartMonths.map((m) => {
                            const isSelected =
                              selectedYearMonth === m.year_month;
                            return (
                              <Cell
                                key={m.year_month}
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
                      </BarChart>
                    </ResponsiveContainer>

                    {!selectedMonth && (
                      <p className="mt-3 text-center text-xs text-muted-foreground">
                        {t("statistics.forecastClickHint")}
                      </p>
                    )}

                    {selectedMonth && (
                      <div className="mt-5 space-y-3 border-t border-border pt-4">
                        <div className="flex items-baseline justify-between gap-4">
                          <h3 className="font-heading text-sm font-semibold text-foreground">
                            {t("statistics.forecastDetailTitle", {
                              month: formatYearMonthLabel(
                                selectedMonth.year_month,
                                locale
                              ),
                            })}
                          </h3>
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
                            {selectedMonth.items.map((item, idx) => (
                              <li
                                key={`${item.subscription_id}-${item.billing_date}-${idx}`}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-foreground">
                                    {item.name}
                                  </p>
                                  <p className="font-variant-numeric tabular-nums text-xs text-muted-foreground">
                                    {fmtDate(item.billing_date)}
                                  </p>
                                </div>
                                <span className="shrink-0 font-variant-numeric tabular-nums font-semibold text-foreground">
                                  {fmt(item.amount)}
                                </span>
                              </li>
                            ))}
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
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Category Distribution */}
            <Card>
              <CardHeader>
                <CardTitle>{t("statistics.categoryDistribution")}</CardTitle>
              </CardHeader>
              <CardContent>
                {categoryData.length > 0 ? (
                  <>
                    <ResponsiveContainer width="100%" height={260}>
                      <PieChart>
                        <Pie
                          data={categoryData}
                          cx="50%"
                          cy="50%"
                          innerRadius={64}
                          outerRadius={100}
                          paddingAngle={2}
                          dataKey="value"
                          nameKey="name"
                          shape={(props: PieSectorShapeProps, index: number) => (
                            <Sector
                              {...props}
                              fill={COLORS[index % COLORS.length]}
                              stroke="var(--card)"
                              strokeWidth={2}
                            />
                          )}
                        />
                        <Tooltip
                          formatter={(value) => fmt(Number(value))}
                          contentStyle={{
                            backgroundColor: "var(--popover)",
                            border: "1px solid var(--border)",
                            borderRadius: "var(--radius)",
                            color: "var(--popover-foreground)",
                          }}
                          itemStyle={{
                            color: "var(--popover-foreground)",
                          }}
                          labelStyle={{
                            color: "var(--foreground)",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>

                    <ul className="mt-4 divide-y divide-border/70">
                      {categoryData.map((cat, i) => {
                        const pct =
                          categoryTotal > 0
                            ? (cat.value / categoryTotal) * 100
                            : 0;
                        return (
                          <li
                            key={cat.name}
                            className="flex items-center justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="size-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: COLORS[i % COLORS.length],
                                }}
                                aria-hidden="true"
                              />
                              <span
                                className="truncate text-foreground"
                                title={cat.name}
                              >
                                {cat.name}
                              </span>
                            </span>
                            <span className="shrink-0 font-variant-numeric tabular-nums text-text-secondary">
                              <span className="text-muted-foreground">
                                {pct.toFixed(0)}%
                              </span>
                              <span className="mx-1.5 text-border-strong">
                                ·
                              </span>
                              <span className="font-medium text-foreground">
                                {fmt(cat.value)}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    {t("statistics.noData")}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Top 5 Subscriptions — calm editorial ranked ledger */}
            <Card>
              <CardHeader>
                <CardTitle>{t("statistics.topSubscriptions")}</CardTitle>
              </CardHeader>
              <CardContent>
                {topSubs.length > 0 ? (
                  <ol className="divide-y divide-border/70">
                    {topSubs.map((sub, i) => {
                      const pct =
                        maxTopCost > 0
                          ? Math.max(6, Math.round((sub.cost / maxTopCost) * 100))
                          : 0;
                      return (
                        <li
                          key={sub.name}
                          className="space-y-2 py-3.5 first:pt-1 last:pb-1"
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <div className="flex min-w-0 items-baseline gap-3">
                              <span className="w-5 shrink-0 font-variant-numeric tabular-nums text-xs font-semibold text-muted-foreground">
                                {String(i + 1).padStart(2, "0")}
                              </span>
                              <span
                                className="truncate font-medium text-foreground"
                                title={sub.name}
                              >
                                {sub.name}
                              </span>
                            </div>
                            <span className="shrink-0 font-variant-numeric tabular-nums text-sm font-semibold text-foreground">
                              {fmt(sub.cost)}
                            </span>
                          </div>
                          <div className="ml-8 h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    {t("statistics.noData")}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
