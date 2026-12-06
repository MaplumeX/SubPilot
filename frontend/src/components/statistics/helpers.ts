import type { TFunction } from "i18next";
import type {
  AmortizationPeriod,
  BillingCycleBucket,
  CycleUnit,
} from "@/api/types";
import { formatCurrency } from "@/lib/currencies";

// Strictly bound to the 7-color Twilight Indigo chart ramp in src/index.css.
// See ADR 2026-12-06-twilight-indigo-design-system and ADR 2026-12-06-statistics-module-redesign.
export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
] as const;

export function formatYearMonthLabel(yearMonth: string, locale: string): string {
  const [y, m] = yearMonth.split("-").map(Number);
  if (!y || !m) return yearMonth;
  return new Date(y, m - 1, 1).toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
  });
}

export function formatShortMonthLabel(yearMonth: string, locale: string): string {
  const [y, m] = yearMonth.split("-").map(Number);
  if (!y || !m) return yearMonth;
  return new Date(y, m - 1, 1).toLocaleDateString(locale, {
    month: "short",
  });
}

export function formatIsoDate(iso: string, locale: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatBaseAmount(
  value: number,
  currency: string,
  locale: string
): string {
  return formatCurrency(value, currency, locale);
}

export function formatCycleBucketLabel(
  bucket: BillingCycleBucket | string,
  t: TFunction
): string {
  switch (bucket) {
    case "daily":
      return t("statistics.cycleDaily");
    case "weekly":
      return t("statistics.cycleWeekly");
    case "monthly":
      return t("statistics.cycleMonthly");
    case "quarterly":
      return t("statistics.cycleQuarterly");
    case "yearly":
      return t("statistics.cycleYearly");
    default:
      return t("statistics.cycleCustom");
  }
}

export function formatRawCycleLabel(
  cycleCount: number,
  cycleUnit: CycleUnit,
  t: TFunction
): string {
  if (cycleCount === 1) {
    return t(`subscriptions.cycle_single.${cycleUnit}`);
  }
  if (cycleCount === 3 && cycleUnit === "month") {
    return t("subscriptions.cycles.quarterly");
  }
  return t("subscriptions.cycle_multi", {
    count: cycleCount,
    unit: t(`subscriptions.cycle_units.${cycleUnit}`),
  });
}

export function pickPeriodAmount(
  amounts: {
    daily_amount: number;
    monthly_amount: number;
    yearly_amount: number;
  },
  period: AmortizationPeriod
): number {
  if (period === "daily") return amounts.daily_amount;
  if (period === "yearly") return amounts.yearly_amount;
  return amounts.monthly_amount;
}

export function scaleMonthlyToPeriod(
  monthly: number,
  period: AmortizationPeriod
): number {
  if (period === "daily") return Math.round((monthly * 12 / 365) * 100) / 100;
  if (period === "yearly") return Math.round(monthly * 12 * 100) / 100;
  return monthly;
}

export function periodShortSuffix(
  period: AmortizationPeriod,
  t: TFunction
): string {
  if (period === "daily") return t("statistics.perDayShort");
  if (period === "yearly") return t("statistics.perYearShort");
  return t("statistics.perMonthShort");
}
