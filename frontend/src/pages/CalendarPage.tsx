import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { listSubscriptions } from "@/api/subscriptions";
import type { Subscription } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import { ChevronLeft, ChevronRight, CalendarDays, Plus } from "lucide-react";
import { formatDueLabel, isDueWithin } from "@/lib/due";
import { formatCurrency } from "@/lib/currencies";
import { cn, isNonAuthError, toastError } from "@/lib/utils";

const MAX_VISIBLE_EVENTS = 2;
const WEEK_DAYS = 7;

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

function parseISODate(dateStr: string): Date {
  return new Date(dateStr + "T00:00:00");
}

function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function firstOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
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
  const today = useMemo(() => now ?? new Date(), [now]);

  const [cursor, setCursor] = useState<Date>(() => firstOfMonth(today));
  const [subsCache, setSubsCache] = useState<Map<string, Subscription[]>>(
    () => new Map()
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openDay, setOpenDay] = useState<Date | null>(null);

  const key = monthKey(cursor);
  const cached = subsCache.get(key);

  const fetchMonth = useCallback(
    async (monthDate: Date, activeRef: { current: boolean }) => {
      const k = monthKey(monthDate);
      setLoading(true);
      setLoadError(false);
      try {
        const subs = await listSubscriptions();
        if (!activeRef.current) return;
        setSubsCache((prev) => {
          const next = new Map(prev);
          next.set(k, subs);
          return next;
        });
      } catch (err) {
        if (activeRef.current) {
          setLoadError(true);
          if (isNonAuthError(err)) {
            toastError(err, t);
          }
        }
      } finally {
        if (activeRef.current) setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (subsCache.has(key)) {
      setLoading(false);
      setLoadError(false);
      return;
    }
    const active = { current: true };
    void fetchMonth(cursor, active);
    return () => {
      active.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const handleRetry = () => {
    const active = { current: true };
    void fetchMonth(cursor, active);
  };

  const hasAnySubs = Array.from(subsCache.values()).some(
    (list) => list.length > 0
  );

  const eventsByDay = useMemo(() => {
    const map = new Map<string, Subscription[]>();
    if (!cached) return map;
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    for (const sub of cached) {
      if (sub.status !== "active" || !sub.next_billing_date) continue;
      const next = parseISODate(sub.next_billing_date);
      if (next.getFullYear() === year && next.getMonth() === month) {
        const iso = toISODate(next);
        const list = map.get(iso);
        if (list) list.push(sub);
        else map.set(iso, [sub]);
      }
    }
    return map;
  }, [cached, cursor]);

  const locale = i18n.language;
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

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }).format(cursor),
    [locale, cursor]
  );

  const goPrev = () => {
    setOpenDay(null);
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() - 1, 1));
  };
  const goNext = () => {
    setOpenDay(null);
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + 1, 1));
  };
  const goToday = () => {
    setOpenDay(null);
    setCursor(firstOfMonth(today));
  };

  const todayISO = toISODate(today);
  const monthHasEvents = eventsByDay.size > 0;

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
              className="min-w-[128px] px-2 text-center font-heading text-sm font-semibold tabular-nums text-foreground"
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
            <CalendarDays className="size-3.5 text-primary" aria-hidden="true" />
            {t("calendar.today")}
          </Button>
        </div>
      </header>

      {loadError ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={handleRetry}
        />
      ) : !loading && subsCache.size > 0 && !hasAnySubs ? (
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
      ) : loading ? (
        <div
          className="overflow-hidden rounded-xl border border-border bg-card"
          role="status"
          aria-live="polite"
          aria-label={t("calendar.loadingLabel")}
        >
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
                className="h-20 bg-card/70 animate-pulse sm:h-26"
              />
            ))}
          </div>
        </div>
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
                    .slice(weekIdx * WEEK_DAYS, weekIdx * WEEK_DAYS + WEEK_DAYS)
                    .map((day) => {
                      const iso = toISODate(day);
                      const inMonth = day.getMonth() === cursor.getMonth();
                      const isPast = inMonth && iso < todayISO;
                      const isToday = inMonth && iso === todayISO;
                      const events = eventsByDay.get(iso) ?? [];
                      const hasEvents = events.length > 0;
                      return (
                        <DayCell
                          key={iso}
                          day={day}
                          inMonth={inMonth}
                          isPast={isPast}
                          isToday={isToday}
                          events={events}
                          hasEvents={hasEvents}
                          openDay={openDay}
                          setOpenDay={setOpenDay}
                          reminderDays={reminderDays}
                          today={today}
                          t={t}
                          locale={locale}
                        />
                      );
                    })}
                </div>
              ))}
            </div>
          </div>

          {!loading && !monthHasEvents && cached && cached.length > 0 && (
            <p className="pt-2 text-center text-sm text-muted-foreground">
              {t("calendar.noBilling")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function DayCell({
  day,
  inMonth,
  isPast,
  isToday,
  events,
  hasEvents,
  openDay,
  setOpenDay,
  reminderDays,
  today,
  t,
  locale,
}: {
  day: Date;
  inMonth: boolean;
  isPast: boolean;
  isToday: boolean;
  events: Subscription[];
  hasEvents: boolean;
  openDay: Date | null;
  setOpenDay: (d: Date | null) => void;
  reminderDays: number;
  today: Date;
  t: (key: string, options?: Record<string, unknown>) => string;
  locale: string;
}) {
  const iso = toISODate(day);
  const isOpen = openDay && toISODate(openDay) === iso;

  const visibleEvents = events.slice(0, MAX_VISIBLE_EVENTS);
  const hiddenCount = events.length - visibleEvents.length;
  const triggerLabel = String(day.getDate());
  const hasDueSoon = events.some((sub) =>
    isDueWithin(sub.next_billing_date, reminderDays, today)
  );

  const numberSpan = isToday ? (
    <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary font-variant-numeric tabular-nums text-xs font-semibold text-primary-foreground">
      {triggerLabel}
    </span>
  ) : (
    <span
      className={cn(
        "inline-flex h-6 items-center font-variant-numeric tabular-nums text-sm font-medium",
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
    "relative flex min-h-18 flex-col p-1.5 text-left align-top transition-colors sm:min-h-26 sm:p-2",
    inMonth ? "bg-card" : "bg-muted/25"
  );

  if (!hasEvents) {
    return (
      <div role="gridcell" className={cellBase} aria-disabled={!inMonth}>
        {numberSpan}
      </div>
    );
  }

  return (
    <Popover
      open={!!isOpen}
      onOpenChange={(open) => setOpenDay(open ? day : null)}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(
              cellBase,
              "w-full min-w-0 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
              isOpen && "bg-muted/60 outline-2 outline-offset-[-2px] outline-ring"
            )}
            aria-pressed={!!isOpen}
            aria-label={t("calendar.dayEvents", {
              count: events.length,
              date: triggerLabel,
            })}
          />
        }
      >
        <div className="flex items-center justify-between gap-1">
          {numberSpan}
          {/* Compact mobile indicator (< 640px) so 7-column grid stays readable at 400px */}
          <span
            className={cn(
              "inline-flex size-2 rounded-full sm:hidden",
              hasDueSoon ? "bg-pending" : "bg-primary"
            )}
            aria-hidden="true"
          />
        </div>

        {/* Mobile count badge */}
        <span className="mt-1 font-variant-numeric tabular-nums text-xs font-medium text-text-secondary sm:hidden">
          {events.length}
        </span>

        {/* Desktop event labels (>= 640px) — 12px readable floor */}
        <div className="mt-1.5 hidden min-w-0 flex-col gap-1 sm:flex">
          {visibleEvents.map((sub) => (
            <EventMarker
              key={sub.id}
              sub={sub}
              isDueSoon={isDueWithin(sub.next_billing_date, reminderDays, today)}
            />
          ))}
          {hiddenCount > 0 && (
            <span className="truncate px-1 text-xs font-medium text-muted-foreground">
              {t("calendar.more", { count: hiddenCount })}
            </span>
          )}
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={4}>
        <DayPopover day={day} events={events} t={t} locale={locale} />
      </PopoverContent>
    </Popover>
  );
}

function EventMarker({
  sub,
  isDueSoon,
}: {
  sub: Subscription;
  isDueSoon: boolean;
}) {
  return (
    <span
      className={cn(
        "block truncate rounded-md border px-1.5 py-0.5 text-xs font-medium leading-tight",
        isDueSoon
          ? "border-pending-border bg-pending-surface text-pending"
          : "border-primary/20 bg-primary-subtle text-primary"
      )}
      title={sub.name}
    >
      {sub.name}
    </span>
  );
}

function DayPopover({
  day,
  events,
  t,
  locale,
}: {
  day: Date;
  events: Subscription[];
  t: (key: string, options?: Record<string, unknown>) => string;
  locale: string;
}) {
  const dateLabel = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
  }).format(day);

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground">
        {dateLabel}
      </p>
      <ul className="flex flex-col gap-2.5" role="list">
        {events.map((sub) => (
          <li
            key={sub.id}
            className="flex flex-col gap-1.5 border-b border-border/70 pb-2.5 last:border-b-0 last:pb-0"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium text-foreground">
                {sub.name}
              </span>
              <span className="shrink-0 font-variant-numeric tabular-nums font-semibold text-foreground">
                {formatCurrency(sub.price, sub.currency, locale)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {sub.category && (
                <Badge variant="secondary">{sub.category.name}</Badge>
              )}
              <Badge variant="pending">
                {formatDueLabel(sub.next_billing_date, t)}
              </Badge>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
