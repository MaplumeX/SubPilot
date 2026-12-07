import test from "node:test";
import assert from "node:assert/strict";
import {
  computeDefaultNextBillingDate,
  computeRenewedDate,
  isSubscriptionExpired,
} from "../src/lib/renewal.ts";

test("computeDefaultNextBillingDate aligns past yearly start date into future", () => {
  const today = new Date(2026, 11, 7); // 2026-12-07
  assert.equal(
    computeDefaultNextBillingDate("2024-01-15", 1, "year", today),
    "2027-01-15"
  );
});

test("computeDefaultNextBillingDate preserves future start date + 1 cycle", () => {
  const today = new Date(2026, 11, 7);
  assert.equal(
    computeDefaultNextBillingDate("2027-01-01", 1, "month", today),
    "2027-02-01"
  );
});

test("computeRenewedDate supports early +2 months on a yearly subscription", () => {
  const today = new Date(2026, 10, 1); // 2026-11-01
  const result = computeRenewedDate({
    mode: "duration",
    anchor: "billing_date",
    currentNextBillingDate: "2027-01-01",
    cycleCount: 1,
    cycleUnit: "year",
    customCount: 2,
    customUnit: "month",
    today,
  });
  assert.equal(result, "2027-03-01");
});

test("computeRenewedDate clamps month-end dates matching backend relativedelta", () => {
  const today = new Date(2026, 0, 15);
  const result = computeRenewedDate({
    mode: "duration",
    anchor: "billing_date",
    currentNextBillingDate: "2027-01-31",
    cycleCount: 1,
    cycleUnit: "year",
    customCount: 1,
    customUnit: "month",
    today,
  });
  assert.equal(result, "2027-02-28");
});

test("computeRenewedDate respects expired anchor toggle (today vs billing_date)", () => {
  const today = new Date(2026, 11, 7); // 2026-12-07
  assert.equal(isSubscriptionExpired("2026-11-20", today), true);
  assert.equal(isSubscriptionExpired("2026-12-07", today), false);

  const fromToday = computeRenewedDate({
    mode: "cycle",
    anchor: "today",
    currentNextBillingDate: "2026-11-20",
    cycleCount: 1,
    cycleUnit: "month",
    today,
  });
  assert.equal(fromToday, "2027-01-07");

  const fromBilling = computeRenewedDate({
    mode: "cycle",
    anchor: "billing_date",
    currentNextBillingDate: "2026-11-20",
    cycleCount: 1,
    cycleUnit: "month",
    today,
  });
  assert.equal(fromBilling, "2026-12-20");
});

test("computeRenewedDate returns exact date in date mode", () => {
  const result = computeRenewedDate({
    mode: "date",
    anchor: "billing_date",
    currentNextBillingDate: "2027-01-01",
    cycleCount: 1,
    cycleUnit: "year",
    targetDate: "2028-06-15",
    today: new Date(2026, 11, 7),
  });
  assert.equal(result, "2028-06-15");
});
