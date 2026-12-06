import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import axios from "axios";
import { useAuth } from "@/auth-hook";
import { getStatistics } from "@/api/statistics";
import type {
  AmortizationPeriod,
  BillingCycleBucket,
  DimensionBreakdownItem,
  StatisticsOverview,
  StatisticsQuery,
} from "@/api/types";
import { isNonAuthError, toastError } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import {
  FilterBar,
  type ActiveFilterChip,
} from "@/components/statistics/FilterBar";
import { SummaryBand } from "@/components/statistics/SummaryBand";
import {
  CashflowChart,
  type ForecastViewMode,
} from "@/components/statistics/CashflowChart";
import {
  DimensionBreakdown,
  type BreakdownDimension,
} from "@/components/statistics/DimensionBreakdown";
import { SpendingRanking } from "@/components/statistics/SpendingRanking";
import { formatCycleBucketLabel } from "@/components/statistics/helpers";
import { BarChart3, FilterX, Plus, RotateCcw } from "lucide-react";

interface StatisticsPageProps {
  onAddSubscription?: () => void;
}

const VALID_PERIODS = new Set<AmortizationPeriod>(["daily", "monthly", "yearly"]);
const VALID_DIMS = new Set<BreakdownDimension>([
  "category",
  "payment_method",
  "currency",
  "cycle",
]);
const VALID_CYCLES = new Set<BillingCycleBucket>([
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
  "custom",
]);

function parsePositiveInt(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

export default function StatisticsPage({
  onAddSubscription,
}: StatisticsPageProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState<StatisticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selectedYearMonth, setSelectedYearMonth] = useState<string | null>(
    null
  );

  // Cache human-readable labels for active filter chips so cross-filter chips
  // retain their names even when combined filters yield zero matches.
  const [labelCache, setLabelCache] = useState<Record<string, string>>({});
  const cashflowRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);
  const hasLoadedRef = useRef(false);

  // Parse URL-synced view and filter state
  const periodParam = searchParams.get("period") as AmortizationPeriod | null;
  const period: AmortizationPeriod =
    periodParam && VALID_PERIODS.has(periodParam) ? periodParam : "monthly";

  const includeTrial = searchParams.get("trial") === "1";

  const forecastMonths: 6 | 12 =
    searchParams.get("months") === "6" ? 6 : 12;

  const forecastMode: ForecastViewMode =
    searchParams.get("mode") === "stacked" ? "stacked" : "total";

  const dimParam = searchParams.get("dim") as BreakdownDimension | null;
  const activeDimension: BreakdownDimension =
    dimParam && VALID_DIMS.has(dimParam) ? dimParam : "category";

  const rawCat = searchParams.get("cat");
  const uncategorized = rawCat === "uncategorized";
  const categoryId = uncategorized ? undefined : parsePositiveInt(rawCat);
  const paymentMethodId = parsePositiveInt(searchParams.get("pm"));
  const currency = searchParams.get("cur")?.trim().toUpperCase() || undefined;
  const rawCycle = searchParams.get("cycle") as BillingCycleBucket | null;
  const billingCycle =
    rawCycle && VALID_CYCLES.has(rawCycle) ? rawCycle : undefined;
  const rawAuto = searchParams.get("auto");
  const autoRenewFilter: boolean | null =
    rawAuto === "1" ? true : rawAuto === "0" ? false : null;

  const apiQuery: StatisticsQuery = useMemo(
    () => ({
      ...(categoryId !== undefined ? { category_id: categoryId } : {}),
      ...(uncategorized ? { uncategorized: true } : {}),
      ...(paymentMethodId !== undefined
        ? { payment_method_id: paymentMethodId }
        : {}),
      ...(currency ? { currency } : {}),
      ...(billingCycle ? { billing_cycle: billingCycle } : {}),
      ...(includeTrial ? { include_trial: true } : {}),
      ...(autoRenewFilter !== null ? { auto_renew: autoRenewFilter } : {}),
      forecast_months: forecastMonths,
    }),
    [
      categoryId,
      uncategorized,
      paymentMethodId,
      currency,
      billingCycle,
      includeTrial,
      autoRenewFilter,
      forecastMonths,
    ]
  );

  const updateParams = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const fetchStatistics = useCallback(
    async (signal?: AbortSignal) => {
      const reqId = ++requestIdRef.current;
      if (!hasLoadedRef.current) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setLoadError(false);

      try {
        const overview = await getStatistics(apiQuery, signal);
        if (reqId !== requestIdRef.current) return;

        const nextLabels: Record<string, string> = {};
        for (const item of overview.breakdowns.by_category) {
          if (item.label) nextLabels[item.key] = item.label;
        }
        for (const item of overview.breakdowns.by_payment_method) {
          if (item.label) nextLabels[item.key] = item.label;
        }
        if (Object.keys(nextLabels).length > 0) {
          setLabelCache((prev) => ({ ...prev, ...nextLabels }));
        }

        hasLoadedRef.current = true;
        setData(overview);
        setSelectedYearMonth((prev) =>
          prev && overview.forecast.months.some((m) => m.year_month === prev)
            ? prev
            : null
        );
      } catch (err) {
        if (axios.isCancel(err) || reqId !== requestIdRef.current) return;
        setLoadError(true);
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [apiQuery, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchStatistics(controller.signal);
    return () => controller.abort();
  }, [fetchStatistics]);

  const baseCurrency = data?.base_currency ?? user?.base_currency ?? "CNY";
  const hasAnySubscription = (data?.portfolio.total_count ?? 0) > 0;
  const hasMatchedData = (data?.summary.count ?? 0) > 0;

  const activeFilterKeyForDimension: string | null = useMemo(() => {
    switch (activeDimension) {
      case "category":
        if (uncategorized) return "uncategorized";
        return categoryId !== undefined ? `cat:${categoryId}` : null;
      case "payment_method":
        return paymentMethodId !== undefined ? `pm:${paymentMethodId}` : null;
      case "currency":
        return currency ?? null;
      case "cycle":
        return billingCycle ?? null;
    }
  }, [
    activeDimension,
    uncategorized,
    categoryId,
    paymentMethodId,
    currency,
    billingCycle,
  ]);

  const handleToggleFilterItem = useCallback(
    (dimension: BreakdownDimension, item: DimensionBreakdownItem) => {
      if (item.label) {
        setLabelCache((prev) =>
          prev[item.key] === item.label
            ? prev
            : { ...prev, [item.key]: item.label! }
        );
      }
      updateParams((next) => {
        if (dimension === "category") {
          const target =
            item.key === "uncategorized"
              ? "uncategorized"
              : item.id !== null
                ? String(item.id)
                : "";
          if (next.get("cat") === target) {
            next.delete("cat");
          } else if (target) {
            next.set("cat", target);
          }
        } else if (dimension === "payment_method") {
          const target = item.id !== null ? String(item.id) : "";
          if (next.get("pm") === target) {
            next.delete("pm");
          } else if (target) {
            next.set("pm", target);
          }
        } else if (dimension === "currency") {
          if (next.get("cur")?.toUpperCase() === item.key.toUpperCase()) {
            next.delete("cur");
          } else {
            next.set("cur", item.key.toUpperCase());
          }
        } else if (dimension === "cycle") {
          if (next.get("cycle") === item.key) {
            next.delete("cycle");
          } else {
            next.set("cycle", item.key);
          }
        }
      });
    },
    [updateParams]
  );

  const handleToggleAutoRenew = useCallback(
    (value: boolean) => {
      updateParams((next) => {
        const target = value ? "1" : "0";
        if (next.get("auto") === target) {
          next.delete("auto");
        } else {
          next.set("auto", target);
        }
      });
    },
    [updateParams]
  );

  const handleClearAllFilters = useCallback(() => {
    updateParams((next) => {
      next.delete("cat");
      next.delete("pm");
      next.delete("cur");
      next.delete("cycle");
      next.delete("auto");
    });
  }, [updateParams]);

  const chips: ActiveFilterChip[] = useMemo(() => {
    const list: ActiveFilterChip[] = [];
    if (uncategorized) {
      list.push({
        id: "cat-uncat",
        groupLabel: t("statistics.filterCategory"),
        valueLabel: t("statistics.uncategorized"),
        onRemove: () => updateParams((n) => n.delete("cat")),
      });
    } else if (categoryId !== undefined) {
      const label = labelCache[`cat:${categoryId}`] ?? `#${categoryId}`;
      list.push({
        id: `cat-${categoryId}`,
        groupLabel: t("statistics.filterCategory"),
        valueLabel: label,
        onRemove: () => updateParams((n) => n.delete("cat")),
      });
    }

    if (paymentMethodId !== undefined) {
      const label =
        labelCache[`pm:${paymentMethodId}`] ?? `#${paymentMethodId}`;
      list.push({
        id: `pm-${paymentMethodId}`,
        groupLabel: t("statistics.filterPaymentMethod"),
        valueLabel: label,
        onRemove: () => updateParams((n) => n.delete("pm")),
      });
    }

    if (currency) {
      list.push({
        id: `cur-${currency}`,
        groupLabel: t("statistics.filterCurrency"),
        valueLabel: currency,
        onRemove: () => updateParams((n) => n.delete("cur")),
      });
    }

    if (billingCycle) {
      list.push({
        id: `cycle-${billingCycle}`,
        groupLabel: t("statistics.filterCycle"),
        valueLabel: formatCycleBucketLabel(billingCycle, t),
        onRemove: () => updateParams((n) => n.delete("cycle")),
      });
    }

    if (autoRenewFilter !== null) {
      list.push({
        id: `auto-${autoRenewFilter ? "1" : "0"}`,
        groupLabel: t("statistics.filterAutoRenew"),
        valueLabel: autoRenewFilter
          ? t("statistics.autoRenewFilterOnly")
          : t("statistics.manualRenewFilterOnly"),
        onRemove: () => updateParams((n) => n.delete("auto")),
      });
    }

    return list;
  }, [
    uncategorized,
    categoryId,
    paymentMethodId,
    currency,
    billingCycle,
    autoRenewFilter,
    labelCache,
    t,
    updateParams,
  ]);

  const handleSelectPeakMonth = useCallback((yearMonth: string) => {
    setSelectedYearMonth(yearMonth);
    cashflowRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  const showControls = !loading && data !== null && hasAnySubscription;

  return (
    <div className="space-y-6 [&_.recharts-text]:fill-muted-foreground [&_.recharts-pie-label-text]:fill-foreground">
      <FilterBar
        period={period}
        onPeriodChange={(nextPeriod) =>
          updateParams((n) => {
            if (nextPeriod === "monthly") n.delete("period");
            else n.set("period", nextPeriod);
          })
        }
        includeTrial={includeTrial}
        onIncludeTrialChange={(checked) =>
          updateParams((n) => {
            if (checked) n.set("trial", "1");
            else n.delete("trial");
          })
        }
        trialCount={data?.portfolio.trial_count ?? 0}
        chips={chips}
        onClearAllFilters={handleClearAllFilters}
        showControls={showControls}
        isRefreshing={refreshing}
      />

      {loading && data === null ? (
        <div
          className="space-y-5"
          role="status"
          aria-live="polite"
          aria-label={t("statistics.loading")}
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-52 rounded-xl border border-border bg-card/70 animate-pulse lg:col-span-7" />
            <div className="h-52 rounded-xl border border-border bg-card/70 animate-pulse lg:col-span-5" />
          </div>
          <div className="h-80 rounded-xl border border-border bg-card/70 animate-pulse" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="h-72 rounded-xl border border-border bg-card/70 animate-pulse" />
            <div className="h-72 rounded-xl border border-border bg-card/70 animate-pulse" />
          </div>
        </div>
      ) : loadError && data === null ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={() => void fetchStatistics()}
        />
      ) : !hasAnySubscription ? (
        <EmptyState
          icon={<BarChart3 className="size-6" />}
          title={t("statistics.noData")}
          description={t("statistics.addFirst")}
          action={
            onAddSubscription ? (
              <Button onClick={onAddSubscription}>
                <Plus className="size-4" aria-hidden="true" />
                {t("subscriptions.addSubscription")}
              </Button>
            ) : (
              <Button render={<Link to="/subscriptions" />}>
                <Plus className="size-4" aria-hidden="true" />
                {t("subscriptions.addSubscription")}
              </Button>
            )
          }
        />
      ) : (
        <>
          {loadError && (
            <ErrorBanner
              title={t("errors.loadFailed")}
              retryLabel={t("errors.retry")}
              onRetry={() => void fetchStatistics()}
            />
          )}

          {!hasMatchedData ? (
            <EmptyState
              icon={<FilterX className="size-6" />}
              title={t("statistics.filteredEmptyTitle")}
              description={t("statistics.filteredEmptyHint")}
              action={
                chips.length > 0 ? (
                  <Button variant="outline" onClick={handleClearAllFilters}>
                    <RotateCcw className="size-4" aria-hidden="true" />
                    {t("statistics.resetFilters")}
                  </Button>
                ) : data &&
                  data.portfolio.trial_count > 0 &&
                  !includeTrial ? (
                  <Button
                    variant="outline"
                    onClick={() => updateParams((n) => n.set("trial", "1"))}
                  >
                    {t("statistics.includeTrial")}
                  </Button>
                ) : onAddSubscription ? (
                  <Button onClick={onAddSubscription}>
                    <Plus className="size-4" aria-hidden="true" />
                    {t("subscriptions.addSubscription")}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            data && (
              <div
                className={
                  refreshing
                    ? "space-y-6 opacity-75 transition-opacity duration-150"
                    : "space-y-6 transition-opacity duration-150"
                }
              >
                <SummaryBand
                  summary={data.summary}
                  portfolio={data.portfolio}
                  baseCurrency={baseCurrency}
                  period={period}
                  autoRenewFilter={autoRenewFilter}
                  onToggleAutoRenewFilter={handleToggleAutoRenew}
                  onSelectPeakMonth={handleSelectPeakMonth}
                />

                <div ref={cashflowRef}>
                  <CashflowChart
                    forecast={data.forecast}
                    baseCurrency={baseCurrency}
                    forecastMonths={forecastMonths}
                    onForecastMonthsChange={(months) =>
                      updateParams((n) => {
                        if (months === 12) n.delete("months");
                        else n.set("months", String(months));
                      })
                    }
                    viewMode={forecastMode}
                    onViewModeChange={(mode) =>
                      updateParams((n) => {
                        if (mode === "total") n.delete("mode");
                        else n.set("mode", mode);
                      })
                    }
                    selectedYearMonth={selectedYearMonth}
                    onSelectYearMonth={setSelectedYearMonth}
                  />
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <DimensionBreakdown
                    breakdowns={data.breakdowns}
                    activeDimension={activeDimension}
                    onDimensionChange={(dim) =>
                      updateParams((n) => {
                        if (dim === "category") n.delete("dim");
                        else n.set("dim", dim);
                      })
                    }
                    baseCurrency={baseCurrency}
                    period={period}
                    activeFilterKey={activeFilterKeyForDimension}
                    onToggleFilterItem={handleToggleFilterItem}
                  />

                  <SpendingRanking
                    ranking={data.ranking}
                    baseCurrency={baseCurrency}
                    period={period}
                  />
                </div>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
