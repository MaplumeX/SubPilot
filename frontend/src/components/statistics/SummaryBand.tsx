import { useTranslation } from "react-i18next";
import type {
  AmortizationPeriod,
  PortfolioOverview,
  StatisticsSummary,
} from "@/api/types";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  formatBaseAmount,
  formatYearMonthLabel,
  periodShortSuffix,
  scaleMonthlyToPeriod,
} from "./helpers";
import { Flame, PiggyBank, Sparkles } from "lucide-react";

interface SummaryBandProps {
  summary: StatisticsSummary;
  portfolio: PortfolioOverview;
  baseCurrency: string;
  period: AmortizationPeriod;
  autoRenewFilter: boolean | null;
  onToggleAutoRenewFilter: (value: boolean) => void;
  onSelectPeakMonth?: (yearMonth: string) => void;
}

export function SummaryBand({
  summary,
  portfolio,
  baseCurrency,
  period,
  autoRenewFilter,
  onToggleAutoRenewFilter,
  onSelectPeakMonth,
}: SummaryBandProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const fmt = (value: number) => formatBaseAmount(value, baseCurrency, locale);

  const primaryLabel =
    period === "daily"
      ? t("statistics.periodLabelDaily")
      : period === "yearly"
        ? t("statistics.periodLabelYearly")
        : t("statistics.periodLabelMonthly");

  const primaryValue =
    period === "daily"
      ? summary.total_daily
      : period === "yearly"
        ? summary.total_yearly
        : summary.total_monthly;

  const allPeriods: { key: AmortizationPeriod; label: string; value: number }[] = [
    { key: "monthly", label: t("statistics.periodMonthly"), value: summary.total_monthly },
    { key: "yearly", label: t("statistics.periodYearly"), value: summary.total_yearly },
    { key: "daily", label: t("statistics.periodDaily"), value: summary.total_daily },
  ];
  const secondaryPeriods = allPeriods.filter((item) => item.key !== period);

  const totalRenewalMonthly =
    summary.auto_renew_monthly + summary.manual_renew_monthly;
  const autoPct =
    totalRenewalMonthly > 0
      ? Math.round((summary.auto_renew_monthly / totalRenewalMonthly) * 100)
      : 0;
  const manualPct = totalRenewalMonthly > 0 ? 100 - autoPct : 0;

  const avgDisplay = scaleMonthlyToPeriod(summary.avg_monthly, period);
  const autoDisplay = scaleMonthlyToPeriod(summary.auto_renew_monthly, period);
  const manualDisplay = scaleMonthlyToPeriod(summary.manual_renew_monthly, period);
  const suffix = periodShortSuffix(period, t);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Primary Amortized Spend + Renewal Split (7/12) */}
      <Card className="lg:col-span-7">
        <CardContent className="flex h-full flex-col justify-between gap-6 py-1">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {primaryLabel}
            </p>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <p className="font-bold font-variant-numeric tabular-nums text-3xl leading-none tracking-[-0.03em] text-foreground sm:text-[40px]">
                {fmt(primaryValue)}
              </p>
              <span className="text-sm font-medium text-muted-foreground">
                {suffix}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm text-text-secondary">
              {secondaryPeriods.map((item) => (
                <span key={item.key} className="inline-flex items-baseline gap-1.5">
                  <span className="text-xs text-muted-foreground">{item.label}</span>
                  <span className="font-semibold font-variant-numeric tabular-nums text-foreground">
                    {fmt(item.value)}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {t("statistics.renewalSplit")}
              </span>
              <span className="text-xs font-variant-numeric tabular-nums text-muted-foreground">
                {autoPct}% / {manualPct}%
              </span>
            </div>

            <div
              className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
              aria-hidden="true"
            >
              {autoPct > 0 && (
                <div
                  className="h-full bg-primary"
                  style={{ width: `${autoPct}%` }}
                />
              )}
              {manualPct > 0 && (
                <div
                  className="h-full bg-chart-3"
                  style={{ width: `${manualPct}%` }}
                />
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onToggleAutoRenewFilter(true)}
                aria-pressed={autoRenewFilter === true}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-[color,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  autoRenewFilter === true
                    ? "border-primary/40 bg-primary-subtle text-foreground"
                    : "border-border bg-muted/35 text-text-secondary hover:bg-muted/70"
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                  <span className="truncate font-medium">
                    {t("statistics.autoRenewLabel")} ({summary.auto_renew_count})
                  </span>
                </span>
                <span className="shrink-0 font-semibold font-variant-numeric tabular-nums text-foreground">
                  {fmt(autoDisplay)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onToggleAutoRenewFilter(false)}
                aria-pressed={autoRenewFilter === false}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-[color,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  autoRenewFilter === false
                    ? "border-primary/40 bg-primary-subtle text-foreground"
                    : "border-border bg-muted/35 text-text-secondary hover:bg-muted/70"
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full bg-chart-3" aria-hidden="true" />
                  <span className="truncate font-medium">
                    {t("statistics.manualRenewLabel")} ({summary.manual_renew_count})
                  </span>
                </span>
                <span className="shrink-0 font-semibold font-variant-numeric tabular-nums text-foreground">
                  {fmt(manualDisplay)}
                </span>
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Portfolio Health & Signals (5/12) */}
      <Card className="lg:col-span-5">
        <CardContent className="flex h-full flex-col justify-between gap-5 py-1">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {t("statistics.healthTitle")}
            </p>

            <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4">
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("statistics.activeCount")}
                </dt>
                <dd className="mt-1 font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                  {t("statistics.subCountUnit", { count: summary.count })}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("statistics.avgPerSub")}
                </dt>
                <dd className="mt-1 font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                  {fmt(avgDisplay)}
                  <span className="ml-0.5 text-xs font-normal text-muted-foreground">
                    {suffix}
                  </span>
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("statistics.top3Concentration")}
                </dt>
                <dd className="mt-1 font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                  {summary.top3_percentage.toFixed(0)}%
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("statistics.peakMonth")}
                </dt>
                <dd className="mt-1">
                  {summary.peak_month ? (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectPeakMonth?.(summary.peak_month!.year_month)
                      }
                      className="group inline-flex flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                    >
                      <span className="inline-flex items-center gap-1 font-variant-numeric tabular-nums text-base font-semibold text-foreground group-hover:text-primary transition-[color] duration-150">
                        <Flame
                          className="size-3.5 shrink-0 text-pending"
                          aria-hidden="true"
                        />
                        {fmt(summary.peak_month.total)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatYearMonthLabel(summary.peak_month.year_month, locale)}
                      </span>
                    </button>
                  ) : (
                    <span className="text-sm font-medium text-muted-foreground">
                      {t("statistics.noPeakMonth")}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-2 border-t border-border pt-3.5 text-xs">
            {portfolio.trial_count > 0 && (
              <div className="flex items-center justify-between gap-2 text-pending">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t("statistics.trialCountLabel")} ({portfolio.trial_count})
                  </span>
                </span>
                <span className="font-variant-numeric tabular-nums font-medium">
                  {t("statistics.trialPotential", {
                    amount: fmt(portfolio.trial_monthly_potential),
                  })}
                </span>
              </div>
            )}

            {portfolio.cancelled_count > 0 && (
              <div className="flex items-center justify-between gap-2 text-success">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <PiggyBank className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t("statistics.cancelledLabel")} ({portfolio.cancelled_count})
                  </span>
                </span>
                <span className="font-variant-numeric tabular-nums font-medium">
                  {t("statistics.cancelledSaved", {
                    amount: fmt(portfolio.cancelled_monthly_saved),
                  })}
                </span>
              </div>
            )}

            {portfolio.trial_count === 0 &&
              portfolio.cancelled_count === 0 &&
              summary.most_expensive && (
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="truncate" title={summary.most_expensive.name}>
                    #1 {summary.most_expensive.name}
                  </span>
                  <span className="shrink-0 font-variant-numeric tabular-nums font-semibold text-foreground">
                    {fmt(scaleMonthlyToPeriod(summary.most_expensive.monthly_amount, period))}
                    {suffix}
                  </span>
                </div>
              )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
