import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";
import type { PortfolioOverview, StatisticsSummary } from "@/api/types";
import type { UpcomingScheduleResult } from "@/lib/dashboard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface OverviewBandProps {
  summary: StatisticsSummary;
  portfolio: PortfolioOverview;
  schedule: UpcomingScheduleResult;
  baseCurrency: string;
  locale: string;
}

/** Count-up a number toward `target` over ~550ms, reduced-motion aware. */
function useCountUp(target: number) {
  const [value, setValue] = useState(target);
  const previousRef = useRef(0);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      previousRef.current = target;
      setValue(target);
      return;
    }

    const from = previousRef.current;
    const start = performance.now();
    const dur = 500;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 4);
      const current = from + (target - from) * eased;
      setValue(current);
      if (p < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        previousRef.current = target;
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [target]);

  return value;
}

function HeroNumber({
  value,
  fmt,
  className,
}: {
  value: number;
  fmt: (n: number) => string;
  className?: string;
}) {
  const animated = useCountUp(value);
  return (
    <p
      className={cn(
        "font-bold font-variant-numeric tabular-nums tracking-[-0.03em] text-foreground",
        className
      )}
    >
      {fmt(animated)}
    </p>
  );
}

export function OverviewBand({
  summary,
  portfolio,
  schedule,
  baseCurrency,
  locale,
}: OverviewBandProps) {
  const { t } = useTranslation();

  const fmtHero = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: baseCurrency,
      maximumFractionDigits: Math.abs(value) < 100 ? 2 : 0,
    }).format(value);

  const fmtCompact = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: baseCurrency,
      maximumFractionDigits: 2,
    }).format(value);

  const totalMonthly = summary.total_monthly;
  const autoPct =
    totalMonthly > 0
      ? Math.min(100, Math.max(0, (summary.auto_renew_monthly / totalMonthly) * 100))
      : 0;
  const manualPct = totalMonthly > 0 ? Math.max(0, 100 - autoPct) : 0;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardContent className="flex h-full flex-col justify-between py-1">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {t("dashboard.monthlySpend")}
            </p>
            <HeroNumber
              value={summary.total_monthly}
              fmt={fmtHero}
              className="mt-2 text-4xl leading-none sm:text-[42px]"
            />
          </div>

          <div className="mt-6 space-y-5 border-t border-border pt-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("dashboard.yearlySpend")}
                </p>
                <p className="mt-1 font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                  {fmtHero(summary.total_yearly)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("dashboard.activeSubscriptions")}
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <span className="font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                    {portfolio.active_count}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("dashboard.activeSubscriptionsHint")}
                  </span>
                </div>
                {(portfolio.trial_count > 0 || portfolio.cancelled_count > 0) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {portfolio.trial_count > 0 && (
                      <Link
                        to="/statistics?trial=1"
                        className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <Badge
                          variant="pending"
                          className="cursor-pointer border-dashed tabular-nums transition-[opacity] duration-150 hover:opacity-85"
                        >
                          {t("dashboard.trialCountPill", {
                            count: portfolio.trial_count,
                          })}
                        </Badge>
                      </Link>
                    )}
                    {portfolio.cancelled_count > 0 && (
                      <Link
                        to="/subscriptions"
                        className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <Badge
                          variant="secondary"
                          className="cursor-pointer tabular-nums transition-[opacity] duration-150 hover:opacity-85"
                        >
                          {t("dashboard.cancelledCountPill", {
                            count: portfolio.cancelled_count,
                          })}
                        </Badge>
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </div>

            {totalMonthly > 0 && (
              <div className="space-y-2">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                  {autoPct > 0 && (
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${autoPct}%` }}
                      aria-hidden="true"
                    />
                  )}
                  {manualPct > 0 && (
                    <div
                      className="h-full bg-chart-3"
                      style={{ width: `${manualPct}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <Link
                    to="/statistics?auto=1"
                    className="inline-flex items-center gap-1.5 font-medium tabular-nums text-text-secondary transition-[color] duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span
                      className="size-2 shrink-0 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                    <span>
                      {t("dashboard.autoRenewRatio", {
                        amount: fmtCompact(summary.auto_renew_monthly),
                        count: summary.auto_renew_count,
                      })}
                    </span>
                  </Link>
                  <Link
                    to="/statistics?auto=0"
                    className="inline-flex items-center gap-1.5 font-medium tabular-nums text-text-secondary transition-[color] duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span
                      className="size-2 shrink-0 rounded-full bg-chart-3"
                      aria-hidden="true"
                    />
                    <span>
                      {t("dashboard.manualRenewRatio", {
                        amount: fmtCompact(summary.manual_renew_monthly),
                        count: summary.manual_renew_count,
                      })}
                    </span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardContent className="flex h-full flex-col justify-between py-1">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {t("dashboard.nextMonthProjection")}
            </p>
            <HeroNumber
              value={summary.next_30_days_total}
              fmt={fmtHero}
              className="mt-2 text-3xl leading-none sm:text-4xl"
            />
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">
              {t("dashboard.nextMonthProjectionSubtitle")}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium tabular-nums text-text-secondary">
              <span>
                {t("dashboard.next30ActiveCharges", {
                  count: schedule.activeCount,
                })}
              </span>
              {schedule.trialCount > 0 && (
                <Link
                  to="/statistics?trial=1"
                  className="text-pending hover:underline underline-offset-4"
                >
                  {t("dashboard.next30TrialNote", {
                    count: schedule.trialCount,
                  })}
                </Link>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-border pt-4 text-sm">
            <Link
              to="/calendar"
              className="inline-flex items-center gap-1 font-medium text-primary hover:text-primary-hover hover:underline underline-offset-4"
            >
              <span>{t("dashboard.viewCalendar")}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/statistics"
              className="inline-flex items-center gap-1 font-medium text-text-secondary hover:text-foreground hover:underline underline-offset-4"
            >
              <span>{t("dashboard.viewStatistics")}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
