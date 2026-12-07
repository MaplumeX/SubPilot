import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FilterX,
  Plus,
} from "lucide-react";
import { useAuth } from "@/auth-hook";
import {
  acknowledgeSubscription,
  listSubscriptions,
  unacknowledgeSubscription,
  updateSubscription,
} from "@/api/subscriptions";
import { listCategories } from "@/api/categories";
import { listPaymentMethods } from "@/api/payment_methods";
import type {
  Category,
  PaymentMethod,
  Subscription,
  SubscriptionCreate,
} from "@/api/types";
import {
  filterCalendarSubscriptions,
  findNextEventMonth,
  projectMonthEvents,
  summarizeMonth,
  toISODate,
  type CalendarEvent,
  type CalendarFilters,
} from "@/lib/calendar";
import { buildIcsContent, downloadIcsFile } from "@/lib/ics";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-store";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import SubscriptionForm from "@/components/SubscriptionForm";
import RenewSubscriptionDialog from "@/components/RenewSubscriptionDialog";
import CalendarToolbar, {
  type CalendarViewMode,
} from "@/components/calendar/CalendarToolbar";
import CalendarAgenda from "@/components/calendar/CalendarAgenda";
import DayDetailSheet from "@/components/calendar/DayDetailSheet";
import { formatBillingDate } from "@/lib/due";
import { cn, isNonAuthError, toastError } from "@/lib/utils";

const MAX_VISIBLE_EVENTS = 2;
const WEEK_DAYS = 7;
const VIEW_STORAGE_KEY = "calendar-view-mode";

const DEFAULT_FILTERS: CalendarFilters = {
  status: "all",
  category: "all",
  paymentMethod: "all",
};

/** Resolve the first day of the week (0 = Sunday, 1 = Monday) for a locale. */
function getFirstDayOfWeek(locale: string): 0 | 1 {
  try {
    const loc = new Intl.Locale(locale) as Intl.Locale & {
      weekInfo?: { firstDay: number };
    };
    const first = loc.weekInfo?.firstDay;
    if (first == null) return 0;
    return first === 1 ? 1 : 0;
  } catch {
    return 0;
  }
}

function firstOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getInitialViewMode(): CalendarViewMode {
  try {
    const stored = sessionStorage.getItem(VIEW_STORAGE_KEY);
    if (stored === "month" || stored === "agenda") return stored;
  } catch {
    // sessionStorage unavailable
  }
  if (typeof window !== "undefined" && window.innerWidth < 640) {
    return "agenda";
  }
  return "month";
}

function formatCompactSubtotal(
  value: number,
  currency: string,
  locale: string
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: value < 100 && !Number.isInteger(value) ? 2 : 0,
  }).format(value);
}

interface CalendarPageProps {
  now?: Date;
  reminderDays?: number;
}

export default function CalendarPage({
  now,
  reminderDays = 3,
}: CalendarPageProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const today = useMemo(() => now ?? new Date(), [now]);
  const baseCurrency = user?.base_currency ?? "CNY";
  const locale = i18n.language;

  const [cursor, setCursor] = useState<Date>(() => firstOfMonth(today));
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [viewMode, setViewMode] = useState<CalendarViewMode>(getInitialViewMode);
  const [filters, setFilters] = useState<CalendarFilters>(DEFAULT_FILTERS);
  const [selectedDayISO, setSelectedDayISO] = useState<string | null>(null);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [renewingSub, setRenewingSub] = useState<Subscription | null>(null);
  const [busySubId, setBusySubId] = useState<number | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [subsData, catsData, pmsData] = await Promise.all([
        listSubscriptions(),
        listCategories(),
        listPaymentMethods(),
      ]);
      setSubscriptions(subsData);
      setCategories(catsData);
      setPaymentMethods(pmsData);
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
    void fetchData();
  }, [fetchData]);

  const handleViewModeChange = (mode: CalendarViewMode) => {
    setViewMode(mode);
    try {
      sessionStorage.setItem(VIEW_STORAGE_KEY, mode);
    } catch {
      // sessionStorage unavailable
    }
  };

  const hasActiveFilters =
    filters.status !== "all" ||
    filters.category !== "all" ||
    filters.paymentMethod !== "all";

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const calendarEligibleSubs = useMemo(
    () => subscriptions.filter((sub) => sub.status !== "cancelled"),
    [subscriptions]
  );

  const filteredSubs = useMemo(
    () => filterCalendarSubscriptions(subscriptions, filters),
    [subscriptions, filters]
  );

  const { events, eventsByDay } = useMemo(
    () =>
      projectMonthEvents(
        filteredSubs,
        cursor.getFullYear(),
        cursor.getMonth(),
        { today, reminderDays, baseCurrency }
      ),
    [filteredSubs, cursor, today, reminderDays, baseCurrency]
  );

  const summary = useMemo(() => summarizeMonth(events), [events]);

  const nextEventMonth = useMemo(() => {
    if (events.length > 0 || filteredSubs.length === 0) return null;
    return findNextEventMonth(
      filteredSubs,
      cursor.getFullYear(),
      cursor.getMonth()
    );
  }, [events.length, filteredSubs, cursor]);

  const firstDay = getFirstDayOfWeek(locale);

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const base = new Date(2024, 0, 7);
    const labels: string[] = [];
    for (let i = 0; i < WEEK_DAYS; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + firstDay + i);
      labels.push(fmt.format(d));
    }
    return labels;
  }, [locale, firstDay]);

  const gridDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstOfMonthDate = new Date(year, month, 1);
    const offset =
      (firstOfMonthDate.getDay() - firstDay + WEEK_DAYS) % WEEK_DAYS;
    const start = new Date(year, month, 1 - offset);
    const days: Date[] = [];
    for (let i = 0; i < WEEK_DAYS * 6; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(d);
    }
    return days;
  }, [cursor, firstDay]);

  const monthFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }),
    [locale]
  );

  const monthLabel = monthFormatter.format(cursor);
  const nextMonthLabel = nextEventMonth
    ? monthFormatter.format(
        new Date(nextEventMonth.year, nextEventMonth.monthIndex, 1)
      )
    : null;

  const isCurrentMonth =
    cursor.getFullYear() === today.getFullYear() &&
    cursor.getMonth() === today.getMonth();

  const goPrev = () => {
    setSelectedDayISO(null);
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() - 1, 1));
  };
  const goNext = () => {
    setSelectedDayISO(null);
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + 1, 1));
  };
  const goToday = () => {
    setSelectedDayISO(null);
    setCursor(firstOfMonth(today));
  };
  const jumpToMonth = (year: number, monthIndex: number) => {
    setSelectedDayISO(null);
    setCursor(new Date(year, monthIndex, 1));
  };

  const replaceSubscription = (updated: Subscription) => {
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  };

  const handleUnacknowledge = async (sub: Subscription) => {
    setBusySubId(sub.id);
    try {
      const updated = await unacknowledgeSubscription(sub.id);
      replaceSubscription(updated);
      toast({ title: t("dashboard.undoneTitle") });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    } finally {
      setBusySubId(null);
    }
  };

  const handleAcknowledge = async (sub: Subscription) => {
    setBusySubId(sub.id);
    try {
      const updated = await acknowledgeSubscription(sub.id);
      replaceSubscription(updated);
      toast({
        title: t("dashboard.acknowledgedTitle"),
        message: t("dashboard.acknowledgedMessage"),
        action: {
          label: t("dashboard.acknowledgedAction"),
          onClick: () => void handleUnacknowledge(updated),
        },
      });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    } finally {
      setBusySubId(null);
    }
  };

  const handleOpenEdit = (sub: Subscription) => {
    // Close DayDetailSheet before opening SubscriptionForm so two z-40 sheets
    // never contend on @base-ui/react/dialog focus traps.
    setSelectedDayISO(null);
    setRenewingSub(null);
    setEditingSub(sub);
  };

  const handleOpenRenew = (sub: Subscription) => {
    // Close any open z-40 sheet before opening RenewSubscriptionDialog.
    setSelectedDayISO(null);
    setEditingSub(null);
    setRenewingSub(sub);
  };

  const handleRenewed = (updated: Subscription) => {
    replaceSubscription(updated);
    toast({
      title: t("renewals.renewedTitle"),
      message: t("renewals.renewedMessage", {
        date: formatBillingDate(updated.next_billing_date, locale),
      }),
    });
  };

  const handleSubscriptionMutated = (updated: Subscription) => {
    replaceSubscription(updated);
    setEditingSub((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

  const handleUpdateSubscription = async (data: SubscriptionCreate) => {
    if (!editingSub) return;
    const updated = await updateSubscription(editingSub.id, data);
    replaceSubscription(updated);
    setEditingSub(null);
    toast({ title: t("calendar.subscriptionUpdated") });
  };

  const handleExportIcs = () => {
    const { content, eventCount } = buildIcsContent(filteredSubs, {
      today,
      reminderDays,
      baseCurrency,
      months: 12,
    });
    if (eventCount === 0) {
      toast({ title: t("calendar.exportEmpty") });
      return;
    }
    const stamp = toISODate(today);
    downloadIcsFile(content, `subpilot-calendar-${stamp}.ics`);
    toast({ title: t("calendar.exportSuccess", { count: eventCount }) });
  };

  const todayISO = toISODate(today);
  const selectedDayEvents = selectedDayISO
    ? (eventsByDay.get(selectedDayISO) ?? [])
    : [];

  const hasAnyCalendarSubs = calendarEligibleSubs.length > 0;
  const isFilteredEmpty =
    !loading &&
    !loadError &&
    hasAnyCalendarSubs &&
    hasActiveFilters &&
    filteredSubs.length === 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
            {t("calendar.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("calendar.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={goPrev}
              aria-label={t("calendar.prevMonth")}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <p
              className="min-w-[136px] px-2 text-center font-heading text-sm font-semibold font-variant-numeric tabular-nums text-foreground"
              aria-live="polite"
            >
              {monthLabel}
            </p>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={goNext}
              aria-label={t("calendar.nextMonth")}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <Button variant="outline" size="sm" onClick={goToday}>
            <CalendarDays
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            {t("calendar.today")}
          </Button>
        </div>
      </header>

      {loadError ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={() => void fetchData()}
        />
      ) : loading ? (
        <CalendarSkeleton viewMode={viewMode} label={t("calendar.loadingLabel")} />
      ) : !hasAnyCalendarSubs ? (
        <EmptyState
          icon={<CalendarDays className="size-6" />}
          title={t("calendar.noSubscriptions")}
          description={t("subscriptions.noSubscriptionsHint")}
          action={
            <Button render={<Link to="/subscriptions" />}>
              <Plus className="size-4" aria-hidden="true" />
              {t("calendar.addFirst")}
            </Button>
          }
        />
      ) : (
        <>
          <CalendarToolbar
            summary={summary}
            baseCurrency={baseCurrency}
            locale={locale}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            filters={filters}
            onFiltersChange={setFilters}
            onResetFilters={resetFilters}
            hasActiveFilters={hasActiveFilters}
            categories={categories}
            paymentMethods={paymentMethods}
            onExportIcs={handleExportIcs}
            exportDisabled={filteredSubs.length === 0}
          />

          {isFilteredEmpty ? (
            <EmptyState
              icon={<FilterX className="size-6" />}
              title={t("calendar.noMatchTitle")}
              description={t("calendar.noMatchHint")}
              action={
                <Button type="button" variant="outline" onClick={resetFilters}>
                  {t("calendar.resetFilters")}
                </Button>
              }
            />
          ) : viewMode === "agenda" ? (
            events.length > 0 ? (
              <CalendarAgenda
                events={events}
                todayISO={todayISO}
                today={today}
                baseCurrency={baseCurrency}
                locale={locale}
                onSelectDate={(iso) => setSelectedDayISO(iso)}
              />
            ) : (
              <EmptyMonthCard
                nextEventMonth={nextEventMonth}
                nextMonthLabel={nextMonthLabel}
                isCurrentMonth={isCurrentMonth}
                onJumpNext={() => {
                  if (nextEventMonth) {
                    jumpToMonth(nextEventMonth.year, nextEventMonth.monthIndex);
                  }
                }}
                onBackToday={goToday}
              />
            )
          ) : (
            <div role="grid" aria-label={monthLabel} className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <div
                  role="row"
                  className="grid grid-cols-7 border-b border-border bg-muted/40"
                >
                  {weekdayLabels.map((label, i) => (
                    <div
                      key={i}
                      role="columnheader"
                      className="flex h-10 items-center justify-center px-1 text-xs font-medium text-muted-foreground"
                    >
                      {label}
                    </div>
                  ))}
                </div>

                <div className="divide-y divide-border">
                  {Array.from({ length: 6 }).map((_, weekIdx) => (
                    <div
                      key={weekIdx}
                      role="row"
                      className="grid grid-cols-7 gap-px bg-border"
                    >
                      {gridDays
                        .slice(
                          weekIdx * WEEK_DAYS,
                          weekIdx * WEEK_DAYS + WEEK_DAYS
                        )
                        .map((day) => {
                          const iso = toISODate(day);
                          const inMonth = day.getMonth() === cursor.getMonth();
                          const isPast = inMonth && iso < todayISO;
                          const isToday = inMonth && iso === todayISO;
                          const dayEvents = inMonth
                            ? (eventsByDay.get(iso) ?? [])
                            : [];
                          const dailyActiveTotal = inMonth
                            ? (summary.dailyActiveTotals.get(iso) ?? 0)
                            : 0;

                          return (
                            <DayCell
                              key={iso}
                              day={day}
                              iso={iso}
                              inMonth={inMonth}
                              isPast={isPast}
                              isToday={isToday}
                              events={dayEvents}
                              dailyActiveTotal={dailyActiveTotal}
                              isSelected={selectedDayISO === iso}
                              onSelect={() => setSelectedDayISO(iso)}
                              baseCurrency={baseCurrency}
                              locale={locale}
                            />
                          );
                        })}
                    </div>
                  ))}
                </div>
              </div>

              {events.length === 0 && (
                <EmptyMonthCard
                  compact
                  nextEventMonth={nextEventMonth}
                  nextMonthLabel={nextMonthLabel}
                  isCurrentMonth={isCurrentMonth}
                  onJumpNext={() => {
                    if (nextEventMonth) {
                      jumpToMonth(
                        nextEventMonth.year,
                        nextEventMonth.monthIndex
                      );
                    }
                  }}
                  onBackToday={goToday}
                />
              )}
            </div>
          )}
        </>
      )}

      <DayDetailSheet
        open={selectedDayISO !== null && selectedDayEvents.length > 0}
        onOpenChange={(open) => {
          if (!open) setSelectedDayISO(null);
        }}
        isoDate={selectedDayISO}
        events={selectedDayEvents}
        today={today}
        baseCurrency={baseCurrency}
        locale={locale}
        busySubId={busySubId}
        onAcknowledge={(sub) => void handleAcknowledge(sub)}
        onUnacknowledge={(sub) => void handleUnacknowledge(sub)}
        onRenew={handleOpenRenew}
        onEdit={handleOpenEdit}
      />

      <SubscriptionForm
        key={editingSub ? `cal-edit-${editingSub.id}` : "cal-edit-closed"}
        open={editingSub !== null}
        onOpenChange={(open) => {
          if (!open) setEditingSub(null);
        }}
        subscription={editingSub}
        onSubmit={handleUpdateSubscription}
        onRequestRenew={handleOpenRenew}
        onSubscriptionMutated={handleSubscriptionMutated}
      />

      <RenewSubscriptionDialog
        open={renewingSub !== null}
        onOpenChange={(open) => {
          if (!open) setRenewingSub(null);
        }}
        subscription={renewingSub}
        paymentMethods={paymentMethods}
        onRenewed={(res) => handleRenewed(res.subscription)}
      />
    </div>
  );
}

function DayCell({
  day,
  iso,
  inMonth,
  isPast,
  isToday,
  events,
  dailyActiveTotal,
  isSelected,
  onSelect,
  baseCurrency,
  locale,
}: {
  day: Date;
  iso: string;
  inMonth: boolean;
  isPast: boolean;
  isToday: boolean;
  events: CalendarEvent[];
  dailyActiveTotal: number;
  isSelected: boolean;
  onSelect: () => void;
  baseCurrency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const hasEvents = events.length > 0;
  const visibleEvents = events.slice(0, MAX_VISIBLE_EVENTS);
  const hiddenCount = events.length - visibleEvents.length;
  const triggerLabel = String(day.getDate());

  const hasUrgent = events.some(
    (ev) => ev.state === "dueSoon" || ev.state === "trial"
  );
  const allAcknowledged =
    hasEvents && events.every((ev) => ev.state === "acknowledged");

  const numberSpan = isToday ? (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-variant-numeric tabular-nums text-xs font-semibold text-primary-foreground">
      {triggerLabel}
    </span>
  ) : (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center font-variant-numeric tabular-nums text-sm font-medium",
        !inMonth
          ? "text-muted-foreground/45"
          : isPast
            ? "text-muted-foreground"
            : "text-foreground"
      )}
    >
      {triggerLabel}
    </span>
  );

  const cellBase = cn(
    "relative flex min-h-18 flex-col p-1.5 text-left align-top transition-colors duration-150 sm:min-h-28 sm:p-2",
    inMonth ? "bg-card" : "bg-background/85"
  );

  if (!hasEvents) {
    return (
      <div
        role="gridcell"
        data-date={iso}
        className={cellBase}
        aria-disabled={!inMonth}
      >
        {numberSpan}
      </div>
    );
  }

  return (
    <button
      type="button"
      role="gridcell"
      data-date={iso}
      onClick={onSelect}
      aria-pressed={isSelected}
      aria-label={t("calendar.dayEvents", {
        count: events.length,
        date: triggerLabel,
      })}
      className={cn(
        cellBase,
        "w-full min-w-0 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
        isSelected && "bg-muted/60 outline-2 outline-offset-[-2px] outline-ring"
      )}
    >
      <div className="flex w-full min-w-0 items-center justify-between gap-1">
        {numberSpan}

        {/* Compact desktop daily subtotal (>= 640px) */}
        {dailyActiveTotal > 0 && (
          <span
            className="hidden min-w-0 truncate text-xs font-semibold font-variant-numeric tabular-nums text-text-secondary sm:inline"
            title={formatCompactSubtotal(dailyActiveTotal, baseCurrency, locale)}
          >
            {formatCompactSubtotal(dailyActiveTotal, baseCurrency, locale)}
          </span>
        )}

        {/* Mobile indicator dot (< 640px) */}
        <span
          className={cn(
            "inline-flex size-2 shrink-0 rounded-full sm:hidden",
            hasUrgent
              ? "bg-pending"
              : allAcknowledged
                ? "bg-success"
                : "bg-primary"
          )}
          aria-hidden="true"
        />
      </div>

      {/* Mobile count (< 640px) */}
      <span className="mt-1 font-variant-numeric tabular-nums text-xs font-medium text-text-secondary sm:hidden">
        {events.length}
      </span>

      {/* Desktop event pills (>= 640px, strict 12px floor) */}
      <div className="mt-1.5 hidden w-full min-w-0 flex-col gap-1 sm:flex">
        {visibleEvents.map((ev) => (
          <EventPill key={ev.id} event={ev} />
        ))}
        {hiddenCount > 0 && (
          <span className="truncate px-1 text-xs font-medium text-muted-foreground">
            {t("calendar.more", { count: hiddenCount })}
          </span>
        )}
      </div>
    </button>
  );
}

function EventPill({ event }: { event: CalendarEvent }) {
  const { state, subscription } = event;

  const toneClass =
    state === "acknowledged"
      ? "border-success-border bg-success-surface text-success"
      : state === "dueSoon"
        ? "border-pending-border bg-pending-surface text-pending"
        : state === "trial"
          ? "border-dashed border-pending-border bg-pending-surface text-pending"
          : "border-primary/20 bg-primary-subtle text-primary";

  return (
    <span
      className={cn(
        "flex w-full min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium leading-tight",
        toneClass
      )}
      title={subscription.name}
    >
      {state === "acknowledged" && (
        <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
      )}
      {state === "dueSoon" && (
        <BellRing className="size-3 shrink-0" aria-hidden="true" />
      )}
      {state === "trial" && (
        <Clock className="size-3 shrink-0" aria-hidden="true" />
      )}
      <span className="min-w-0 truncate">{subscription.name}</span>
    </span>
  );
}

function EmptyMonthCard({
  compact = false,
  nextEventMonth,
  nextMonthLabel,
  isCurrentMonth,
  onJumpNext,
  onBackToday,
}: {
  compact?: boolean;
  nextEventMonth: { year: number; monthIndex: number } | null;
  nextMonthLabel: string | null;
  isCurrentMonth: boolean;
  onJumpNext: () => void;
  onBackToday: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card text-center",
        compact ? "px-4 py-4 sm:flex-row sm:justify-between sm:text-left" : "px-6 py-12"
      )}
    >
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-foreground">
          {t("calendar.noBilling")}
        </p>
        {!compact && (
          <p className="text-xs text-muted-foreground">
            {t("calendar.noBillingHint")}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {nextEventMonth && nextMonthLabel && (
          <Button type="button" variant="outline" size="sm" onClick={onJumpNext}>
            <span>{t("calendar.jumpToNext", { month: nextMonthLabel })}</span>
            <ArrowRight className="size-3.5 text-primary" aria-hidden="true" />
          </Button>
        )}
        {!isCurrentMonth && (
          <Button type="button" variant="ghost" size="sm" onClick={onBackToday}>
            {t("calendar.backToCurrentMonth")}
          </Button>
        )}
      </div>
    </div>
  );
}

function CalendarSkeleton({
  viewMode,
  label,
}: {
  viewMode: CalendarViewMode;
  label: string;
}) {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="h-[88px] rounded-xl border border-border bg-card animate-pulse" />
      <div className="flex flex-wrap gap-2">
        <div className="h-8 w-[140px] rounded-lg bg-card border border-border animate-pulse" />
        <div className="h-8 w-[152px] rounded-lg bg-card border border-border animate-pulse" />
        <div className="h-8 w-[156px] rounded-lg bg-card border border-border animate-pulse" />
      </div>
      {viewMode === "agenda" ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-border bg-card animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex h-10 items-center justify-center">
                <div className="h-3 w-7 rounded bg-muted animate-pulse" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-border">
            {Array.from({ length: WEEK_DAYS * 6 }).map((_, i) => (
              <div
                key={i}
                className="h-20 bg-card/70 animate-pulse sm:h-28"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
