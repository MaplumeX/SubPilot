import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
} from "lucide-react";
import type { CalendarEvent } from "@/lib/calendar";
import { parseISODate } from "@/lib/calendar";
import { formatCurrency } from "@/lib/currencies";
import { formatDueLabel } from "@/lib/due";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface CalendarAgendaProps {
  events: CalendarEvent[];
  todayISO: string;
  today: Date;
  baseCurrency: string;
  locale: string;
  onSelectDate: (isoDate: string) => void;
}

function formatBaseAmount(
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

export default function CalendarAgenda({
  events,
  todayISO,
  today,
  baseCurrency,
  locale,
  onSelectDate,
}: CalendarAgendaProps) {
  const { t } = useTranslation();

  const grouped = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.billingDate);
      if (list) list.push(ev);
      else map.set(ev.billingDate, [ev]);
    }
    return Array.from(map.entries());
  }, [events]);

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        weekday: "short",
      }),
    [locale]
  );

  return (
    <div className="space-y-3" role="list" aria-label={t("calendar.viewAgenda")}>
      {grouped.map(([iso, dayEvents]) => {
        const dayDate = parseISODate(iso);
        const isToday = iso === todayISO;
        const activeDayTotal = dayEvents.reduce(
          (sum, ev) =>
            ev.subscription.status === "active"
              ? sum + (ev.convertedAmount ?? 0)
              : sum,
          0
        );
        const hasActive = dayEvents.some(
          (ev) => ev.subscription.status === "active"
        );

        return (
          <section
            key={iso}
            role="listitem"
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="flex items-baseline justify-between gap-3 border-b border-border bg-muted/35 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground font-variant-numeric tabular-nums">
                  {dateFormatter.format(dayDate)}
                </h2>
                {isToday && (
                  <Badge variant="default">{t("calendar.today")}</Badge>
                )}
              </div>
              {hasActive && (
                <span className="text-xs font-semibold text-text-secondary font-variant-numeric tabular-nums">
                  {formatBaseAmount(activeDayTotal, baseCurrency, locale)}
                </span>
              )}
            </div>

            <div className="divide-y divide-border/70">
              {dayEvents.map((ev) => {
                const sub = ev.subscription;
                const showConverted =
                  sub.currency !== baseCurrency && ev.convertedAmount != null;

                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectDate(iso)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="size-9 shrink-0 rounded-lg border border-border/80 bg-background">
                        {sub.logo_url ? (
                          <AvatarImage
                            src={sub.logo_url}
                            alt={sub.name}
                            className="object-cover"
                          />
                        ) : null}
                        <AvatarFallback className="rounded-lg bg-primary-subtle text-xs font-semibold text-primary">
                          {sub.name.slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {sub.name}
                          </span>
                          <EventStateBadge ev={ev} today={today} />
                          {ev.isProjected && (
                            <Badge variant="outline">
                              <CalendarClock aria-hidden="true" />
                              {t("calendar.projectedCycle")}
                            </Badge>
                          )}
                          {!sub.auto_renew && sub.status === "active" && (
                            <Badge variant="secondary">
                              {t("calendar.manualRenewal")}
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {[
                            sub.category?.name,
                            sub.payment_method.name,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="text-right">
                        <p
                          className={cn(
                            "text-sm font-semibold font-variant-numeric tabular-nums",
                            sub.status === "trial"
                              ? "text-text-secondary"
                              : "text-foreground"
                          )}
                        >
                          {formatCurrency(sub.price, sub.currency, locale)}
                        </p>
                        {showConverted && (
                          <p className="text-xs text-muted-foreground font-variant-numeric tabular-nums">
                            {t("calendar.convertedApprox", {
                              amount: formatBaseAmount(
                                ev.convertedAmount!,
                                baseCurrency,
                                locale
                              ),
                            })}
                          </p>
                        )}
                      </div>
                      <ChevronRight
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function EventStateBadge({
  ev,
  today,
}: {
  ev: CalendarEvent;
  today: Date;
}) {
  const { t } = useTranslation();

  if (ev.state === "acknowledged") {
    return (
      <Badge variant="success">
        <CheckCircle2 aria-hidden="true" />
        {t("calendar.acknowledgedBadge")}
      </Badge>
    );
  }
  if (ev.state === "trial") {
    return (
      <Badge variant="pending" className="border-dashed">
        <Clock aria-hidden="true" />
        {t("calendar.trialEnding")}
      </Badge>
    );
  }
  if (ev.state === "dueSoon") {
    return (
      <Badge variant="pending">
        <BellRing aria-hidden="true" />
        {formatDueLabel(ev.billingDate, t, today)}
      </Badge>
    );
  }
  return null;
}
