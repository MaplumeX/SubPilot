# ADR: Dashboard Renewal Command Center

Status: implemented

## Problem

After the Statistics and Calendar modules were upgraded to support trial awareness, cashflow projection, URL-synced cross-filtering, and slide-over editing, `DashboardPage` (`frontend/src/pages/DashboardPage.tsx`) remained a thin two-band summary ("Due Soon" banner + asymmetric 7:5 spend cards) with four operational blind spots:

- `trial` subscriptions were completely invisible on Dashboard: `get_stats()` (`backend/app/routers/subscriptions.py`) queried only `SubscriptionStatus.active`, causing expiring trials to show a green "All Clear" strip and accounts with only `trial` or `cancelled` subscriptions to misrender the first-time `EmptyState`.
- `dashboard.allClear` copy in `zh-CN.json` ("本月暂无到期") and `en.json` ("All clear this month") contradicted `allClearSubtitle`, which actually described the `reminderDays` window.
- `DashboardPage` fetched `GET /api/v1/subscriptions/forecast` solely for `next_30_days_total`, discarding the charge list and 12-month buckets so the lower viewport stayed blank and users had to navigate away to see what comprised the 30-day total or when annual renewal spikes occurred.
- Action items in `due_soon` supported only "Acknowledge", lacking in-place editing, payment-method/auto-renew context, foreign-currency converted hints, and deterministic date ordering (plus missing `joinedload` in `get_stats`).

## Decision

`DashboardPage` operates as a modular **Renewal Command Center** constrained by [the Twilight Indigo design system](../design/2026-12-06-twilight-indigo-design-system.md), reusing `GET /api/v1/subscriptions`, `GET /api/v1/statistics?forecast_months=6` (from [the Statistics module redesign](2026-12-06-statistics-module-redesign.md)), and shared cycle projection from [the Calendar enhancement](2026-12-07-calendar-enhancement.md) with zero database migrations and zero new API endpoints:

1. **Asymmetric 7:5 Command Center Layout (`max-w-6xl`)**:
   - **Band 1 — Unified Attention Queue (`ActionQueueBand.tsx`)**: Surfaces both unacknowledged `active` renewals and ending `trial` subscriptions falling within each subscription's `effectiveDaysFor(sub, reminderDays)` window, sorted ascending by billing date. `active` rows show payment method, auto/manual renewal tag, original + converted base-currency hint, inline undoable acknowledge, and click-to-edit; `trial` rows render a dashed amber border/badge and a "Review" action instead of acknowledge. When clear, renders the emerald reassurance strip with window-accurate copy (never rendered on API error).
   - **Band 2 — Spend & Portfolio Summary (`OverviewBand.tsx`, 7:5)**: Left `col-span-7` displays Monthly Spend hero, Yearly Spend, portfolio counts (`active`, plus clickable `trial` / `cancelled` pills when present), and a compact Auto vs Manual renewal split bar linking into `/statistics?auto=1|0`. Right `col-span-5` displays Next 30 Days Projected Spend (`statistics.summary.next_30_days_total`), active charge count + trial potential link, and quick links to `/calendar` and `/statistics`.
   - **Band 3 — 30-Day Schedule & Spend Pulse (aligned 7:5)**:
     - Left `col-span-7` (`UpcomingScheduleCard.tsx`): Projects the full 30-day charge timeline via `projectRangeEvents` (`frontend/src/lib/calendar.ts`) so the itemized ledger reconciles 1:1 with the 30-day total above. Defaults to 6 rows with expand/collapse, displays short date + weekday subline, explicit status badges (`acknowledged`, `dueSoon`, `trial`, `scheduled`), inline acknowledge for unacknowledged current-cycle active items, click-to-edit on every row, and a calm inline empty state with the earliest future charge date when no charges fall within 30 days.
     - Right `col-span-5` (`SpendPulseColumn.tsx`): Stacked pair of compact cards — a 6-month Recharts cashflow mini-bar chart highlighting the peak month (`--chart-3` vs `--chart-1`) with hover tooltip and click-through to `/statistics?months=6`, and a Top 4 Categories (+ `"other"`) horizontal share bar list where each concrete category links directly to `/statistics?cat=<id|uncategorized>`.
2. **In-Place Editing & Zero-Flicker State Sync**:
   - Clicking any row in `ActionQueueBand` or `UpcomingScheduleCard` opens the existing right-side `SubscriptionForm` `Sheet` drawer; saving refreshes subscriptions and statistics silently (`refreshing` indicator without flashing full-page skeletons).
   - Acknowledging or undoing updates local subscription state immediately so the item transitions cleanly between `ActionQueueBand` and `UpcomingScheduleCard` with zero loading flash.
   - True `EmptyState` renders only when `subscriptions.length === 0` (hiding the redundant header primary CTA to keep 1 solid primary action on screen); accounts with only `trial` or `cancelled` subscriptions render the full operational dashboard with `0` active spend.
3. **Pure Logic & Backward-Compatible Backend Cleanup**:
   - Pure Dashboard derivations (`buildActionQueue`, `buildUpcomingSchedule`, `buildTopCategories`, `findPeakForecastMonth`) live in `frontend/src/lib/dashboard.ts` with `node:test` unit coverage (`frontend/tests/dashboard.test.ts`).
   - `get_stats()` in `backend/app/routers/subscriptions.py` eager-loads `category` and `payment_method` and sorts `due_soon` ascending by `(next_billing_date, id)` for legacy endpoint compatibility.

## Alternatives considered

- **Minimal schedule-only enhancement without charts**: Lower code surface, but leaves users unable to spot spending concentration or upcoming annual-renewal spikes without leaving Dashboard.
- **Add monthly/yearly budget caps alongside Dashboard redesign**: Adds a financial control dimension, but requires a `User` schema migration and Settings UI expansion; deferred out of scope so Dashboard stays zero-migration.
- **Full-width 30-day schedule above a 6:6 pulse row**: Gives schedule rows extra horizontal room, but pushes Spend Pulse below the desktop fold into a 4-band stack.
- **Embed 30-day rows inside Band 2's right `col-span-5` card**: Reduces one row of cards, but crowds a narrow 5-column card with both hero metrics and multi-badge rows and breaks vertical balance with the left 7-column card.
- **Keep `trial` out of the top queue (banner link only) or enforce a wider `max(effectiveDaysFor, 7)` trial window**: Either adds an extra page jump before acting on expiring trials or introduces an implicit window mismatch against Settings and Calendar.
- **Deduplicate top-queue items out of the 30-day schedule**: Avoids visual repetition, but breaks 1:1 reconciliation between the itemized 30-day list and the "Next 30 days projection" total.
- **Introduce a dedicated `GET /api/v1/dashboard` endpoint**: Saves one concurrent HTTP call, but duplicates `statistics.py` and `calendar.ts` projection rules across a new backend contract.
- **Read-only dashboard rows & non-clickable pulse cards**: Simpler components, but forces unnecessary navigation to `/subscriptions` for edits and leaves `/statistics`'s existing URL filter parameters unused.

## Consequences

- **Verified backend, logic, i18n, and visual baseline**: Backend test suite passes (`35` tests across `test_statistics.py` and `test_contracts.py`); frontend pure logic tests pass (`12` tests across `dashboard.test.ts` and `calendar.test.ts`); all `63` `dashboard.*` keys match symmetrically across `zh-CN.json` and `en.json`; `eslint .` passes with 0 errors/warnings; `tsc -b && vite build` succeeds (`2751` modules); static token checks confirm 0 raw hex colors, 0 `transition-all`, and 0 rounded-card `border-l-*` strips; all 12 Light/Dark semantic pairs pass `check_contrast.py` (`>= 5.22:1`); and Playwright inspection across 8 scenarios (`1440px` and `400px`, Light & Dark, `default`, edit drawer open, `trial-only`, `empty`, and `error`) verifies 0 horizontal overflow, 0 broken images, and 0 unexpected console errors.
- **Server vs client date boundary**: `statistics.summary.next_30_days_total` uses server `date.today()` while `projectRangeEvents` uses browser local date; near UTC midnight across timezones, a charge on day +30 may appear on one side slightly before the other. Displaying both `statistics.summary.next_30_days_total` and the itemized active charge count keeps any timezone edge transparent without duplicating schedule endpoints on the server.
- **Single-source projection coupling**: Dashboard's 30-day schedule shares `projectRangeEvents` and `advanceBillingDate` with `CalendarPage` (`frontend/src/lib/calendar.ts`); any future change to server renewal stepping must continue to keep `calendar.ts` in parity.
- **No existing ADR superseded**: [Twilight Indigo Design System](../design/2026-12-06-twilight-indigo-design-system.md), [Statistics Module Redesign](2026-12-06-statistics-module-redesign.md), and [Calendar Enhancement](2026-12-07-calendar-enhancement.md) all retain active load-bearing boundaries and remain in `implemented/`.
