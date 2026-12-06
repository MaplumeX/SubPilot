import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AmortizationPeriod, RankingItem } from "@/api/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatCurrency } from "@/lib/currencies";
import { cn } from "@/lib/utils";
import {
  formatBaseAmount,
  formatRawCycleLabel,
  periodShortSuffix,
  pickPeriodAmount,
} from "./helpers";
import { ChevronDown, ChevronUp } from "lucide-react";

type RankingSortMode = "amortized" | "single";

interface SpendingRankingProps {
  ranking: RankingItem[];
  baseCurrency: string;
  period: AmortizationPeriod;
}

const DEFAULT_VISIBLE = 5;

export function SpendingRanking({
  ranking,
  baseCurrency,
  period,
}: SpendingRankingProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [sortMode, setSortMode] = useState<RankingSortMode>("amortized");
  const [expanded, setExpanded] = useState(false);

  const fmt = (value: number) => formatBaseAmount(value, baseCurrency, locale);
  const suffix = periodShortSuffix(period, t);

  const sorted = useMemo(() => {
    const copy = [...ranking];
    if (sortMode === "single") {
      copy.sort(
        (a, b) =>
          b.converted_price - a.converted_price ||
          b.monthly_amount - a.monthly_amount ||
          a.name.localeCompare(b.name)
      );
    } else {
      copy.sort(
        (a, b) =>
          b.monthly_amount - a.monthly_amount || a.name.localeCompare(b.name)
      );
    }
    return copy;
  }, [ranking, sortMode]);

  const visibleItems = expanded ? sorted : sorted.slice(0, DEFAULT_VISIBLE);
  const maxCost = sorted.reduce((max, item) => {
    const value =
      sortMode === "single"
        ? item.converted_price
        : pickPeriodAmount(item, period);
    return Math.max(max, value);
  }, 0);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>{t("statistics.topSubscriptions")}</CardTitle>
          <CardDescription>{t("statistics.rankingSubtitle")}</CardDescription>
        </div>

        <div
          role="group"
          aria-label={t("statistics.topSubscriptions")}
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border bg-muted p-0.5 self-start"
        >
          {(["amortized", "single"] as const).map((mode) => {
            const active = sortMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => setSortMode(mode)}
                className={cn(
                  "inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {mode === "amortized"
                  ? t("statistics.sortAmortized")
                  : t("statistics.sortSingleCharge")}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent>
        {visibleItems.length > 0 ? (
          <>
            <ol className="divide-y divide-border/70">
              {visibleItems.map((sub, idx) => {
                const displayAmount =
                  sortMode === "single"
                    ? sub.converted_price
                    : pickPeriodAmount(sub, period);
                const pct =
                  maxCost > 0
                    ? Math.max(6, Math.round((displayAmount / maxCost) * 100))
                    : 0;
                const categoryLabel =
                  sub.category_name ?? t("statistics.uncategorized");
                const cycleLabel = formatRawCycleLabel(
                  sub.cycle_count,
                  sub.cycle_unit,
                  t
                );
                const originalLabel = formatCurrency(
                  sub.price,
                  sub.currency,
                  locale
                );

                return (
                  <li
                    key={sub.subscription_id}
                    className="space-y-2 py-3.5 first:pt-1 last:pb-1"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-5 shrink-0 font-variant-numeric tabular-nums text-xs font-semibold text-muted-foreground">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="truncate font-medium text-foreground"
                              title={sub.name}
                            >
                              {sub.name}
                            </span>
                            {sub.status === "trial" && (
                              <Badge variant="pending">
                                {t("subscriptions.statuses.trial")}
                              </Badge>
                            )}
                            {!sub.auto_renew && (
                              <Badge variant="outline">
                                {t("statistics.manualRenewLabel")}
                              </Badge>
                            )}
                          </div>
                          <p
                            className="truncate text-xs text-muted-foreground"
                            title={`${categoryLabel} · ${cycleLabel} · ${originalLabel}`}
                          >
                            {categoryLabel} · {cycleLabel} · {originalLabel}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right font-variant-numeric tabular-nums">
                        <p className="text-sm font-semibold text-foreground">
                          {fmt(displayAmount)}
                          {sortMode === "amortized" && (
                            <span className="ml-0.5 text-xs font-normal text-muted-foreground">
                              {suffix}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("statistics.shareOfTotal", {
                            pct: sub.share_percentage.toFixed(0),
                          })}
                        </p>
                      </div>
                    </div>

                    <div className="ml-8 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>

            {sorted.length > DEFAULT_VISIBLE && (
              <div className="mt-4 flex justify-center border-t border-border pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setExpanded((prev) => !prev)}
                >
                  {expanded ? (
                    <>
                      <ChevronUp className="size-4" aria-hidden="true" />
                      {t("statistics.showLess")}
                    </>
                  ) : (
                    <>
                      <ChevronDown className="size-4" aria-hidden="true" />
                      {t("statistics.showAll", { count: sorted.length })}
                    </>
                  )}
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t("statistics.noData")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
