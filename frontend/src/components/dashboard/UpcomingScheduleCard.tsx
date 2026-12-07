import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
} from "lucide-react";
import type { Subscription } from "@/api/types";
import type { CalendarEvent } from "@/lib/calendar";
import type { UpcomingScheduleResult } from "@/lib/dashboard";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/currencies";
import { formatDueLabel } from "@/lib/due";
import { formatIsoDate } from "@/components/statistics/helpers";
import { cn } from "@/lib/utils";

const INITIAL_VISIBLE = 6;

interface UpcomingScheduleCardProps {
  schedule: UpcomingScheduleResult;
  baseCurrency: string;
  locale: string;
  onAcknowledge: (sub: Subscription) => void;
  onRenew: (sub: Subscription) => void;
  onSelectSubscription: (sub: Subscription) => void;
}

function formatShortDay(isoDate: string, locale: string): string {
  const date = new Date(isoDate + "T00:00:00");
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
  }).format(date);
}

function formatShortWeekday(isoDate: string, locale: string): string {
  const date = new Date(isoDate + "T00:00:00");
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
  }).format(date);
}

export function UpcomingScheduleCard({
  schedule,
  baseCurrency,
  locale,
  onAcknowledge,
  onRenew,
  onSelectSubscription,
}: UpcomingScheduleCardProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const { events, nextChargeDateAfterWindow } = schedule;
  const visibleEvents = expanded ? events : events.slice(0, INITIAL_VISIBLE);
  const canToggle = events.length > INITIAL_VISIBLE;

  const renderStateBadge = (event: CalendarEvent) => {
    switch (event.state) {
      case "acknowledged":
        return (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="size-3" aria-hidden="true" />
            <span>{t("subscriptions.acknowledged")}</span>
          </Badge>
        );
      case "dueSoon":
        return (
          <Badge variant="pending" className="gap-1 tabular-nums">
            <BellRing className="size-3" aria-hidden="true" />
            <span>{formatDueLabel(event.billingDate, t)}</span>
          </Badge>
        );
      case "trial":
        return (
          <Badge variant="pending" className="gap-1 border-dashed tabular-nums">
            <Clock className="size-3" aria-hidden="true" />
            <span>{t("dashboard.statusTrial")}</span>
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="tabular-nums">
            {formatDueLabel(event.billingDate, t)}
          </Badge>
        );
    }
  };

  return (
    <Card className="flex flex-col lg:col-span-7">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="font-heading text-base font-semibold">
            {t("dashboard.upcomingTitle")}
          </CardTitle>
          <CardDescription className="mt-1 text-xs">
            {t("dashboard.upcomingSubtitle")}
          </CardDescription>
        </div>
        <Badge variant="secondary" className="shrink-0 tabular-nums">
          {t("dashboard.upcomingCount", { count: events.length })}
        </Badge>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        {events.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 px-5 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
              <CalendarDays className="size-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-foreground">
              {t("dashboard.upcomingEmptyTitle")}
            </p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              {nextChargeDateAfterWindow
                ? t("dashboard.upcomingEmptyNextDate", {
                    date: formatIsoDate(nextChargeDateAfterWindow, locale),
                  })
                : t("dashboard.upcomingEmptyNoFuture")}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="flex flex-col gap-2" role="list">
              {visibleEvents.map((event) => {
                const sub = event.subscription;
                const showConverted =
                  sub.currency !== baseCurrency && event.convertedAmount != null;
                const canAcknowledge =
                  event.isCurrentCycle &&
                  sub.status === "active" &&
                  !event.isAcknowledged;
                const metaParts: string[] = [];
                if (sub.payment_method?.name) {
                  metaParts.push(sub.payment_method.name);
                }
                if (sub.status === "active" && !sub.auto_renew) {
                  metaParts.push(t("dashboard.manualRenewShort"));
                }

                return (
                  <li
                    key={event.id}
                    className={cn(
                      "flex flex-col gap-2.5 rounded-lg border border-border/80 bg-background/50 px-3.5 py-2.5 transition-[background-color,border-color] duration-150 hover:border-border-strong hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between",
                      event.state === "trial" && "border-dashed border-pending-border/80"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSubscription(sub)}
                      aria-label={t("dashboard.openDetailsAria", {
                        name: sub.name,
                      })}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <div className="w-16 shrink-0 tabular-nums">
                        <span className="block text-xs font-semibold text-foreground">
                          {formatShortDay(event.billingDate, locale)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {formatShortWeekday(event.billingDate, locale)}
                        </span>
                      </div>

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

                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-medium text-foreground"
                          title={sub.name}
                        >
                          {sub.name}
                        </p>
                        {metaParts.length > 0 && (
                          <p
                            className="truncate text-xs text-muted-foreground"
                            title={metaParts.join(" · ")}
                          >
                            {metaParts.join(" · ")}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
                      {renderStateBadge(event)}

                      <div className="min-w-[4.5rem] text-right tabular-nums">
                        <span className="block text-sm font-semibold text-foreground">
                          {formatCurrency(sub.price, sub.currency, locale)}
                        </span>
                        {showConverted && event.convertedAmount != null && (
                          <span className="block text-xs text-muted-foreground">
                            ≈ {formatCurrency(event.convertedAmount, baseCurrency, locale)}
                          </span>
                        )}
                      </div>

                      {event.isCurrentCycle && sub.status === "active" && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => onRenew(sub)}
                          aria-label={t("renewals.renewAction")}
                          title={t("renewals.renewAction")}
                        >
                          <CalendarPlus
                            className="size-4 text-primary"
                            aria-hidden="true"
                          />
                        </Button>
                      )}

                      {canAcknowledge && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => onAcknowledge(sub)}
                          aria-label={t("subscriptions.acknowledge")}
                          title={t("subscriptions.acknowledge")}
                        >
                          <CheckCircle2
                            className="size-4 text-primary"
                            aria-hidden="true"
                          />
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {canToggle && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExpanded((prev) => !prev)}
                className="w-full text-text-secondary hover:text-foreground"
              >
                {expanded ? (
                  <>
                    <ChevronUp className="size-4" aria-hidden="true" />
                    <span>{t("dashboard.upcomingCollapse")}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-4" aria-hidden="true" />
                    <span>
                      {t("dashboard.upcomingExpand", { count: events.length })}
                    </span>
                  </>
                )}
              </Button>
            )}
          </div>
        )}

        <div className="border-t border-border pt-3.5 text-sm">
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1 font-medium text-primary hover:text-primary-hover hover:underline underline-offset-4"
          >
            <span>{t("dashboard.viewCalendar")}</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
