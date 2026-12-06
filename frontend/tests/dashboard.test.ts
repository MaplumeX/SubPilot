import test from "node:test";
import assert from "node:assert/strict";
import type {
  DimensionBreakdownItem,
  StatisticsForecastMonth,
  Subscription,
} from "../src/api/types.ts";
import {
  buildActionQueue,
  buildTopCategories,
  buildUpcomingSchedule,
  findPeakForecastMonth,
} from "../src/lib/dashboard.ts";

function makeSub(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 1,
    user_id: 1,
    name: "Netflix",
    price: 15,
    currency: "USD",
    cycle_count: 1,
    cycle_unit: "month",
    category: { id: 10, name: "Streaming" },
    payment_method: { id: 20, name: "Visa" },
    status: "active",
    start_date: "2026-01-01",
    next_billing_date: "2026-12-09",
    acknowledged_billing_date: null,
    auto_renew: true,
    reminder_enabled: true,
    reminder_mode: "default",
    reminder_days: null,
    notes: null,
    logo_url: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: null,
    converted_price: 108,
    ...overrides,
  };
}

const TODAY = new Date(2026, 11, 7); // 2026-12-07
const OPTIONS = {
  today: TODAY,
  reminderDays: 3,
  baseCurrency: "CNY",
};

test("buildActionQueue includes both active renewals and expiring trials in date order", () => {
  const subs = [
    makeSub({
      id: 1,
      name: "Later Active",
      next_billing_date: "2026-12-10",
      status: "active",
    }),
    makeSub({
      id: 2,
      name: "Expiring Trial",
      next_billing_date: "2026-12-08",
      status: "trial",
    }),
    makeSub({
      id: 3,
      name: "Acknowledged Active",
      next_billing_date: "2026-12-08",
      acknowledged_billing_date: "2026-12-08",
      status: "active",
    }),
    makeSub({
      id: 4,
      name: "Cancelled Sub",
      next_billing_date: "2026-12-08",
      status: "cancelled",
    }),
    makeSub({
      id: 5,
      name: "Outside Window Trial",
      next_billing_date: "2026-12-15",
      status: "trial",
    }),
  ];

  const queue = buildActionQueue(subs, OPTIONS);
  assert.equal(queue.length, 2);
  assert.equal(queue[0].subscription.name, "Expiring Trial");
  assert.equal(queue[0].kind, "trial");
  assert.equal(queue[1].subscription.name, "Later Active");
  assert.equal(queue[1].kind, "renewal");
});

test("buildActionQueue honors custom per-subscription reminder_days", () => {
  const subs = [
    makeSub({
      id: 1,
      name: "Custom 10d Active",
      next_billing_date: "2026-12-15", // 8 days away
      reminder_mode: "custom",
      reminder_days: 10,
    }),
    makeSub({
      id: 2,
      name: "Custom 1d Trial",
      next_billing_date: "2026-12-09", // 2 days away, outside custom 1d
      status: "trial",
      reminder_mode: "custom",
      reminder_days: 1,
    }),
  ];

  const queue = buildActionQueue(subs, OPTIONS);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].subscription.name, "Custom 10d Active");
  assert.equal(queue[0].effectiveReminderDays, 10);
});

test("buildUpcomingSchedule retains acknowledged and due-soon items and reconciles totals", () => {
  const subs = [
    makeSub({
      id: 1,
      name: "Acknowledged Streaming",
      next_billing_date: "2026-12-08",
      acknowledged_billing_date: "2026-12-08",
      converted_price: 50,
    }),
    makeSub({
      id: 2,
      name: "Weekly Cloud",
      cycle_count: 1,
      cycle_unit: "week",
      next_billing_date: "2026-12-10",
      converted_price: 25,
    }),
    makeSub({
      id: 3,
      name: "Trial Design Tool",
      status: "trial",
      next_billing_date: "2026-12-20",
      converted_price: 99,
    }),
  ];

  const result = buildUpcomingSchedule(subs, OPTIONS, 30);
  // 2026-12-08 (acknowledged), 2026-12-10, 12-17, 12-24, 12-31 (4 weekly), 2026-12-20 (trial)
  // Next occurrence of Streaming is 2027-01-08 which is day +32 (outside 30d window ending 2027-01-06)
  assert.equal(result.activeCount, 5);
  assert.equal(result.activeTotal, 150); // 50 + 4 * 25
  assert.equal(result.trialCount, 1);
  assert.equal(result.trialPotentialTotal, 99);
  assert.equal(result.nextChargeDateAfterWindow, null);
  assert.equal(result.events[0].state, "acknowledged");
});

test("buildUpcomingSchedule returns earliest future charge date when 30-day window is empty", () => {
  const subs = [
    makeSub({
      id: 1,
      name: "Annual Domain",
      cycle_count: 1,
      cycle_unit: "year",
      next_billing_date: "2027-04-15",
      converted_price: 88,
    }),
    makeSub({
      id: 2,
      name: "Cancelled Item",
      status: "cancelled",
      next_billing_date: "2026-12-20",
    }),
  ];

  const result = buildUpcomingSchedule(subs, OPTIONS, 30);
  assert.equal(result.events.length, 0);
  assert.equal(result.activeTotal, 0);
  assert.equal(result.nextChargeDateAfterWindow, "2027-04-15");
});

test("buildTopCategories collapses categories beyond limit into other and preserves drill-down params", () => {
  const breakdown: DimensionBreakdownItem[] = [
    { key: "cat:1", id: 1, label: "Cloud", monthly_amount: 120, yearly_amount: 1440, daily_amount: 4, percentage: 40, count: 2 },
    { key: "cat:2", id: 2, label: "Media", monthly_amount: 60, yearly_amount: 720, daily_amount: 2, percentage: 20, count: 2 },
    { key: "uncategorized", id: null, label: null, monthly_amount: 45, yearly_amount: 540, daily_amount: 1.5, percentage: 15, count: 1 },
    { key: "cat:3", id: 3, label: "AI", monthly_amount: 30, yearly_amount: 360, daily_amount: 1, percentage: 10, count: 1 },
    { key: "cat:4", id: 4, label: "Music", monthly_amount: 25, yearly_amount: 300, daily_amount: 0.83, percentage: 8.3, count: 1 },
    { key: "cat:5", id: 5, label: "Books", monthly_amount: 20, yearly_amount: 240, daily_amount: 0.67, percentage: 6.7, count: 1 },
  ];

  const slices = buildTopCategories(breakdown, 4);
  assert.equal(slices.length, 5);
  assert.equal(slices[0].statisticsQueryParam, "1");
  assert.equal(slices[2].statisticsQueryParam, "uncategorized");
  assert.equal(slices[4].isOther, true);
  assert.equal(slices[4].monthlyAmount, 45);
  assert.equal(slices[4].percentage, 15);
  assert.equal(slices[4].count, 2);
  assert.equal(slices[4].statisticsQueryParam, null);
});

test("findPeakForecastMonth returns highest positive month or null when all zero", () => {
  const emptyMonths: StatisticsForecastMonth[] = [
    { year_month: "2026-12", total: 0, by_category: [], items: [] },
    { year_month: "2027-01", total: 0, by_category: [], items: [] },
  ];
  assert.equal(findPeakForecastMonth(emptyMonths), null);

  const months: StatisticsForecastMonth[] = [
    { year_month: "2026-12", total: 100, by_category: [], items: [] },
    { year_month: "2027-01", total: 420, by_category: [], items: [] },
    { year_month: "2027-02", total: 420, by_category: [], items: [] },
    { year_month: "2027-03", total: 150, by_category: [], items: [] },
  ];
  assert.deepEqual(findPeakForecastMonth(months), {
    yearMonth: "2027-01",
    total: 420,
  });
});
