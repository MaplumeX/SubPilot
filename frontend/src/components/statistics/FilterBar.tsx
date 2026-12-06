import { useTranslation } from "react-i18next";
import type { AmortizationPeriod } from "@/api/types";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Loader2, X } from "lucide-react";

export interface ActiveFilterChip {
  id: string;
  groupLabel: string;
  valueLabel: string;
  onRemove: () => void;
}

interface FilterBarProps {
  period: AmortizationPeriod;
  onPeriodChange: (period: AmortizationPeriod) => void;
  includeTrial: boolean;
  onIncludeTrialChange: (checked: boolean) => void;
  trialCount: number;
  chips: ActiveFilterChip[];
  onClearAllFilters: () => void;
  showControls: boolean;
  isRefreshing: boolean;
}

const PERIOD_OPTIONS: { value: AmortizationPeriod; labelKey: string }[] = [
  { value: "daily", labelKey: "statistics.periodDaily" },
  { value: "monthly", labelKey: "statistics.periodMonthly" },
  { value: "yearly", labelKey: "statistics.periodYearly" },
];

export function FilterBar({
  period,
  onPeriodChange,
  includeTrial,
  onIncludeTrialChange,
  trialCount,
  chips,
  onClearAllFilters,
  showControls,
  isRefreshing,
}: FilterBarProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-3">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
              {t("statistics.title")}
            </h1>
            {isRefreshing && (
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                {t("statistics.refreshing")}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("statistics.subtitle")}
          </p>
        </div>

        {showControls && (
          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            <div
              role="group"
              aria-label={t("statistics.periodLabelMonthly")}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-muted p-0.5"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = period === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onPeriodChange(opt.value)}
                    className={cn(
                      "inline-flex h-full items-center rounded-md px-3 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex h-9 items-center gap-2.5 rounded-lg border border-border bg-card px-3">
              <Switch
                id="stats-include-trial"
                size="sm"
                checked={includeTrial}
                onCheckedChange={onIncludeTrialChange}
                aria-label={t("statistics.includeTrialHint")}
              />
              <label
                htmlFor="stats-include-trial"
                className="cursor-pointer select-none text-xs font-medium text-text-secondary"
              >
                {t("statistics.includeTrial")}
              </label>
              {trialCount > 0 && (
                <Badge variant="pending" className="h-5 px-1.5 text-xs tabular-nums">
                  {trialCount}
                </Badge>
              )}
            </div>
          </div>
        )}
      </header>

      {chips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2"
          aria-label={t("statistics.activeFilters")}
        >
          {chips.map((chip) => (
            <span
              key={chip.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-subtle px-2.5 py-1 text-xs font-medium text-primary"
            >
              <span className="text-primary/80">{chip.groupLabel}:</span>
              <span className="max-w-40 truncate font-semibold" title={chip.valueLabel}>
                {chip.valueLabel}
              </span>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={t("statistics.removeFilter", {
                  label: `${chip.groupLabel}: ${chip.valueLabel}`,
                })}
                className="ml-0.5 inline-flex size-4 items-center justify-center rounded-md text-primary/80 transition-[color,background-color] duration-150 hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={onClearAllFilters}
            className="px-2 py-1 text-xs font-medium text-muted-foreground transition-[color] duration-150 hover:text-foreground hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            {t("statistics.clearFilters")}
          </button>
        </div>
      )}
    </div>
  );
}
