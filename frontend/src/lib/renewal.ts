import type { CycleUnit, RenewalAnchor, RenewalMode } from "../api/types.ts";
import { advanceBillingDate, parseISODate, toISODate } from "./calendar.ts";

// Mirrors backend _MAX_CATCH_UP and advance_next_billing_date so client-side
// previews and "Recalculate" stay in lockstep with server renewal persistence.
// See ADR 2026-12-07-early-renewal-and-ledger.
const MAX_CATCH_UP = 2000;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Compute the default next billing date for a subscription from start_date and cycle,
 * aligning past dates strictly into the future (> today), mirroring backend
 * `_compute_next_billing_date` + `_align_to_future`.
 */
export function computeDefaultNextBillingDate(
  startDateISO: string,
  cycleCount: number,
  cycleUnit: CycleUnit,
  today: Date = new Date()
): string | null {
  if (!startDateISO || !Number.isFinite(cycleCount) || cycleCount < 1) {
    return null;
  }
  const start = parseISODate(startDateISO);
  if (Number.isNaN(start.getTime())) {
    return null;
  }
  const todayStart = startOfDay(today);
  const count = Math.floor(cycleCount);
  let next = advanceBillingDate(start, count, cycleUnit);
  let guard = 0;
  while (next <= todayStart && guard < MAX_CATCH_UP) {
    next = advanceBillingDate(next, count, cycleUnit);
    guard += 1;
  }
  return toISODate(next);
}

/**
 * Whether a subscription's current next_billing_date is strictly before today.
 */
export function isSubscriptionExpired(
  nextBillingDateISO: string | null,
  today: Date = new Date()
): boolean {
  if (!nextBillingDateISO) return false;
  const target = parseISODate(nextBillingDateISO);
  if (Number.isNaN(target.getTime())) return false;
  return startOfDay(target) < startOfDay(today);
}

export interface ComputeRenewedDateInput {
  mode: RenewalMode;
  anchor: RenewalAnchor;
  currentNextBillingDate: string | null;
  cycleCount: number;
  cycleUnit: CycleUnit;
  customCount?: number;
  customUnit?: CycleUnit;
  targetDate?: string;
  today?: Date;
}

/**
 * Preview the resulting next_billing_date for a renewal action, mirroring
 * backend `POST /api/v1/subscriptions/{id}/renew`.
 */
export function computeRenewedDate(input: ComputeRenewedDateInput): string | null {
  const todayStart = startOfDay(input.today ?? new Date());

  if (input.mode === "date") {
    if (!input.targetDate) return null;
    const parsed = parseISODate(input.targetDate);
    return Number.isNaN(parsed.getTime()) ? null : toISODate(parsed);
  }

  let baseDate: Date;
  if (input.anchor === "today" || !input.currentNextBillingDate) {
    baseDate = todayStart;
  } else {
    const parsed = parseISODate(input.currentNextBillingDate);
    baseDate = Number.isNaN(parsed.getTime()) ? todayStart : startOfDay(parsed);
  }

  if (input.mode === "cycle") {
    if (!Number.isFinite(input.cycleCount) || input.cycleCount < 1) return null;
    return toISODate(
      advanceBillingDate(baseDate, Math.floor(input.cycleCount), input.cycleUnit)
    );
  }

  // mode === "duration"
  const customCount = input.customCount ?? 0;
  const customUnit = input.customUnit;
  if (!customUnit || !Number.isFinite(customCount) || customCount < 1) {
    return null;
  }
  return toISODate(
    advanceBillingDate(baseDate, Math.floor(customCount), customUnit)
  );
}
