import { useTranslation } from "react-i18next";
import { RefreshCw, CheckCircle2, Trash2, CalendarPlus } from "lucide-react";
import type { Subscription, CycleUnit } from "@/api/types";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDueLabel, formatNextBillingDate } from "@/lib/due";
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

  const dueSoon = isDueSoon(sub);
  const acknowledged =
    sub.acknowledged_billing_date != null &&
    sub.acknowledged_billing_date === sub.next_billing_date;
  const canAcknowledge = dueSoon && !acknowledged;

  return (
    <Card className="transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-ledger-sm">
      <CardHeader className="pb-1">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="flex min-w-0 items-center gap-2.5">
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
            <CardTitle className="min-w-0 truncate text-sm" title={sub.name}>
              {sub.name}
            </CardTitle>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {dueSoon && (
              <Badge variant={acknowledged ? "success" : "pending"}>
                {acknowledged
                  ? t("subscriptions.acknowledged")
                  : formatDueLabel(sub.next_billing_date, t)}
              </Badge>
            )}
            <Badge
              variant={
                sub.status === "active"
                  ? "default"
                  : sub.status === "trial"
                    ? "warning"
                    : "outline"
              }
            >
              {t(`subscriptions.statuses.${sub.status}`)}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        <div className="flex items-baseline gap-1.5 font-variant-numeric tabular-nums">
          <span className="text-xl font-bold tracking-[-0.02em] text-foreground">
            {formatCurrency(sub.price, sub.currency, locale)}
          </span>
          <span className="text-xs text-muted-foreground">
            / {formatCycle(sub.cycle_count, sub.cycle_unit)}
          </span>
        </div>
        {sub.converted_price != null && sub.currency !== baseCurrency && (
          <p className="-mt-1.5 font-variant-numeric tabular-nums text-xs text-muted-foreground">
            ~
            {new Intl.NumberFormat(locale, {
              style: "currency",
              currency: baseCurrency,
            }).format(sub.converted_price)}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-text-secondary">
          {sub.category && <span>{sub.category.name}</span>}
          {sub.category && sub.payment_method && (
            <span className="text-border-strong" aria-hidden="true">
              ·
            </span>
          )}
          {sub.payment_method && <span>{sub.payment_method.name}</span>}
          <span
            title={
              sub.auto_renew
                ? t("subscriptions.auto_renew_enabled")
                : t("subscriptions.auto_renew_disabled")
            }
            aria-label={
              sub.auto_renew
                ? t("subscriptions.auto_renew_enabled")
                : t("subscriptions.auto_renew_disabled")
            }
            role="img"
            className="inline-flex items-center"
          >
            <RefreshCw
              className={cn(
                "size-3.5",
                sub.auto_renew ? "text-primary" : "text-muted-foreground/60"
              )}
            />
          </span>
        </div>

        <p className="font-variant-numeric tabular-nums text-xs text-muted-foreground">
          {formatNextBillingDate(sub.next_billing_date, locale, t)}
        </p>
      </CardContent>

      <CardFooter className="mt-auto flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => onEdit(sub)}
        >
          {t("subscriptions.edit")}
        </Button>
        {sub.status === "active" && onRenew && (
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => onRenew(sub)}
          >
            <CalendarPlus
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            {t("renewals.renewAction")}
          </Button>
        )}
        {canAcknowledge && onAcknowledge && (
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => onAcknowledge(sub.id)}
          >
            <CheckCircle2
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            {t("subscriptions.acknowledge")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-destructive"
          onClick={() => onDelete(sub)}
          aria-label={t("subscriptions.delete")}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </CardFooter>
    </Card>
  );
}
