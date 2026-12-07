import { useTranslation } from "react-i18next";
import {
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import type { Subscription } from "@/api/types";
import type { ActionQueueItem } from "@/lib/dashboard";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/currencies";
import { formatDueLabel } from "@/lib/due";
import { cn } from "@/lib/utils";

interface ActionQueueBandProps {
  items: ActionQueueItem[];
  reminderDays: number;
  baseCurrency: string;
  locale: string;
  onAcknowledge: (sub: Subscription) => void;
  onRenew: (sub: Subscription) => void;
  onSelectSubscription: (sub: Subscription) => void;
}

export function ActionQueueBand({
  items,
  reminderDays,
  baseCurrency,
  locale,
  onAcknowledge,
  onRenew,
  onSelectSubscription,
}: ActionQueueBandProps) {
  const { t } = useTranslation();

  if (items.length === 0) {
    return (
      <section
        aria-label={t("dashboard.allClear")}
        className="flex items-center gap-4 rounded-xl border border-success-border bg-success-surface px-5 py-4"
      >
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-success-border bg-card">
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
    );
  }

  return (
    <section
      aria-label={t("dashboard.actionQueueTitle")}
      className="rounded-xl border border-pending-border bg-pending-surface p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-heading text-base font-semibold text-pending">
          <BellRing className="size-4 shrink-0" aria-hidden="true" />
          <span>{t("dashboard.actionQueueTitle")}</span>
        </h2>
        <Badge variant="pending" className="tabular-nums">
          {items.length}
        </Badge>
      </div>

      <ul className="mt-4 flex flex-col gap-2.5" role="list">
        {items.map((item) => {
          const { subscription: sub, kind, billingDate, convertedAmount } = item;
          const isTrial = kind === "trial";
          const showConverted =
            sub.currency !== baseCurrency && convertedAmount != null;
          const metaParts: string[] = [];
          if (sub.category?.name) metaParts.push(sub.category.name);
          if (sub.payment_method?.name) metaParts.push(sub.payment_method.name);
          if (!isTrial) {
            metaParts.push(
              sub.auto_renew
                ? t("dashboard.autoRenewShort")
                : t("dashboard.manualRenewShort")
            );
          }

          return (
            <li
              key={item.id}
              className={cn(
                "flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 transition-[border-color,background-color] duration-150 hover:border-border-strong sm:flex-row sm:items-center sm:justify-between",
                isTrial
                  ? "border-dashed border-pending-border"
                  : "border-pending-border"
              )}
            >
              <button
                type="button"
                onClick={() => onSelectSubscription(sub)}
                aria-label={t("dashboard.openDetailsAria", { name: sub.name })}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Avatar className="size-9 shrink-0 rounded-lg after:rounded-lg">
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
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className="truncate font-medium text-foreground"
                      title={sub.name}
                    >
                      {sub.name}
                    </p>
                    {isTrial && (
                      <Badge
                        variant="pending"
                        className="gap-1 border-dashed text-xs"
                      >
                        <Clock className="size-3" aria-hidden="true" />
                        <span>{t("dashboard.trialEndingTag")}</span>
                      </Badge>
                    )}
                    {!isTrial && !sub.auto_renew && (
                      <Badge variant="secondary" className="text-xs">
                        {t("dashboard.manualRenewShort")}
                      </Badge>
                    )}
                  </div>
                  {metaParts.length > 0 && (
                    <p
                      className="mt-0.5 truncate text-xs text-muted-foreground"
                      title={metaParts.join(" · ")}
                    >
                      {metaParts.join(" · ")}
                    </p>
                  )}
                </div>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2.5 sm:shrink-0 sm:justify-end">
                <div className="flex items-baseline gap-2.5">
                  <div className="text-right tabular-nums">
                    <span className="block text-sm font-semibold text-foreground">
                      {formatCurrency(sub.price, sub.currency, locale)}
                    </span>
                    {showConverted && (
                      <span className="block text-xs text-muted-foreground">
                        ≈ {formatCurrency(convertedAmount, baseCurrency, locale)}
                      </span>
                    )}
                  </div>
                  <Badge variant="pending" className="tabular-nums">
                    {formatDueLabel(billingDate, t)}
                  </Badge>
                </div>

                {isTrial ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onSelectSubscription(sub)}
                  >
                    <Pencil className="size-3.5 text-primary" aria-hidden="true" />
                    {t("dashboard.reviewTrial")}
                  </Button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onRenew(sub)}
                    >
                      <CalendarPlus
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      {t("renewals.renewAction")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onAcknowledge(sub)}
                    >
                      <CheckCircle2
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      {t("subscriptions.acknowledge")}
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
