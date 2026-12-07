import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { Compass, Loader2, Plus } from "lucide-react";
import { useAuth } from "@/auth-hook";
import {
  acknowledgeSubscription,
  listSubscriptions,
  unacknowledgeSubscription,
  updateSubscription,
} from "@/api/subscriptions";
import { getStatistics } from "@/api/statistics";
import type {
  StatisticsOverview,
  Subscription,
  SubscriptionCreate,
} from "@/api/types";
import {
  buildActionQueue,
  buildTopCategories,
  buildUpcomingSchedule,
  findPeakForecastMonth,
} from "@/lib/dashboard";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import SubscriptionForm from "@/components/SubscriptionForm";
import RenewSubscriptionDialog from "@/components/RenewSubscriptionDialog";
import { toast } from "@/components/ui/toast-store";
import { formatBillingDate } from "@/lib/due";
import { isNonAuthError, toastError } from "@/lib/utils";
import { ActionQueueBand } from "@/components/dashboard/ActionQueueBand";
import { OverviewBand } from "@/components/dashboard/OverviewBand";
import { UpcomingScheduleCard } from "@/components/dashboard/UpcomingScheduleCard";
import { SpendPulseColumn } from "@/components/dashboard/SpendPulseColumn";

interface DashboardPageProps {
  onAddSubscription: () => void;
  reminderDays: number;
}

// Reuses GET /subscriptions + GET /statistics?forecast_months=6 so Dashboard
// stays strictly aligned with Calendar and Statistics without a separate backend
// aggregation contract.
// See ADR 2026-12-07-dashboard-command-center.
export default function DashboardPage({
  onAddSubscription,
  reminderDays,
}: DashboardPageProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [statistics, setStatistics] = useState<StatisticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [renewingSub, setRenewingSub] = useState<Subscription | null>(null);

  const requestIdRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(
    async (silent = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const reqId = ++requestIdRef.current;
      if (silent && hasLoadedRef.current) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(false);

      try {
        const [subsData, statsData] = await Promise.all([
          listSubscriptions(),
          getStatistics({ forecast_months: 6 }, controller.signal),
        ]);
        if (reqId !== requestIdRef.current) return;
        setSubscriptions(subsData);
        setStatistics(statsData);
        hasLoadedRef.current = true;
      } catch (err) {
        if (axios.isCancel(err) || reqId !== requestIdRef.current) return;
        if (!hasLoadedRef.current) {
          setLoadError(true);
        }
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
    [t]
  );

  useEffect(() => {
    void fetchData(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchData]);

  const locale = i18n.language;
  const baseCurrency =
    statistics?.base_currency ?? user?.base_currency ?? "CNY";

  const projectionOptions = useMemo(
    () => ({
      today: new Date(),
      reminderDays,
      baseCurrency,
    }),
    // Re-evaluate `today` whenever dataset reloads
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reminderDays, baseCurrency, subscriptions, statistics]
  );

  const actionQueue = useMemo(
    () => buildActionQueue(subscriptions, projectionOptions),
    [subscriptions, projectionOptions]
  );

  const schedule = useMemo(
    () => buildUpcomingSchedule(subscriptions, projectionOptions, 30),
    [subscriptions, projectionOptions]
  );

  const topCategories = useMemo(
    () => buildTopCategories(statistics?.breakdowns.by_category ?? [], 4),
    [statistics]
  );

  const peakMonth = useMemo(
    () => findPeakForecastMonth(statistics?.forecast.months ?? []),
    [statistics]
  );

  const handleAcknowledge = async (sub: Subscription) => {
    try {
      const updated = await acknowledgeSubscription(sub.id);
      setSubscriptions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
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
      const updated = await unacknowledgeSubscription(sub.id);
      setSubscriptions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      toast({ title: t("dashboard.undoneTitle") });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  };

  const handleEditSubmit = async (data: SubscriptionCreate) => {
    if (!editingSub) return;
    await updateSubscription(editingSub.id, data);
    setEditingSub(null);
    toast({ title: t("dashboard.updatedTitle") });
    await fetchData(true);
  };

  const handleOpenRenew = (sub: Subscription) => {
    setEditingSub(null);
    setRenewingSub(sub);
  };

  const handleRenewed = async (updated: Subscription) => {
    setSubscriptions((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    toast({
      title: t("renewals.renewedTitle"),
      message: t("renewals.renewedMessage", {
        date: formatBillingDate(updated.next_billing_date, locale),
      }),
    });
    await fetchData(true);
  };

  const handleSubscriptionMutated = (updated: Subscription) => {
    setSubscriptions((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    setEditingSub((prev) => (prev && prev.id === updated.id ? updated : prev));
    void fetchData(true);
  };

  const hasAnySubscriptions = subscriptions.length > 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
              {t("dashboard.title")}
            </h1>
            {refreshing && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground"
              >
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                <span>{t("dashboard.refreshing")}</span>
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {!loading && !loadError && hasAnySubscriptions
              ? actionQueue.length > 0
                ? t("dashboard.subtitleDue", { count: actionQueue.length })
                : t("dashboard.subtitleClear", { days: reminderDays })
              : t("subscriptions.subtitle")}
          </p>
        </div>
        {(loading || loadError || hasAnySubscriptions) && (
          <Button onClick={onAddSubscription} className="self-start sm:self-auto">
            <Plus className="size-4" aria-hidden="true" />
            {t("dashboard.addSubscription")}
          </Button>
        )}
      </header>

      {loading ? (
        <div
          className="space-y-5"
          role="status"
          aria-live="polite"
          aria-label={t("dashboard.loading")}
        >
          <div className="h-24 animate-pulse rounded-xl border border-border bg-card/70" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-52 animate-pulse rounded-xl border border-border bg-card/70 lg:col-span-7" />
            <div className="h-52 animate-pulse rounded-xl border border-border bg-card/70 lg:col-span-5" />
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-80 animate-pulse rounded-xl border border-border bg-card/70 lg:col-span-7" />
            <div className="flex flex-col gap-5 lg:col-span-5">
              <div className="h-56 animate-pulse rounded-xl border border-border bg-card/70" />
              <div className="h-48 animate-pulse rounded-xl border border-border bg-card/70" />
            </div>
          </div>
        </div>
      ) : loadError ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={() => void fetchData(false)}
        />
      ) : !hasAnySubscriptions ? (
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
        statistics && (
          <>
            <ActionQueueBand
              items={actionQueue}
              reminderDays={reminderDays}
              baseCurrency={baseCurrency}
              locale={locale}
              onAcknowledge={(sub) => void handleAcknowledge(sub)}
              onRenew={handleOpenRenew}
              onSelectSubscription={setEditingSub}
            />

            <OverviewBand
              summary={statistics.summary}
              portfolio={statistics.portfolio}
              schedule={schedule}
              baseCurrency={baseCurrency}
              locale={locale}
            />

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <UpcomingScheduleCard
                schedule={schedule}
                baseCurrency={baseCurrency}
                locale={locale}
                onAcknowledge={(sub) => void handleAcknowledge(sub)}
                onRenew={handleOpenRenew}
                onSelectSubscription={setEditingSub}
              />

              <SpendPulseColumn
                months={statistics.forecast.months}
                peakMonth={peakMonth}
                topCategories={topCategories}
                baseCurrency={baseCurrency}
                locale={locale}
              />
            </div>
          </>
        )
      )}

      <SubscriptionForm
        key={editingSub ? `dashboard-edit-${editingSub.id}` : "dashboard-edit-idle"}
        open={editingSub !== null}
        onOpenChange={(open) => {
          if (!open) setEditingSub(null);
        }}
        subscription={editingSub}
        onSubmit={handleEditSubmit}
        onRequestRenew={handleOpenRenew}
        onSubscriptionMutated={handleSubscriptionMutated}
      />

      <RenewSubscriptionDialog
        open={renewingSub !== null}
        onOpenChange={(open) => {
          if (!open) setRenewingSub(null);
        }}
        subscription={renewingSub}
        onRenewed={(res) => handleRenewed(res.subscription)}
      />
    </div>
  );
}
