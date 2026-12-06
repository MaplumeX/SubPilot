import type {
  DimensionBreakdownItem,
  StatisticsForecastMonth,
  Subscription,
} from "../api/types.ts";
import {
  advanceBillingDate,
  parseISODate,
  projectRangeEvents,
  resolveConvertedAmount,
  toISODate,
  type CalendarEvent,
  type ProjectOptions,
} from "./calendar.ts";
import { effectiveDaysFor, isDueWithin } from "./due.ts";

const MAX_NEXT_SEARCH = 2000;

export type ActionQueueKind = "renewal" | "trial";

export interface ActionQueueItem {
  id: string;
  subscription: Subscription;
  billingDate: string; // YYYY-MM-DD
  kind: ActionQueueKind;
  effectiveReminderDays: number;
  convertedAmount: number | null;
}

export interface UpcomingScheduleResult {
  events: CalendarEvent[];
  activeCount: number;
  activeTotal: number;
  trialCount: number;
  trialPotentialTotal: number;
  nextChargeDateAfterWindow: string | null;
}

export interface TopCategorySlice {
  key: string;
  id: number | null;
  label: string | null;
  isOther: boolean;
  monthlyAmount: number;
  percentage: number;
  count: number;
  statisticsQueryParam: string | null;
}

export interface PeakMonthInfo {
  yearMonth: string;
  total: number;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundPercent(value: number): number {
  return Math.round(value * 10) / 10;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Extract upcoming attention items (unacknowledged active renewals and expiring
 * trials) falling inside each subscription's effective reminder window.
 */
export function buildActionQueue(
  subscriptions: readonly Subscription[],
  options: ProjectOptions
): ActionQueueItem[] {
  // Action queue unifies active renewals and expiring trials under effectiveDaysFor;
  // diverging creates reminder blind spots against Calendar and Settings.
  // See ADR 2026-12-07-dashboard-command-center.
  const items: ActionQueueItem[] = [];

  for (const sub of subscriptions) {
    if (sub.status === "cancelled" || !sub.next_billing_date) continue;

    const effectiveReminderDays = effectiveDaysFor(sub, options.reminderDays);
    if (!isDueWithin(sub.next_billing_date, effectiveReminderDays, options.today)) {
      continue;
    }

    if (sub.status === "active") {
      if (sub.acknowledged_billing_date === sub.next_billing_date) {
        continue;
      }
      items.push({
        id: `${sub.id}-${sub.next_billing_date}`,
        subscription: sub,
        billingDate: sub.next_billing_date,
        kind: "renewal",
        effectiveReminderDays,
        convertedAmount: resolveConvertedAmount(sub, options.baseCurrency),
      });
    } else if (sub.status === "trial") {
      items.push({
        id: `${sub.id}-${sub.next_billing_date}`,
        subscription: sub,
        billingDate: sub.next_billing_date,
        kind: "trial",
        effectiveReminderDays,
        convertedAmount: resolveConvertedAmount(sub, options.baseCurrency),
      });
    }
  }

  items.sort((a, b) => {
    if (a.billingDate !== b.billingDate) {
      return a.billingDate < b.billingDate ? -1 : 1;
    }
    if (a.kind !== b.kind) {
      return a.kind === "renewal" ? -1 : 1;
    }
    const nameDiff = a.subscription.name.localeCompare(b.subscription.name);
    if (nameDiff !== 0) return nameDiff;
    return a.subscription.id - b.subscription.id;
  });

  return items;
}

function findNextChargeDateAfter(
  subscriptions: readonly Subscription[],
  afterDate: Date
): string | null {
  const searchStart = addDays(startOfDay(afterDate), 1);
  let earliest: Date | null = null;

  for (const sub of subscriptions) {
    if (sub.status === "cancelled" || !sub.next_billing_date) continue;
    const anchor = parseISODate(sub.next_billing_date);
    if (Number.isNaN(anchor.getTime())) continue;

    let candidate: Date | null = null;
    if (sub.status === "trial" || !sub.auto_renew) {
      if (anchor >= searchStart) {
        candidate = anchor;
      }
    } else {
      const cycleCount = Math.max(1, Math.floor(sub.cycle_count));
      let cursor = anchor;
      let guard = 0;
      while (cursor < searchStart && guard < MAX_NEXT_SEARCH) {
        cursor = advanceBillingDate(cursor, cycleCount, sub.cycle_unit);
        guard += 1;
      }
      if (cursor >= searchStart) {
        candidate = cursor;
      }
    }

    if (candidate && (!earliest || candidate < earliest)) {
      earliest = candidate;
    }
  }

  return earliest ? toISODate(earliest) : null;
}

/**
 * Project the complete next-N-days billing schedule (inclusive of today and
 * today + windowDays) so itemized charges reconcile 1:1 with the 30-day total.
 */
export function buildUpcomingSchedule(
  subscriptions: readonly Subscription[],
  options: ProjectOptions,
  windowDays = 30
): UpcomingScheduleResult {
  // Retains all in-window charges (including items also shown in ActionQueueBand)
  // so itemized amounts reconcile directly with next_30_days_total.
  // See ADR 2026-12-07-dashboard-command-center.
  const start = startOfDay(options.today);
  const end = addDays(start, Math.max(0, windowDays));
  const events = projectRangeEvents(subscriptions, start, end, options);

  let activeCount = 0;
  let activeTotal = 0;
  let trialCount = 0;
  let trialPotentialTotal = 0;

  for (const event of events) {
    const amount = event.convertedAmount ?? 0;
    if (event.subscription.status === "trial") {
      trialCount += 1;
      trialPotentialTotal = roundCurrency(trialPotentialTotal + amount);
    } else {
      activeCount += 1;
      activeTotal = roundCurrency(activeTotal + amount);
    }
  }

  const nextChargeDateAfterWindow =
    events.length === 0 ? findNextChargeDateAfter(subscriptions, end) : null;

  return {
    events,
    activeCount,
    activeTotal,
    trialCount,
    trialPotentialTotal,
    nextChargeDateAfterWindow,
  };
}

/**
 * Keep the top `limit` categories by monthly spend and collapse remaining
 * categories into a single "other" slice for the Dashboard pulse card.
 */
export function buildTopCategories(
  items: readonly DimensionBreakdownItem[],
  limit = 4
): TopCategorySlice[] {
  const positive = items
    .filter((item) => item.monthly_amount > 0)
    .slice()
    .sort((a, b) => b.monthly_amount - a.monthly_amount);

  if (positive.length === 0) return [];

  const toSlice = (item: DimensionBreakdownItem): TopCategorySlice => ({
    key: item.key,
    id: item.id,
    label: item.label,
    isOther: false,
    monthlyAmount: roundCurrency(item.monthly_amount),
    percentage: roundPercent(item.percentage),
    count: item.count,
    statisticsQueryParam:
      item.key === "uncategorized"
        ? "uncategorized"
        : item.id != null
          ? String(item.id)
          : null,
  });

  if (positive.length <= limit) {
    return positive.map(toSlice);
  }

  const top = positive.slice(0, limit).map(toSlice);
  const rest = positive.slice(limit);
  const otherAmount = roundCurrency(
    rest.reduce((acc, item) => acc + item.monthly_amount, 0)
  );
  const otherPercentage = roundPercent(
    rest.reduce((acc, item) => acc + item.percentage, 0)
  );
  const otherCount = rest.reduce((acc, item) => acc + item.count, 0);

  return [
    ...top,
    {
      key: "other",
      id: null,
      label: null,
      isOther: true,
      monthlyAmount: otherAmount,
      percentage: otherPercentage,
      count: otherCount,
      statisticsQueryParam: null,
    },
  ];
}

/**
 * Identify the highest-spend forecast month (> 0) for visual highlighting.
 */
export function findPeakForecastMonth(
  months: readonly StatisticsForecastMonth[]
): PeakMonthInfo | null {
  let peak: PeakMonthInfo | null = null;
  for (const month of months) {
    if (month.total > 0 && (!peak || month.total > peak.total)) {
      peak = { yearMonth: month.year_month, total: month.total };
    }
  }
  return peak;
}
