import { useTranslation } from "react-i18next";
import {
  BellOff,
  BellRing,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  CreditCard,
  Pencil,
  RefreshCw,
  Tag,
  Undo2,
} from "lucide-react";
import type { CycleUnit, Subscription } from "@/api/types";
import type { CalendarEvent } from "@/lib/calendar";
import { parseISODate } from "@/lib/calendar";
import { formatCurrency } from "@/lib/currencies";
import { formatDueLabel } from "@/lib/due";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

interface DayDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isoDate: string | null;
  events: CalendarEvent[];
  today: Date;
  baseCurrency: string;
  locale: string;
  busySubId: number | null;
  onAcknowledge: (sub: Subscription) => void;
  onUnacknowledge: (sub: Subscription) => void;
  onRenew: (sub: Subscription) => void;
  onEdit: (sub: Subscription) => void;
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

function formatCycleLabel(
  count: number,
  unit: CycleUnit,
  t: (key: string, options?: Record<string, unknown>) => string
): string {
  if (count === 1) {
    return t(`subscriptions.cycle_single.${unit}`);
  }
  return t("subscriptions.cycle_multi", {
    count,
    unit: t(`subscriptions.cycle_units.${unit}`),
  });
}

export default function DayDetailSheet({
  open,
  onOpenChange,
  isoDate,
  events,
  today,
  baseCurrency,
  locale,
  busySubId,
  onAcknowledge,
  onUnacknowledge,
  onRenew,
  onEdit,
}: DayDetailSheetProps) {
  const { t } = useTranslation();

  const formattedDate = isoDate
    ? new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "long",
        day: "numeric",
        weekday: "long",
      }).format(parseISODate(isoDate))
    : "";

  const activeTotal = events.reduce(
    (sum, ev) =>
      ev.subscription.status === "active"
        ? sum + (ev.convertedAmount ?? 0)
        : sum,
    0
  );
  const activeCount = events.filter(
    (ev) => ev.subscription.status === "active"
  ).length;
  const trialCount = events.filter(
    (ev) => ev.subscription.status === "trial"
  ).length;
  const trialTotal = events.reduce(
    (sum, ev) =>
      ev.subscription.status === "trial"
        ? sum + (ev.convertedAmount ?? 0)
        : sum,
    0
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>
            {t("calendar.daySheetTitle", { date: formattedDate })}
          </SheetTitle>
          <SheetDescription>
            {t("calendar.daySheetSubtitle", { count: events.length })}
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4">
          {/* Day cashflow summary banner */}
          {(activeCount > 0 || trialCount > 0) && (
            <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 space-y-1">
              {activeCount > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t("calendar.dayTotal")}
                  </span>
                  <span className="font-heading text-lg font-bold font-variant-numeric tabular-nums text-foreground">
                    {formatBaseAmount(activeTotal, baseCurrency, locale)}
                  </span>
                </div>
              )}
              {trialCount > 0 && (
                <p className="text-xs font-medium text-pending font-variant-numeric tabular-nums">
                  {activeCount > 0
                    ? t("calendar.trialSummary", {
                        count: trialCount,
                        amount: formatBaseAmount(
                          trialTotal,
                          baseCurrency,
                          locale
                        ),
                      })
                    : t("calendar.trialOnlySummary", {
                        count: trialCount,
                        amount: formatBaseAmount(
                          trialTotal,
                          baseCurrency,
                          locale
                        ),
                      })}
                </p>
              )}
            </div>
          )}

          {/* Event cards */}
          <ul className="space-y-3" role="list">
            {events.map((ev) => {
              const sub = ev.subscription;
              const isBusy = busySubId === sub.id;
              const showConverted =
                sub.currency !== baseCurrency && ev.convertedAmount != null;
              // Only current-cycle active charges support acknowledge/unacknowledge.
              // See ADR 2026-12-07-calendar-enhancement.
              const canAcknowledge =
                ev.isCurrentCycle && sub.status === "active";

              return (
                <li
                  key={ev.id}
                  className="rounded-xl border border-border bg-card p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="size-10 shrink-0 rounded-lg border border-border/80 bg-background">
                        {sub.logo_url ? (
                          <AvatarImage
                            src={sub.logo_url}
                            alt={sub.name}
                            className="object-cover"
                          />
                        ) : null}
                        <AvatarFallback className="rounded-lg bg-primary-subtle text-sm font-semibold text-primary">
                          {sub.name.slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {sub.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatCycleLabel(
                            sub.cycle_count,
                            sub.cycle_unit,
                            t
                          )}
                          {ev.isCurrentCycle && (
                            <> · {formatDueLabel(ev.billingDate, t, today)}</>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-base font-bold font-variant-numeric tabular-nums text-foreground">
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
                  </div>

                  {/* Status & taxonomy badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ev.state === "acknowledged" && (
                      <Badge variant="success">
                        <CheckCircle2 aria-hidden="true" />
                        {t("calendar.acknowledgedBadge")}
                      </Badge>
                    )}
                    {ev.state === "dueSoon" && (
                      <Badge variant="pending">
                        <BellRing aria-hidden="true" />
                        {t("calendar.dueSoonBadge")}
                      </Badge>
                    )}
                    {ev.state === "trial" && (
                      <Badge variant="pending" className="border-dashed">
                        <Clock aria-hidden="true" />
                        {t("calendar.trialEnding")}
                      </Badge>
                    )}
                    {ev.isProjected && (
                      <Badge variant="outline">
                        <CalendarClock aria-hidden="true" />
                        {t("calendar.projectedCycle")}
                      </Badge>
                    )}
                    {sub.category && (
                      <Badge variant="secondary">
                        <Tag aria-hidden="true" />
                        {sub.category.name}
                      </Badge>
                    )}
                    <Badge variant="secondary">
                      <CreditCard aria-hidden="true" />
                      {sub.payment_method.name}
                    </Badge>
                    {sub.status === "active" && (
                      <Badge variant="outline">
                        <RefreshCw aria-hidden="true" />
                        {sub.auto_renew
                          ? t("subscriptions.auto_renew")
                          : t("calendar.manualRenewal")}
                      </Badge>
                    )}
                  </div>

                  {/* Reminder summary */}
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {sub.reminder_enabled ? (
                      <>
                        <BellRing className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {t("calendar.reminderAhead", {
                            count: ev.effectiveReminderDays,
                          })}
                        </span>
                      </>
                    ) : (
                      <>
                        <BellOff className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{t("calendar.reminderOff")}</span>
                      </>
                    )}
                  </p>

                  {/* Full notes */}
                  {sub.notes && sub.notes.trim() && (
                    <div className="rounded-lg bg-muted/45 px-3 py-2 text-xs leading-relaxed text-text-secondary space-y-0.5">
                      <p className="font-medium text-muted-foreground">
                        {t("calendar.notesLabel")}
                      </p>
                      <p className="whitespace-pre-wrap break-words">
                        {sub.notes.trim()}
                      </p>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3">
                    {canAcknowledge && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => onRenew(sub)}
                      >
                        <CalendarPlus
                          className="size-3.5 text-primary"
                          aria-hidden="true"
                        />
                        <span>{t("renewals.renewAction")}</span>
                      </Button>
                    )}
                    {canAcknowledge && !ev.isAcknowledged && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => onAcknowledge(sub)}
                      >
                        <CheckCircle2
                          className="size-3.5 text-success"
                          aria-hidden="true"
                        />
                        <span>{t("subscriptions.acknowledge")}</span>
                      </Button>
                    )}
                    {canAcknowledge && ev.isAcknowledged && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => onUnacknowledge(sub)}
                      >
                        <Undo2 className="size-3.5" aria-hidden="true" />
                        <span>{t("calendar.undoAcknowledge")}</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => onEdit(sub)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>{t("calendar.editSubscription")}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
