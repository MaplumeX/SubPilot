# ADR: Flexible Early Renewal, Explicit Next Billing Date, and Renewal Ledger

Status: implemented

## Problem

SubPilot previously treated `Subscription.next_billing_date` strictly as a derived value computed from `start_date + k * (cycle_count, cycle_unit)` aligned to the nearest future date after today (`backend/app/routers/subscriptions.py`). Neither `SubscriptionCreate`/`SubscriptionUpdate` nor `SubscriptionForm` exposed `next_billing_date`, and saving any edit from the UI always submitted `start_date` and triggered silent recomputation. Furthermore, SubPilot only provided an `acknowledge` action (muting current-cycle reminders without advancing `next_billing_date`) and kept no renewal history table.

As a result, users could not accurately track:
- **Early renewals**: paying ahead of the due date to extend coverage without losing remaining time.
- **Irregular renewal periods**: e.g., extending a yearly subscription by 2 promotional or ad-hoc months without corrupting its regular yearly cycle or monthly amortization rate.
- **Manual renewal catch-up**: advancing an `auto_renew=false` subscription once its billing date passed.
- **Actual renewal payment history**: recording what was actually paid (amount, currency, date, payment method, and date shift) on each renewal.

## Decision

SubPilot decouples `next_billing_date` from implicit recomputation, persists a `renewal_records` ledger table, and provides an explicit **Renew / Extend** workflow constrained by [the Twilight Indigo design system](../design/2026-12-06-twilight-indigo-design-system.md):

1. **Renewal Ledger Table (`renewal_records`, Alembic revision `c3e8f1a4b2d9`)**:
   - `backend/app/models/renewal_record.py` defines `RenewalSource` (`manual`, `auto`) and `RenewalRecord` (`subscription_id` FK `ON DELETE CASCADE` paired with ORM `cascade="all, delete-orphan"` on `Subscription.renewal_records` for SQLite connections without `PRAGMA foreign_keys=ON`, `user_id` FK `ON DELETE CASCADE`, `source`, `paid_at`, `amount`, `currency`, `payment_method_id` FK `ON DELETE SET NULL`, `payment_method_name` snapshot, `period_count`, `period_unit`, `previous_billing_date`, `new_billing_date`, `notes`, `created_at`, `updated_at`, plus `(subscription_id, paid_at)` and `user_id` indexes).
   - Deleting a payment method (`backend/app/routers/payment_methods.py`) explicitly detaches `renewal_records.payment_method_id` while preserving `payment_method_name` snapshots so historical rows stay readable on SQLite even when FK enforcement is off.
   - Both explicit user renewals (`source="manual"`) and scheduled `process_renewals()` auto-advancements (`source="auto"`, capped at `_MAX_CATCH_UP = 2000` in `backend/app/services/renewal.py`) write ledger rows atomically alongside advancing `next_billing_date` and clearing `acknowledged_billing_date`. Direct edits to `next_billing_date` in the subscription form are treated as corrections and do not write ledger entries; legacy subscriptions are not backfilled.
2. **WYSIWYG Explicit `next_billing_date` Semantics**:
   - `SubscriptionCreate` and `SubscriptionUpdate` (`backend/app/schemas/subscription.py`) expose optional `next_billing_date` (`SubscriptionUpdate` rejects explicit `null`).
   - `create_subscription` (`backend/app/routers/subscriptions.py`) honors an explicit `next_billing_date` when provided and falls back to `_align_to_future(_compute_next_billing_date(...))` when omitted for backward compatibility.
   - `update_subscription` no longer recomputes `next_billing_date` implicitly when `start_date` or cycle fields are sent; changing `next_billing_date` clears stale `acknowledged_billing_date`.
   - `SubscriptionForm` auto-prefills `next_billing_date` on create (until manually edited) and preserves the stored date on edit alongside an explicit "Recalculate" button powered by `computeDefaultNextBillingDate` (`frontend/src/lib/renewal.ts`).
3. **Renewal & Ledger REST API (`backend/app/routers/renewals.py`, mounted in `backend/app/main.py`)**:
   - `POST /api/v1/subscriptions/{id}/renew`: active subscriptions only (HTTP 400 for `trial` / `cancelled`); supports `mode` in `cycle` | `duration` (`period_count` + `period_unit`) | `date` (`target_date`), and `anchor` in `billing_date` | `today`. Computes `new_billing_date` via single-sourced `advance_next_billing_date`, inserts a `manual` `RenewalRecord`, updates `next_billing_date`, and clears `acknowledged_billing_date`.
   - `GET /api/v1/subscriptions/{id}/renewals`: returns records ordered by `paid_at DESC, id DESC`, FX-converted amounts and cumulative `total_spent` in the user's `base_currency`, and per-record `can_revert_billing_date` eligibility determined by `max(id)` application order.
   - `PATCH /api/v1/subscriptions/{id}/renewals/{record_id}`: edits ledger metadata (`paid_at`, `amount`, `currency`, `payment_method_id`, `notes`) without mutating `subscription.next_billing_date`.
   - `DELETE /api/v1/subscriptions/{id}/renewals/{record_id}?revert_billing_date=false`: deletes the record; when `revert_billing_date=true`, atomically restores `sub.next_billing_date = record.previous_billing_date` and clears `acknowledged_billing_date` only if the record is the latest applied transition (`max(id)`) and `sub.next_billing_date == record.new_billing_date` (otherwise returns HTTP 409).
4. **Coexistence with Acknowledge, Statistics, and Calendar**:
   - `acknowledge` remains available to silence upcoming auto-renew reminders without moving dates or writing ledger rows.
   - [The Statistics module redesign](2026-12-06-statistics-module-redesign.md) amortization and future cashflow contracts and [the Calendar enhancement](2026-12-07-calendar-enhancement.md) future-only projection semantics remain intact and automatically align to updated `next_billing_date` anchors; `renewal_records` evolves their prior no-ledger baseline and provides the durable data foundation for any future historical-spend view.
5. **Frontend Workflows & Modal Coordination**:
   - `frontend/src/components/RenewSubscriptionDialog.tsx` implements a standalone `z-40` dialog (`sm:max-w-lg`) with `cycle` / `duration` / `date` mode switching, expired-anchor toggling (defaults to `today` when expired, `billing_date` when upcoming), live `previous → new` date preview via `frontend/src/lib/renewal.ts` (reusing `advanceBillingDate` from `frontend/src/lib/calendar.ts`), and payment metadata fields.
   - `frontend/src/components/SubscriptionForm.tsx` renders a dual-tab header (`Settings` / `Renewal History`) in edit mode hosting `frontend/src/components/RenewalHistoryTab.tsx` (cumulative spend summary, `default / loading / empty / error / edge` states, inline record editing, and inline delete-with-rollback confirmation — zero nested `z-40` dialogs; in-place mutations preserve the active tab without resetting to `Settings`).
   - "Renew" actions are wired into `SubscriptionsPage`, `SubscriptionCard`, `DashboardPage` (`ActionQueueBand`, `UpcomingScheduleCard`), and `CalendarPage` (`DayDetailSheet`) using mutually exclusive `z-40` Sheet/Dialog handoffs.

## Alternatives considered

- **Lightweight `next_billing_date`-only model without a `renewal_records` ledger**: Smaller schema footprint, but cannot track actual ad-hoc payment amounts (e.g., promotional 2-month early extension prices) or provide an auditable renewal timeline.
- **Record only manual renewals (skip `process_renewals()` auto-renewals)**: Slightly simpler scheduler code, but leaves auto-renewing subscriptions with perpetually empty renewal histories.
- **Auto-insert an initial renewal record on subscription creation**: Creates misleading history gaps when users add subscriptions that started years ago, and diverges from pre-existing subscriptions.
- **Edit-form-only `next_billing_date` without a quick Renew dialog**: Forces manual date arithmetic for every +2 month or +1 cycle early renewal.
- **Add a `next_billing_date_overridden` boolean lock column**: Adds schema complexity and opaque conditional recomputation behavior compared to WYSIWYG form ownership.
- **Replace Acknowledge with Renew**: Breaks the auto-renew reminder workflow where users want to dismiss an upcoming reminder without prematurely shifting the billing date or recording an unbilled payment.
- **Integrate historical actual-spend charts into Statistics and Calendar in the same delivery**: Doubles scope and renders empty historical charts until users accumulate ledger entries; deferred to a dedicated follow-up while preserving existing Statistics/Calendar contracts.
- **Separate Renewal History drawer instead of dual tabs inside `SubscriptionForm`**: Adds extra row actions and prevents Dashboard/Calendar row clicks from directly inspecting renewal history.

## Consequences

- **Verified backend, frontend, migration, contrast, and E2E baseline**:
  - Alembic migration `c3e8f1a4b2d9` (`add_renewal_records_table`) passes fresh SQLite `upgrade head → downgrade -1 → upgrade head` cleanly with a single head.
  - Backend test suite passes (`47` tests across `test_contracts.py`, `test_statistics.py`, and `test_renewals.py`).
  - Frontend pure logic tests pass (`18` tests across `renewal.test.ts`, `calendar.test.ts`, and `dashboard.test.ts`), `eslint .` passes with 0 errors/warnings, `tsc -b && vite build` succeeds (`2754` modules), all `476` i18n keys match symmetrically across `zh-CN.json` and `en.json`, static checks confirm zero raw hex colors and zero `transition-all` in new components, all 16 Light/Dark contrast pairs pass `check_contrast.py` (`>= 5.47:1`), and headless Playwright E2E + visual audit across desktop (`1440px`) and mobile (`400px`) in Light & Dark modes verifies the full early +2 month renewal, note-edit preservation, inline edit, atomic rollback delete, Dashboard/Calendar rendering, 0 console/page errors, 0 broken images, and 0 horizontal overflow.
- **Partial evolution of prior no-ledger ADRs**: [Statistics Module Redesign](2026-12-06-statistics-module-redesign.md) and [Calendar Enhancement](2026-12-07-calendar-enhancement.md) remain active in `implemented/` with cross-links; future historical spend charts or past-payment calendar overlays can read directly from `renewal_records` without revisiting subscription schema design.
- **Date-math parity boundary**: `frontend/src/lib/renewal.ts` reuses `advanceBillingDate` (`frontend/src/lib/calendar.ts`) to stay in lockstep with backend `advance_next_billing_date` (`backend/app/services/renewal.py`); any future change to cycle stepping must continue to update both sides together.
- **Rollback order invariant**: Rollback eligibility on record deletion uses `max(id)` (transition application order) rather than `paid_at`, so backdating a payment date never allows rolling back an earlier billing-date transition out of sequence.
