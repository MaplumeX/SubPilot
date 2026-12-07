# ADR: Statistics Module Redesign

Status: implemented

## Problem

SubPilot's statistics view (`frontend/src/pages/StatisticsPage.tsx`) and backend stats endpoint (`backend/app/routers/subscriptions.py`) under-utilized existing subscription data and coupled analytics with Dashboard reminders:

- Existing fields (`payment_method`, `currency`, `cycle_unit / cycle_count`, `auto_renew`, `status` including `trial` and `cancelled`) were ignored by the statistics page, while already-computed metrics (`avg_monthly`, `top3_percentage`, full `monthly_prices`) were never rendered.
- Users could not slice spend by payment method, currency, or billing cadence, inspect what drives cashflow spikes, switch amortization perspectives (daily/monthly/yearly), or cross-filter charts.
- `get_stats()` in `backend/app/routers/subscriptions.py` mixed Dashboard's `due_soon` reminder window with analytics aggregation, triggered N+1 queries (missing `joinedload` and FX rate caching), and hardcoded English `"Uncategorized"` in `by_category`.
- `StatisticsPage.tsx` was a monolithic 511-line file with no URL-synced filtering and no filtered-empty state.

## Decision

The statistics module is an interactive multi-dimensional analytics workbench built on the existing subscription data model (zero new database tables or migrations) and constrained by [Twilight Indigo Design System](../design/2026-12-06-twilight-indigo-design-system.md):

1. **Dedicated Backend Statistics Domain (`GET /api/v1/statistics`)**:
   - Analytics logic lives in `backend/app/services/statistics.py`, Pydantic models in `backend/app/schemas/statistics.py`, and routes in `backend/app/routers/statistics.py` mounted in `backend/app/main.py`.
   - `/api/v1/subscriptions/stats` and `/api/v1/subscriptions/forecast` remain contract-compatible for Dashboard while sharing `normalize_to_monthly` / `converted_price` and using `joinedload(Subscription.category)` plus a per-request FX `rate_cache` to eliminate N+1 overhead.
   - `backend/app/services/forecast.py` exposes an optional `include_statuses` parameter (defaulting to `{active}`) and enriched charge metadata so billing-date projection stays single-sourced.
   - `GET /api/v1/statistics` accepts validated server-side filter parameters (`category_id`, `uncategorized`, `payment_method_id`, `currency`, `billing_cycle` in `daily|weekly|monthly|quarterly|yearly|custom`, `include_trial`, `auto_renew`, and `forecast_months` validated as `6` or `12`, returning HTTP 422 on invalid combinations/values).
   - Uncategorized subscriptions return `id: null, key: "uncategorized", label: null` so the frontend localizes `"Uncategorized"` / `"未分类"` via i18n instead of relying on hardcoded English strings.
2. **Explicit Status & Renewal Semantics**:
   - Default scope counts `active` subscriptions only, keeping unfiltered `total_monthly`, `total_yearly`, and `next_30_days_total` strictly aligned with Dashboard totals.
   - Enabling `include_trial=true` incorporates `trial` subscriptions into amortization, breakdowns, ranking, and projected cashflow (highlighted with `pending` badges in UI).
   - `cancelled` subscriptions never enter active spend, and are reported in account-wide `portfolio` metrics (`cancelled_count`, `cancelled_monthly_saved`) alongside `trial_count` and `trial_monthly_potential`.
   - `auto_renew=false` active subscriptions are included in amortization (split against `auto_renew=true` in `SummaryBand`) while future cashflow keeps single-charge `next_billing_date` semantics without rolling forward.
3. **Interactive Frontend Workbench (`max-w-6xl`, Twilight Indigo + Recharts)**:
   - `frontend/src/pages/StatisticsPage.tsx` composes modular components under `frontend/src/components/statistics/` (`helpers.ts`, `FilterBar.tsx`, `SummaryBand.tsx`, `CashflowChart.tsx`, `DimensionBreakdown.tsx`, `SpendingRanking.tsx`) backed by `frontend/src/api/statistics.ts`.
   - Page flow follows a top-to-bottom rhythm: `FilterBar` (daily/monthly/yearly amortization toggle, `include_trial` switch, on-demand removable filter chips) → asymmetric 7:5 `SummaryBand` (primary amortized spend + interactive auto/manual renewal split; portfolio health with active count, average spend, top-3 concentration, clickable peak month, and trial/cancelled indicators) → full-width `CashflowChart` (6M/12M window toggle, Total vs Stacked-by-Category mode capped at up to 7 series—Top 6 categories + `"other"` when > 7—matching `--chart-1..7`, interactive month charge ledger) → two-column `DimensionBreakdown` (Category / Payment Method / Currency / Billing Cycle tabs with click-to-cross-filter) and `SpendingRanking` (monthly amortized vs single-charge sort toggle, default top 5 with expand/collapse).
   - Filters and view options sync bidirectionally with URL query parameters via `useSearchParams`. Rapid filter switches cancel stale requests via `AbortController` + monotonic request ID and keep previous data visible with an inline refreshing state instead of flashing full-page skeletons.
   - `StatisticsPage` distinguishes account `empty` (hiding unused controls and offering in-place subscription creation via `AppLayout`'s `onAddSubscription`), `filtered-empty` (offering one-click filter reset), `loading`, `error`, and `default` states.

## Alternatives considered

- **Introduce a historical billing ledger table (`payment_history`) for past 12-month trends**: Rejected because SubPilot is a lightweight renewal pilot rather than a full bookkeeping app, adding a new table requires migrations and ongoing consistency maintenance, and backfilling history from `start_date` distorts past prices and status changes.
- **Extend `/api/v1/subscriptions/stats` and `/forecast` in place**: Rejected because analytics filters and multi-dimensional payloads would bloat `subscriptions.py` and couple Dashboard's reminder queries with statistics exploration.
- **Client-side JS recomputation of filters and forecasts**: Rejected because re-implementing `relativedelta` month-end alignment and cycle catch-up rules in TypeScript duplicates `forecast.py` and risks drift between Dashboard and Statistics.
- **Compact side-by-side 7:5 layout (charts left, ranking right) with persistent filter dropdown bar**: Rejected because squeezing 12 monthly bars into 7 columns crowds X-axis labels at `1024–1280px` and adds constant chrome above the fold.
- **Include `trial` in default spend without a toggle**: Rejected because Statistics monthly spend would silently disagree with Dashboard totals.
- **Adopt ECharts or a new charting library**: Rejected because Recharts 3.8 already handles stacked bars, donuts, and active slice highlighting with zero extra bundle size or dark-mode token duplication.
- **Include monthly/yearly budget caps and CSV export in this delivery**: Deferred out of scope to avoid expanding into `User` schema and Settings UI changes; can be layered cleanly later.

## Consequences

- **Verified parity & contract coverage**: `backend/tests/test_statistics.py` and `backend/tests/test_contracts.py` (34 unit and FastAPI `TestClient` tests) verify exact parity between unfiltered `/api/v1/statistics` and legacy `/api/v1/subscriptions/{stats,forecast}`, per-user isolation, 422 query validation, 6+1 category stack capping, and all status/filter combinations.
- **Verified frontend build, i18n, and visual baseline**: All 76 `statistics.*` keys match symmetrically across `zh-CN.json` and `en.json`; `eslint` passes with 0 errors/warnings; `tsc -b && vite build` succeeds; static checks confirm zero raw hex colors, zero `transition-all`, and zero rounded-card `border-l-*` strips; Playwright inspection across `1440px` and `400px` in Light and Dark modes verifies `default`, stacked/cross-filtered, `filtered-empty`, `empty`, and `error` states with zero console errors and zero horizontal overflow (using `250ms` chart animation duration for crisp dimension switches).
- **Stacked chart cap remains coupled to the 7-color ramp**: Keeping stacked series at `<= 7` (`_TOP_STACK_CATEGORIES = 6` + `"other"` when > 7) ensures every series maps cleanly to `--chart-1..7`; increasing the cap requires extending the design system chart tokens first.
- **No historical spend tracking**: Because no billing ledger table was added in this delivery, Statistics retains amortized-rate and future-cashflow semantics; [the early renewal and ledger decision](2026-12-07-early-renewal-and-ledger.md) subsequently introduced `renewal_records` at the subscription level as the foundation for any future historical spend trend view.
