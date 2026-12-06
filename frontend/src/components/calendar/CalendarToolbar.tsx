import { useTranslation } from "react-i18next";
import {
  CalendarDays,
  List,
  Download,
  RotateCcw,
} from "lucide-react";
import type { Category, PaymentMethod } from "@/api/types";
import type {
  CalendarCategoryFilter,
  CalendarFilters,
  CalendarPaymentMethodFilter,
  CalendarStatusFilter,
  MonthSummary,
} from "@/lib/calendar";
import { parseISODate } from "@/lib/calendar";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type CalendarViewMode = "month" | "agenda";

interface CalendarToolbarProps {
  summary: MonthSummary;
  baseCurrency: string;
  locale: string;
  viewMode: CalendarViewMode;
  onViewModeChange: (mode: CalendarViewMode) => void;
  filters: CalendarFilters;
  onFiltersChange: (next: CalendarFilters) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onExportIcs: () => void;
  exportDisabled: boolean;
}

function formatCompactBase(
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

export default function CalendarToolbar({
  summary,
  baseCurrency,
  locale,
  viewMode,
  onViewModeChange,
  filters,
  onFiltersChange,
  onResetFilters,
  hasActiveFilters,
  categories,
  paymentMethods,
  onExportIcs,
  exportDisabled,
}: CalendarToolbarProps) {
  const { t } = useTranslation();

  const formattedTotal = formatCompactBase(
    summary.activeTotal,
    baseCurrency,
    locale
  );
  const formattedTrialTotal = formatCompactBase(
    summary.trialPotentialTotal,
    baseCurrency,
    locale
  );

  const peakLabel =
    summary.peakDay && summary.activeCount > 1
      ? t("calendar.peakDayLabel", {
          date: new Intl.DateTimeFormat(locale, {
            month: "short",
            day: "numeric",
          }).format(parseISODate(summary.peakDay.date)),
          amount: formatCompactBase(summary.peakDay.total, baseCurrency, locale),
        })
      : null;

  const categorySelectValue =
    filters.category === "all"
      ? "__all__"
      : filters.category === "uncategorized"
        ? "__uncategorized__"
        : String(filters.category);

  const categorySelectLabel =
    filters.category === "all"
      ? t("calendar.allCategories")
      : filters.category === "uncategorized"
        ? t("calendar.uncategorized")
        : (categories.find((c) => c.id === filters.category)?.name ??
          t("calendar.allCategories"));

  const paymentSelectValue =
    filters.paymentMethod === "all"
      ? "__all__"
      : String(filters.paymentMethod);

  const paymentSelectLabel =
    filters.paymentMethod === "all"
      ? t("calendar.allPaymentMethods")
      : (paymentMethods.find((p) => p.id === filters.paymentMethod)?.name ??
        t("calendar.allPaymentMethods"));

  const statusLabelMap: Record<CalendarStatusFilter, string> = {
    all: t("calendar.statusAll"),
    active: t("calendar.statusActive"),
    trial: t("calendar.statusTrial"),
  };

  return (
    <div className="space-y-3">
      {/* Monthly cashflow summary strip + view switcher + ICS export */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            {t("calendar.monthlyTotal")}
          </p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] font-variant-numeric tabular-nums text-foreground">
              {formattedTotal}
            </p>
            <span className="text-sm font-medium text-text-secondary font-variant-numeric tabular-nums">
              {t("calendar.chargesCount", { count: summary.activeCount })}
            </span>
            {peakLabel && (
              <span className="text-xs text-muted-foreground font-variant-numeric tabular-nums">
                · {peakLabel}
              </span>
            )}
          </div>
          {summary.trialCount > 0 && (
            <p className="text-xs font-medium text-pending font-variant-numeric tabular-nums">
              {summary.activeCount > 0
                ? t("calendar.trialSummary", {
                    count: summary.trialCount,
                    amount: formattedTrialTotal,
                  })
                : t("calendar.trialOnlySummary", {
                    count: summary.trialCount,
                    amount: formattedTrialTotal,
                  })}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={t("calendar.viewToggleLabel")}
            className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5"
          >
            <button
              type="button"
              onClick={() => onViewModeChange("month")}
              aria-pressed={viewMode === "month"}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                viewMode === "month"
                  ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                  : "text-text-secondary hover:text-foreground"
              )}
            >
              <CalendarDays className="size-3.5" aria-hidden="true" />
              <span>{t("calendar.viewMonth")}</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("agenda")}
              aria-pressed={viewMode === "agenda"}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                viewMode === "agenda"
                  ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                  : "text-text-secondary hover:text-foreground"
              )}
            >
              <List className="size-3.5" aria-hidden="true" />
              <span>{t("calendar.viewAgenda")}</span>
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExportIcs}
            disabled={exportDisabled}
            className="bg-card"
          >
            <Download className="size-3.5 text-primary" aria-hidden="true" />
            <span>{t("calendar.exportIcs")}</span>
          </Button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filters.status}
          onValueChange={(v) => {
            if (v === "all" || v === "active" || v === "trial") {
              onFiltersChange({ ...filters, status: v });
            }
          }}
        >
          <SelectTrigger
            className="h-8 w-[140px] bg-card text-xs"
            aria-label={t("calendar.filterStatus")}
          >
            <SelectValue label={statusLabelMap[filters.status]} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("calendar.statusAll")}</SelectItem>
            <SelectItem value="active">{t("calendar.statusActive")}</SelectItem>
            <SelectItem value="trial">{t("calendar.statusTrial")}</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={categorySelectValue}
          onValueChange={(v) => {
            let next: CalendarCategoryFilter = "all";
            if (v === "__uncategorized__") next = "uncategorized";
            else if (v && v !== "__all__") next = Number(v);
            onFiltersChange({ ...filters, category: next });
          }}
        >
          <SelectTrigger
            className="h-8 w-[152px] bg-card text-xs"
            aria-label={t("calendar.filterCategory")}
          >
            <SelectValue label={categorySelectLabel} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">
              {t("calendar.allCategories")}
            </SelectItem>
            <SelectItem value="__uncategorized__">
              {t("calendar.uncategorized")}
            </SelectItem>
            {categories.map((cat) => (
              <SelectItem key={cat.id} value={String(cat.id)}>
                {cat.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={paymentSelectValue}
          onValueChange={(v) => {
            const next: CalendarPaymentMethodFilter =
              !v || v === "__all__" ? "all" : Number(v);
            onFiltersChange({ ...filters, paymentMethod: next });
          }}
        >
          <SelectTrigger
            className="h-8 w-[156px] bg-card text-xs"
            aria-label={t("calendar.filterPaymentMethod")}
          >
            <SelectValue label={paymentSelectLabel} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">
              {t("calendar.allPaymentMethods")}
            </SelectItem>
            {paymentMethods.map((pm) => (
              <SelectItem key={pm.id} value={String(pm.id)}>
                {pm.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetFilters}
            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>{t("calendar.resetFilters")}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
