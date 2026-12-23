import { useTranslation } from "react-i18next";
import {
  RefreshCw,
  CheckCircle2,
  Trash2,
  CalendarPlus,
  MoreHorizontal,
  Pencil,
  Clock,
  Calendar,
  CreditCard,
  StickyNote,
  BellOff,
} from "lucide-react";
import type { Subscription, CycleUnit } from "@/api/types";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CHART_COLORS } from "@/components/statistics/helpers";
import { formatBillingDate, formatDueLabel } from "@/lib/due";
import { formatCurrency } from "@/lib/currencies";
import { cn } from "@/lib/utils";

interface SubscriptionCardProps {
  subscription: Subscription;
  baseCurrency: string;
  locale: string;
  onEdit: (sub: Subscription) => void;
  onDelete: (sub: Subscription) => void | Promise<void>;
  onAcknowledge?: (id: number) => void | Promise<void>;
  onRenew?: (sub: Subscription) => void;
  isDueSoon: (sub: Subscription) => boolean;
  formatCycle: (count: number, unit: CycleUnit) => string;
}

export default function SubscriptionCard({
  subscription: sub,
  baseCurrency,
  locale,
  onEdit,
  onDelete,
  onAcknowledge,
  onRenew,
  isDueSoon,
  formatCycle,
}: SubscriptionCardProps) {
  const { t } = useTranslation();

  const isCancelled = sub.status === "cancelled";
  const isTrial = sub.status === "trial";
  const isActive = sub.status === "active";

  const dueSoon = !isCancelled && isDueSoon(sub);
  const acknowledged =
    sub.acknowledged_billing_date != null &&
    sub.acknowledged_billing_date === sub.next_billing_date;
  const canAcknowledge = isActive && dueSoon && !acknowledged;

  const showConverted =
    sub.converted_price != null && sub.currency !== baseCurrency;

  const categoryColor =
    sub.category != null
      ? CHART_COLORS[Math.abs(sub.category.id - 1) % CHART_COLORS.length]
      : null;

  const trimmedNotes = sub.notes?.trim() || "";
  const showReminderOff = !isCancelled && !sub.reminder_enabled;

  const formattedDate = formatBillingDate(sub.next_billing_date, locale);
  const relativeDue =
    sub.next_billing_date != null
      ? formatDueLabel(sub.next_billing_date, t)
      : null;

  const renderStatusBadge = () => {
    if (isCancelled) {
      return (
        <Badge variant="secondary">
          {t("subscriptions.statuses.cancelled")}
        </Badge>
      );
    }
    if (isTrial) {
      return (
        <Badge variant="pending" className="gap-1 border-dashed">
          <Clock className="size-3" aria-hidden="true" />
          <span>{t("subscriptions.statuses.trial")}</span>
        </Badge>
      );
    }
    if (dueSoon && acknowledged) {
      return (
        <Badge variant="success" className="gap-1">
          <CheckCircle2 className="size-3" aria-hidden="true" />
          <span>{t("subscriptions.acknowledged")}</span>
        </Badge>
      );
    }
    if (dueSoon) {
      return (
        <Badge variant="pending" className="tabular-nums">
          {relativeDue}
        </Badge>
      );
    }
    return null;
  };

  const statusBadge = renderStatusBadge();

  return (
    <Card
      className={cn(
        "group/sub-card relative flex h-full flex-col gap-0 py-0 transition-[border-color,box-shadow,background-color] duration-150 has-[button[data-card-primary]:focus-visible]:outline-2 has-[button[data-card-primary]:focus-visible]:outline-offset-2 has-[button[data-card-primary]:focus-visible]:outline-ring",
        isCancelled
          ? "border-border/80 bg-muted/35 hover:border-border-strong hover:bg-muted/50"
          : isTrial
            ? "border-dashed border-pending-border/85 hover:border-pending-border hover:shadow-ledger-sm"
            : canAcknowledge
              ? "border-pending-border/85 hover:border-pending-border hover:shadow-ledger-sm"
              : "hover:border-border-strong hover:shadow-ledger-sm"
      )}
    >
      {/* Top Zone: Identity + Classification (color dot + quiet micro-hints) + Overflow Menu */}
      <div className="flex items-start justify-between gap-2.5 px-5 pt-5 pb-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar
            size="lg"
            className={cn(
              "size-10 shrink-0 rounded-lg bg-muted/50 after:rounded-lg after:border-border/80",
              isCancelled && "grayscale"
            )}
          >
            <AvatarImage
              src={sub.logo_url ?? undefined}
              alt={sub.name}
              className="rounded-lg object-contain p-1"
            />
            <AvatarFallback className="rounded-lg bg-muted text-sm font-semibold text-text-secondary">
              {sub.name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <button
              type="button"
              data-card-primary=""
              onClick={() => onEdit(sub)}
              aria-label={t("dashboard.openDetailsAria", { name: sub.name })}
              className={cn(
                "block w-full cursor-pointer truncate text-left font-heading text-sm font-semibold leading-snug tracking-[-0.01em] transition-colors duration-150 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none",
                isCancelled
                  ? "text-text-secondary hover:text-foreground"
                  : "text-foreground hover:text-primary"
              )}
            >
              {sub.name}
            </button>

            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {categoryColor && (
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    isCancelled && "opacity-45"
                  )}
                  style={{ backgroundColor: categoryColor }}
                  aria-hidden="true"
                />
              )}
              <span
                className="truncate"
                title={sub.category?.name ?? t("subscriptions.uncategorized")}
              >
                {sub.category?.name ?? t("subscriptions.uncategorized")}
              </span>
              {trimmedNotes && (
                <span
                  className="relative z-10 inline-flex shrink-0 items-center text-muted-foreground/80"
                  title={`${t("calendar.notesLabel")}：${trimmedNotes}`}
                  aria-label={`${t("calendar.notesLabel")}: ${trimmedNotes}`}
                  role="img"
                >
                  <StickyNote className="size-3" aria-hidden="true" />
                </span>
              )}
              {showReminderOff && (
                <span
                  className="relative z-10 inline-flex shrink-0 items-center text-muted-foreground/80"
                  title={t("calendar.reminderOff")}
                  aria-label={t("calendar.reminderOff")}
                  role="img"
                >
                  <BellOff className="size-3" aria-hidden="true" />
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {statusBadge}
          <DropdownMenu>
            <DropdownMenuTrigger
              className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-[color,background-color] duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-popup-open:bg-muted data-popup-open:text-foreground"
              aria-label={t("subscriptions.moreActions", { name: sub.name })}
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onClick={() => onEdit(sub)}>
                <Pencil className="size-3.5" aria-hidden="true" />
                <span>{t("subscriptions.edit")}</span>
              </DropdownMenuItem>
              {isActive && onRenew && (
                <DropdownMenuItem onClick={() => onRenew(sub)}>
                  <CalendarPlus className="size-3.5" aria-hidden="true" />
                  <span>{t("renewals.renewAction")}</span>
                </DropdownMenuItem>
              )}
              {canAcknowledge && onAcknowledge && (
                <DropdownMenuItem onClick={() => onAcknowledge(sub.id)}>
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>{t("subscriptions.acknowledge")}</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(sub)}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>{t("subscriptions.delete")}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Middle Zone: Primary Price Anchor + Baseline-aligned Cycle & Converted Price */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-5 pb-4 font-variant-numeric tabular-nums">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span
            className={cn(
              "text-2xl font-bold leading-none tracking-[-0.02em]",
              isCancelled ? "text-text-secondary" : "text-foreground"
            )}
          >
            {formatCurrency(sub.price, sub.currency, locale)}
          </span>
          <span className="text-xs text-muted-foreground">
            / {formatCycle(sub.cycle_count, sub.cycle_unit)}
          </span>
        </div>
        {showConverted && (
          <span className="shrink-0 text-xs text-muted-foreground">
            ≈ {formatCurrency(sub.converted_price!, baseCurrency, locale)}
          </span>
        )}
      </div>

      {/* Bottom Zone: Billing Metadata (Date + Payment Method + Renewal Mode) + Single Contextual Action */}
      <div
        className={cn(
          "mt-auto flex min-h-[56px] items-center justify-between gap-2.5 border-t px-5 py-3",
          isTrial
            ? "border-dashed border-pending-border/60"
            : "border-border/70"
        )}
      >
        <div className="min-w-0 space-y-1 font-variant-numeric tabular-nums">
          <p
            className={cn(
              "flex items-center gap-1.5 truncate text-xs leading-snug",
              isCancelled
                ? "text-muted-foreground"
                : "font-medium text-text-secondary"
            )}
          >
            <Calendar
              className="size-3 shrink-0 text-muted-foreground/85"
              aria-hidden="true"
            />
            {formattedDate ? (
              <span className="truncate">
                <span>{formattedDate}</span>
                {!isCancelled && !dueSoon && relativeDue && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {relativeDue}
                  </span>
                )}
                {isTrial && dueSoon && relativeDue && (
                  <span className="font-medium text-pending">
                    {" "}
                    · {relativeDue}
                  </span>
                )}
              </span>
            ) : (
              <span className="truncate">
                {t("subscriptions.noUpcomingBilling")}
              </span>
            )}
          </p>

          <div className="flex min-w-0 items-center gap-1.5 text-xs leading-snug text-muted-foreground">
            {sub.payment_method?.name && (
              <>
                <CreditCard
                  className="size-3 shrink-0 text-muted-foreground/85"
                  aria-hidden="true"
                />
                <span
                  className="truncate"
                  title={sub.payment_method.name}
                >
                  {sub.payment_method.name}
                </span>
                <span className="shrink-0 text-border-strong" aria-hidden="true">
                  ·
                </span>
              </>
            )}
            {isCancelled ? (
              <span className="shrink-0">
                {t("subscriptions.cancelledNoRenewal")}
              </span>
            ) : sub.auto_renew ? (
              <span
                className="inline-flex shrink-0 items-center gap-1"
                title={t("subscriptions.auto_renew_enabled")}
              >
                <RefreshCw
                  className="size-3 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{t("subscriptions.autoRenewCompact")}</span>
              </span>
            ) : (
              <span
                className="shrink-0"
                title={t("subscriptions.auto_renew_disabled")}
              >
                {t("subscriptions.manualRenewShort")}
              </span>
            )}
          </div>
        </div>

        <div className="relative z-10 flex shrink-0 items-center">
          {canAcknowledge && onAcknowledge ? (
            <Button
              variant="outline"
              size="sm"
              className="border-pending-border bg-pending-surface text-pending hover:bg-pending-surface/75 hover:text-pending"
              onClick={() => onAcknowledge(sub.id)}
            >
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {t("subscriptions.acknowledge")}
            </Button>
          ) : isActive && onRenew ? (
            <Button
              variant="ghost"
              size="sm"
              className="border border-border/80 bg-transparent text-text-secondary hover:border-border-strong hover:bg-muted hover:text-foreground"
              onClick={() => onRenew(sub)}
            >
              <CalendarPlus
                className="size-3.5 text-primary"
                aria-hidden="true"
              />
              {t("renewals.renewAction")}
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
