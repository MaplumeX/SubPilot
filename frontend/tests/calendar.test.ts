import test from "node:test";
import assert from "node:assert/strict";
import type { Subscription } from "../src/api/types.ts";
import {
  advanceBillingDate,
  filterCalendarSubscriptions,
  findNextEventMonth,
  parseISODate,
  projectMonthEvents,
  summarizeMonth,
  toISODate,
} from "../src/lib/calendar.ts";
import {
  buildIcsContent,
  escapeIcsText,
  foldIcsLine,
} from "../src/lib/ics.ts";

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
    start_date: "2026-01-15",
    next_billing_date: "2026-06-15",
    acknowledged_billing_date: null,
    auto_renew: true,
    reminder_enabled: true,
    reminder_mode: "default",
    reminder_days: null,
    notes: null,
    logo_url: null,
    created_at: "2026-01-15T00:00:00Z",
    updated_at: null,
    converted_price: 108,
    ...overrides,
  };
}

test("advanceBillingDate mirrors dateutil.relativedelta end-of-month clamping", () => {
  const jan31 = parseISODate("2026-01-31");
  const feb = advanceBillingDate(jan31, 1, "month");
  assert.equal(toISODate(feb), "2026-02-28");
  const mar = advanceBillingDate(feb, 1, "month");
  assert.equal(toISODate(mar), "2026-03-28");

  // Leap year Feb 29 -> next year Feb 28
  const leap = parseISODate("2024-02-29");
  assert.equal(toISODate(advanceBillingDate(leap, 1, "year")), "2025-02-28");
  assert.equal(toISODate(advanceBillingDate(leap, 4, "year")), "2028-02-29");

  // Multi-unit day & week cycles
  assert.equal(
    toISODate(advanceBillingDate(parseISODate("2026-06-10"), 10, "day")),
    "2026-06-20"
  );
  assert.equal(
    toISODate(advanceBillingDate(parseISODate("2026-06-10"), 2, "week")),
    "2026-06-24"
  );
});

test("projectMonthEvents projects recurring active subscriptions into future months including 15+ months ahead", () => {
  const sub = makeSub({
    id: 1,
    next_billing_date: "2026-06-15",
    cycle_count: 1,
    cycle_unit: "month",
    auto_renew: true,
  });
  const opts = {
    today: parseISODate("2026-06-14"),
    reminderDays: 3,
    baseCurrency: "CNY",
  };

  // Current month: dueSoon + isCurrentCycle
  const june = projectMonthEvents([sub], 2026, 5, opts);
  assert.equal(june.events.length, 1);
  assert.equal(june.events[0].billingDate, "2026-06-15");
  assert.equal(june.events[0].isCurrentCycle, true);
  assert.equal(june.events[0].isProjected, false);
  assert.equal(june.events[0].state, "dueSoon");

  // 15 months ahead (2027-09): projected, not dueSoon
  const sep2027 = projectMonthEvents([sub], 2027, 8, opts);
  assert.equal(sep2027.events.length, 1);
  assert.equal(sep2027.events[0].billingDate, "2027-09-15");
  assert.equal(sep2027.events[0].isCurrentCycle, false);
  assert.equal(sep2027.events[0].isProjected, true);
  assert.equal(sep2027.events[0].state, "scheduled");

  // Past month (2026-05): never back-projected
  const may = projectMonthEvents([sub], 2026, 4, opts);
  assert.equal(may.events.length, 0);
});

test("trial and auto_renew=false appear only once on next_billing_date and cancelled is excluded", () => {
  const trialSub = makeSub({
    id: 2,
    name: "Figma Trial",
    status: "trial",
    next_billing_date: "2026-06-20",
    auto_renew: true,
    converted_price: 90,
  });
  const manualSub = makeSub({
    id: 3,
    name: "Domain",
    status: "active",
    next_billing_date: "2026-06-25",
    auto_renew: false,
    converted_price: 75,
  });
  const cancelledSub = makeSub({
    id: 4,
    name: "Old App",
    status: "cancelled",
    next_billing_date: "2026-06-18",
  });

  const opts = {
    today: parseISODate("2026-06-10"),
    reminderDays: 3,
    baseCurrency: "CNY",
  };

  const june = projectMonthEvents([trialSub, manualSub, cancelledSub], 2026, 5, opts);
  assert.equal(june.events.length, 2);
  assert.equal(june.events[0].state, "trial");
  assert.equal(june.events[1].subscription.id, 3);

  const summary = summarizeMonth(june.events);
  assert.equal(summary.activeTotal, 75);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.trialCount, 1);
  assert.equal(summary.trialPotentialTotal, 90);
  assert.equal(summary.peakDay?.date, "2026-06-25");

  // Next month (2026-07): neither trial nor auto_renew=false repeats
  const july = projectMonthEvents([trialSub, manualSub, cancelledSub], 2026, 6, opts);
  assert.equal(july.events.length, 0);
});

test("respects custom reminder_days and acknowledged_billing_date states", () => {
  const customSub = makeSub({
    id: 5,
    next_billing_date: "2026-06-22",
    reminder_mode: "custom",
    reminder_days: 10,
  });
  const ackSub = makeSub({
    id: 6,
    next_billing_date: "2026-06-15",
    acknowledged_billing_date: "2026-06-15",
  });
  const opts = {
    today: parseISODate("2026-06-14"),
    reminderDays: 3,
    baseCurrency: "CNY",
  };

  const june = projectMonthEvents([customSub, ackSub], 2026, 5, opts);
  const byId = new Map(june.events.map((e) => [e.subscription.id, e]));
  assert.equal(byId.get(5)?.state, "dueSoon");
  assert.equal(byId.get(5)?.effectiveReminderDays, 10);
  assert.equal(byId.get(6)?.state, "acknowledged");
  assert.equal(byId.get(6)?.isAcknowledged, true);
});

test("filterCalendarSubscriptions and findNextEventMonth work accurately", () => {
  const subs = [
    makeSub({
      id: 1,
      status: "active",
      category: { id: 10, name: "Streaming" },
      payment_method: { id: 20, name: "Visa" },
      next_billing_date: "2026-09-05",
      cycle_unit: "year",
    }),
    makeSub({
      id: 2,
      status: "trial",
      category: null,
      payment_method: { id: 21, name: "Alipay" },
      next_billing_date: "2026-08-12",
    }),
  ];

  const uncat = filterCalendarSubscriptions(subs, {
    status: "all",
    category: "uncategorized",
    paymentMethod: "all",
  });
  assert.deepEqual(
    uncat.map((s) => s.id),
    [2]
  );

  const next = findNextEventMonth(subs, 2026, 5); // after June 2026
  assert.deepEqual(next, { year: 2026, monthIndex: 7 }); // Aug 2026
});

test("ICS builder outputs CRLF, escaped text, 75-octet folded lines, and conditional VALARM", () => {
  assert.equal(escapeIcsText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");

  const longLine = "DESCRIPTION:" + "订阅提醒测试内容".repeat(12);
  const folded = foldIcsLine(longLine);
  const encoder = new TextEncoder();
  for (const part of folded.split("\r\n")) {
    assert.ok(encoder.encode(part).length <= 75, `Line exceeded 75 bytes: ${part}`);
  }

  const withAlarm = makeSub({
    id: 10,
    name: "Claude, Pro; Plan",
    price: 20,
    currency: "USD",
    next_billing_date: "2026-06-15",
    cycle_count: 1,
    cycle_unit: "year",
    reminder_enabled: true,
    reminder_mode: "custom",
    reminder_days: 5,
    notes: "Line 1\nLine 2",
  });
  const withoutAlarm = makeSub({
    id: 11,
    name: "Silent Sub",
    next_billing_date: "2026-06-20",
    auto_renew: false,
    reminder_enabled: false,
  });

  const { content, eventCount } = buildIcsContent([withAlarm, withoutAlarm], {
    today: new Date(Date.UTC(2026, 5, 1, 0, 0, 0)),
    reminderDays: 3,
    baseCurrency: "CNY",
    months: 12,
  });

  assert.equal(eventCount, 2);
  assert.ok(content.includes("\r\n"));
  assert.ok(content.includes("DTSTART;VALUE=DATE:20260615\r\n"));
  assert.ok(content.includes("DTEND;VALUE=DATE:20260616\r\n"));
  assert.ok(content.includes("SUMMARY:Claude\\, Pro\\; Plan (USD 20)\r\n"));
  assert.ok(content.includes("TRIGGER:-P5D\r\n"));
  // Exactly one VALARM (Silent Sub has reminder_enabled=false)
  assert.equal(content.match(/BEGIN:VALARM/g)?.length ?? 0, 1);
});
