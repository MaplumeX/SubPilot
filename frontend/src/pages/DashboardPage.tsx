import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  getStats,
  getForecast,
  acknowledgeSubscription,
  unacknowledgeSubscription,
} from "@/api/subscriptions";
import type {
  SubscriptionStats,
  Subscription,
  SubscriptionForecast,
} from "@/api/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import {
  ShieldCheck,
  BellRing,
  CheckCircle2,
  Plus,
  ArrowRight,
  Compass,
} from "lucide-react";
import { toast } from "@/components/ui/toast-store";
import { formatDueLabel } from "@/lib/due";
import { formatCurrency } from "@/lib/currencies";
import { cn, isNonAuthError, toastError } from "@/lib/utils";

interface DashboardPageProps {
  onAddSubscription: () => void;
  reminderDays: number;
}

/** Count-up a number toward `target` over ~550ms, reduced-motion aware. */
function useCountUp(target: number) {
  const [value, setValue] = useState(0);
  const frame = useRef<number | null>(null);
  const reduce = useRef(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      reduce.current = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
    }
  }, []);
  useEffect(() => {
    if (reduce.current) {
      setValue(target);
      return;
    }
    const start = performance.now();
    const from = 0;
    const dur = 550;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 4);
      setValue(from + (target - from) * eased);
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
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

export default function DashboardPage({
  onAddSubscription,
  reminderDays,
}: DashboardPageProps) {
  const { t, i18n } = useTranslation();
  const [stats, setStats] = useState<SubscriptionStats | null>(null);
  const [forecast, setForecast] = useState<SubscriptionForecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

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

  const locale = i18n.language;
  const baseCurrency =
    forecast?.base_currency ?? stats?.base_currency ?? "CNY";
  const fmt = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: baseCurrency,
      maximumFractionDigits: value < 100 ? 2 : 0,
    }).format(value);

  const handleAcknowledge = async (sub: Subscription) => {
    try {
      await acknowledgeSubscription(sub.id);
      setStats((prev) =>
        prev
          ? {
              ...prev,
              due_soon: prev.due_soon.filter((s) => s.id !== sub.id),
            }
          : prev
      );
      toast({
        title: t("dashboard.acknowledgedTitle"),
        message: t("dashboard.acknowledgedMessage"),
        action: {
          label: t("dashboard.acknowledgedAction"),
          onClick: () => void handleUndoAcknowledge(sub),
        },
      });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  };

  const handleUndoAcknowledge = async (sub: Subscription) => {
    try {
      await unacknowledgeSubscription(sub.id);
      setStats((prev) =>
        prev
          ? {
              ...prev,
              due_soon: [sub, ...prev.due_soon],
            }
          : prev
      );
      toast({ title: t("dashboard.undoneTitle") });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  };

  const dueSoon = stats?.due_soon ?? [];
  const hasSubscriptions = (stats?.count ?? 0) > 0;
  const isAllClear = !loading && !loadError && hasSubscriptions && dueSoon.length === 0;
  const monthlySpend = stats?.total_monthly ?? 0;
  const yearlySpend = stats?.total_yearly ?? 0;
  const next30Days = forecast?.next_30_days_total ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
            {t("dashboard.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {!loading && !loadError && hasSubscriptions
              ? dueSoon.length > 0
                ? t("dashboard.subtitleDue", { count: dueSoon.length })
                : t("dashboard.subtitleClear", { days: reminderDays })
              : t("subscriptions.subtitle")}
          </p>
        </div>
        <Button onClick={onAddSubscription} className="self-start sm:self-auto">
          <Plus className="size-4" aria-hidden="true" />
          {t("dashboard.addSubscription")}
        </Button>
      </header>

      {loading ? (
        <div className="space-y-5" role="status" aria-live="polite" aria-label={t("dashboard.loading")}>
          <div className="h-24 rounded-xl border border-border bg-card/70 animate-pulse" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-52 rounded-xl border border-border bg-card/70 animate-pulse lg:col-span-7" />
            <div className="h-52 rounded-xl border border-border bg-card/70 animate-pulse lg:col-span-5" />
          </div>
        </div>
      ) : loadError ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={() => void fetchData()}
        />
      ) : !hasSubscriptions ? (
        <EmptyState
          icon={<Compass className="size-6" />}
          title={t("dashboard.emptyTitle")}
          description={t("dashboard.emptyDescription")}
          action={
            <Button onClick={onAddSubscription}>
              <Plus className="size-4" aria-hidden="true" />
              {t("dashboard.addSubscription")}
            </Button>
          }
        />
      ) : (
        <>
          {/* Priority Band — renewal-first amber queue or calm all-clear reassurance strip */}
          {dueSoon.length > 0 ? (
            <section
              aria-label={t("dashboard.dueSoon")}
              className="rounded-xl border border-pending-border bg-pending-surface p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-heading text-base font-semibold text-pending">
                  <BellRing className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t("dashboard.dueSoon")}</span>
                </h2>
                <Badge variant="pending" className="tabular-nums">
                  {dueSoon.length}
                </Badge>
              </div>
              <ul className="mt-4 flex flex-col gap-2.5" role="list">
                {dueSoon.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex flex-col gap-3 rounded-lg border border-pending-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                        <AvatarImage
                          src={sub.logo_url ?? undefined}
                          alt={sub.name}
                          className="rounded-lg object-contain"
                        />
                        <AvatarFallback className="rounded-lg bg-muted text-xs font-semibold text-text-secondary">
                          {sub.name.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground" title={sub.name}>
                          {sub.name}
                        </p>
                        {sub.category?.name && (
                          <p className="truncate text-xs text-muted-foreground">
                            {sub.category.name}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 sm:shrink-0 sm:justify-end">
                      <div className="flex items-baseline gap-2">
                        <span className="font-variant-numeric tabular-nums text-sm font-semibold text-foreground">
                          {formatCurrency(sub.price, sub.currency, locale)}
                        </span>
                        <Badge variant="pending">
                          {formatDueLabel(sub.next_billing_date, t)}
                        </Badge>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleAcknowledge(sub)}
                      >
                        <CheckCircle2 className="size-3.5 text-primary" aria-hidden="true" />
                        {t("subscriptions.acknowledge")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            isAllClear && (
              <section
                aria-label={t("dashboard.allClear")}
                className="flex items-center gap-4 rounded-xl border border-success-border bg-success-surface px-5 py-4"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card border border-success-border">
                  <ShieldCheck className="size-5 text-success" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-heading text-base font-semibold text-success">
                    {t("dashboard.allClear")}
                  </p>
                  <p className="mt-0.5 text-sm text-text-secondary">
                    {t("dashboard.allClearSubtitle", { days: reminderDays })}
                  </p>
                </div>
              </section>
            )
          )}

          {/* Asymmetric 7:5 Ledger Summary — breaks 3-equal-card grid and removes duplicate Yearly Spend */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardContent className="flex h-full flex-col justify-between py-1">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    {t("dashboard.monthlySpend")}
                  </p>
                  <HeroNumber
                    value={monthlySpend}
                    fmt={fmt}
                    className="mt-2 text-4xl leading-none sm:text-[42px]"
                  />
                </div>

                <div className="mt-7 grid grid-cols-2 gap-6 border-t border-border pt-5">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {t("dashboard.yearlySpend")}
                    </p>
                    <p className="mt-1 font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                      {fmt(yearlySpend)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {t("dashboard.activeSubscriptions")}
                    </p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-variant-numeric tabular-nums text-lg font-semibold text-foreground">
                        {stats?.count ?? 0}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {t("dashboard.activeSubscriptionsHint")}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {forecast && (
              <Card className="lg:col-span-5">
                <CardContent className="flex h-full flex-col justify-between py-1">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      {t("dashboard.nextMonthProjection")}
                    </p>
                    <HeroNumber
                      value={next30Days}
                      fmt={fmt}
                      className="mt-2 text-3xl leading-none sm:text-4xl"
                    />
                    <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">
                      {t("dashboard.nextMonthProjectionSubtitle")}
                    </p>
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
            )}
          </div>
        </>
      )}
    </div>
  );
}
