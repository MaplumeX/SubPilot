import type { CycleUnit, Subscription } from "../api/types.ts";
import { effectiveDaysFor, isDueWithin } from "./due.ts";

// End-of-month clamping mirrors backend renewal.py (dateutil.relativedelta).
// Changing this drifts calendar dates from server renewals and forecasts.
// See ADR 2026-12-07-calendar-enhancement.
const MAX_CATCH_UP = 2000;
const MAX_ITERATIONS_PER_SUB = 600;

export type CalendarStatusFilter = "all" | "active" | "trial";
export type CalendarCategoryFilter = "all" | "uncategorized" | number;
export type CalendarPaymentMethodFilter = "all" | number;

export interface CalendarFilters {
  status: CalendarStatusFilter;
  category: CalendarCategoryFilter;
  paymentMethod: CalendarPaymentMethodFilter;
}

export type CalendarEventState =
  | "acknowledged"
  | "dueSoon"
  | "trial"
  | "scheduled";

export interface CalendarEvent {
  id: string;
  subscription: Subscription;
  billingDate: string; // YYYY-MM-DD
  isCurrentCycle: boolean;
  isProjected: boolean;
  isAcknowledged: boolean;
  isDueSoon: boolean;
  effectiveReminderDays: number;
  state: CalendarEventState;
  convertedAmount: number | null;
}

export interface ProjectOptions {
  today: Date;
  reminderDays: number;
  baseCurrency: string;
}

export interface MonthProjection {
  events: CalendarEvent[];
  eventsByDay: Map<string, CalendarEvent[]>;
}

export interface MonthSummary {
  activeTotal: number;
  activeCount: number;
  trialCount: number;
  trialPotentialTotal: number;
  totalEvents: number;
  peakDay: { date: string; total: number } | null;
  dailyActiveTotals: Map<string, number>;
  dailyTrialTotals: Map<string, number>;
}

export function parseISODate(dateStr: string): Date {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date(NaN);
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function advanceBillingDate(
  date: Date,
  cycleCount: number,
  cycleUnit: CycleUnit
): Date {
  const count = Math.max(1, Math.floor(cycleCount));
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();

  switch (cycleUnit) {
    case "day":
      return new Date(y, m, d + count);
    case "week":
      return new Date(y, m, d + count * 7);
    case "month": {
      const totalMonths = y * 12 + m + count;
      const targetYear = Math.floor(totalMonths / 12);
      const targetMonth = ((totalMonths % 12) + 12) % 12;
      const clampedDay = Math.min(d, daysInMonth(targetYear, targetMonth));
      return new Date(targetYear, targetMonth, clampedDay);
    }
    case "year": {
      const targetYear = y + count;
      const clampedDay = Math.min(d, daysInMonth(targetYear, m));
      return new Date(targetYear, m, clampedDay);
    }
  }
}

export function resolveConvertedAmount(
  sub: Subscription,
  baseCurrency: string
): number | null {
  if (sub.converted_price != null && Number.isFinite(sub.converted_price)) {
    return roundCurrency(sub.converted_price);
  }
  if (sub.currency === baseCurrency && Number.isFinite(sub.price)) {
    return roundCurrency(sub.price);
  }
  return null;
}

export function filterCalendarSubscriptions(
  subscriptions: readonly Subscription[],
  filters: CalendarFilters
): Subscription[] {
  return subscriptions.filter((sub) => {
    if (sub.status === "cancelled") return false;
    if (filters.status !== "all" && sub.status !== filters.status) {
      return false;
    }
    if (filters.category === "uncategorized") {
      if (sub.category !== null) return false;
    } else if (filters.category !== "all") {
      if (sub.category?.id !== filters.category) return false;
    }
    if (filters.paymentMethod !== "all") {
      if (sub.payment_method.id !== filters.paymentMethod) return false;
    }
    return true;
  });
}

const STATE_PRIORITY: Record<CalendarEventState, number> = {
  dueSoon: 0,
  trial: 1,
  scheduled: 2,
  acknowledged: 3,
};

function makeCalendarEvent(
  sub: Subscription,
  billingDateISO: string,
  options: ProjectOptions
): CalendarEvent {
  const isCurrentCycle = billingDateISO === sub.next_billing_date;
  const effectiveReminderDays = effectiveDaysFor(sub, options.reminderDays);
  const isAcknowledged =
    isCurrentCycle &&
    sub.status === "active" &&
    sub.acknowledged_billing_date === billingDateISO;
  const isDueSoon =
    isCurrentCycle &&
    !isAcknowledged &&
    isDueWithin(billingDateISO, effectiveReminderDays, options.today);

  let state: CalendarEventState;
  if (sub.status === "trial") {
    state = "trial";
  } else if (isAcknowledged) {
    state = "acknowledged";
  } else if (isDueSoon) {
    state = "dueSoon";
  } else {
    state = "scheduled";
  }

  return {
    id: `${sub.id}-${billingDateISO}`,
    subscription: sub,
    billingDate: billingDateISO,
    isCurrentCycle,
    isProjected: !isCurrentCycle,
    isAcknowledged,
    isDueSoon,
    effectiveReminderDays,
    state,
    convertedAmount: resolveConvertedAmount(sub, options.baseCurrency),
  };
}

export function projectRangeEvents(
  subscriptions: readonly Subscription[],
  rangeStart: Date,
  rangeEnd: Date,
  options: ProjectOptions
): CalendarEvent[] {
  const start = startOfDay(rangeStart);
  const end = startOfDay(rangeEnd);
  if (end < start) return [];

  const events: CalendarEvent[] = [];

  for (const sub of subscriptions) {
    if (sub.status === "cancelled" || !sub.next_billing_date) continue;
    const anchor = parseISODate(sub.next_billing_date);
    if (Number.isNaN(anchor.getTime())) continue;

    // Trial and non-auto-renew subscriptions occur once on next_billing_date.
    // Past months are never back-projected because no billing ledger exists.
    // See ADR 2026-12-07-calendar-enhancement.
    if (sub.status === "trial" || !sub.auto_renew) {
      if (anchor >= start && anchor <= end) {
        events.push(makeCalendarEvent(sub, toISODate(anchor), options));
      }
      continue;
    }

    if (end < anchor) continue;

    const cycleCount = Math.max(1, Math.floor(sub.cycle_count));
    let cursor = anchor;
    let catchUp = 0;
    while (cursor < start && catchUp < MAX_CATCH_UP) {
      cursor = advanceBillingDate(cursor, cycleCount, sub.cycle_unit);
      catchUp += 1;
    }
    if (cursor < start) continue;

    let iterations = 0;
    while (cursor <= end && iterations < MAX_ITERATIONS_PER_SUB) {
      events.push(makeCalendarEvent(sub, toISODate(cursor), options));
      cursor = advanceBillingDate(cursor, cycleCount, sub.cycle_unit);
      iterations += 1;
    }
  }

  events.sort((a, b) => {
    if (a.billingDate !== b.billingDate) {
      return a.billingDate < b.billingDate ? -1 : 1;
    }
    const prioDiff = STATE_PRIORITY[a.state] - STATE_PRIORITY[b.state];
    if (prioDiff !== 0) return prioDiff;
    const nameDiff = a.subscription.name.localeCompare(b.subscription.name);
    if (nameDiff !== 0) return nameDiff;
    return a.subscription.id - b.subscription.id;
  });

  return events;
}

export function projectMonthEvents(
  subscriptions: readonly Subscription[],
  year: number,
  monthIndex: number,
  options: ProjectOptions
): MonthProjection {
  const rangeStart = new Date(year, monthIndex, 1);
  const rangeEnd = new Date(year, monthIndex, daysInMonth(year, monthIndex));
  const events = projectRangeEvents(subscriptions, rangeStart, rangeEnd, options);
  const eventsByDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const list = eventsByDay.get(event.billingDate);
    if (list) list.push(event);
    else eventsByDay.set(event.billingDate, [event]);
  }
  return { events, eventsByDay };
}

export function summarizeMonth(events: readonly CalendarEvent[]): MonthSummary {
  let activeTotal = 0;
  let activeCount = 0;
  let trialCount = 0;
  let trialPotentialTotal = 0;
  const dailyActiveTotals = new Map<string, number>();
  const dailyTrialTotals = new Map<string, number>();

  for (const event of events) {
    const amount = event.convertedAmount ?? 0;
    if (event.subscription.status === "trial") {
      trialCount += 1;
      trialPotentialTotal = roundCurrency(trialPotentialTotal + amount);
      dailyTrialTotals.set(
        event.billingDate,
        roundCurrency((dailyTrialTotals.get(event.billingDate) ?? 0) + amount)
      );
    } else {
      activeCount += 1;
      activeTotal = roundCurrency(activeTotal + amount);
      dailyActiveTotals.set(
        event.billingDate,
        roundCurrency((dailyActiveTotals.get(event.billingDate) ?? 0) + amount)
      );
    }
  }

  let peakDay: { date: string; total: number } | null = null;
  for (const [date, total] of dailyActiveTotals.entries()) {
    if (total > 0 && (!peakDay || total > peakDay.total)) {
      peakDay = { date, total };
    }
  }

  return {
    activeTotal,
    activeCount,
    trialCount,
    trialPotentialTotal,
    totalEvents: events.length,
    peakDay,
    dailyActiveTotals,
    dailyTrialTotals,
  };
}

export function findNextEventMonth(
  subscriptions: readonly Subscription[],
  afterYear: number,
  afterMonthIndex: number
): { year: number; monthIndex: number } | null {
  const searchStart = new Date(afterYear, afterMonthIndex + 1, 1);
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
      while (cursor < searchStart && guard < MAX_CATCH_UP) {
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

  if (!earliest) return null;
  return { year: earliest.getFullYear(), monthIndex: earliest.getMonth() };
}
