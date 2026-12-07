# Changelog

All notable changes to SubPilot are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.8] - 2026-12-07

### Added

- **subscriptions:** Early renewal workflow — renew a subscription ahead of its billing date via a new `RenewSubscriptionDialog` and a dedicated renew endpoint, honoring explicit next-billing-date values.
- **subscriptions:** Renewal ledger backed by a new `renewal_records` table (Alembic migration) that persists manual and auto renewals with payment-method snapshots, exposed through renew, history, edit, and revert-billing-date endpoints plus a **Renewal History** tab in the subscription form.

### Changed

- **subscriptions:** Stop recomputing `next_billing_date` implicitly on renewal so explicit edits are preserved.
- **i18n:** Replace amortized/cashflow jargon with clearer spend and charge terms across English and Chinese dashboard and statistics copy.

## [1.1.7] - 2026-12-07

### Added

- **statistics:** Multi-dimensional analytics workbench with server-side filters (category, payment method, currency, billing cycle, trial, auto-renew, forecast window), filter bar, summary band, cashflow chart, dimension breakdown, and spending ranking backed by a new `/api/v1/statistics` endpoint.
- **calendar:** Projected cashflow view that projects recurring billing cycles for any month, with monthly summary, status/category/payment filters, Month/Agenda toggle, day-detail sheet (reminders, acknowledgement, edit handoff), and RFC 5545 `.ics` export of filtered 12-month events.
- **dashboard:** Rebuilt overview as a renewal command center — unified action queue for active and trial renewals, 30-day schedule, spend pulse, and category drill-downs.

### Changed

- **ui:** Adopt the twilight indigo design system — documented semantic tokens and contrast-checked ramps replace the default shadcn palette, plus a fixed desktop sidebar, mobile sheet navigation, auth shell, and shared state views across all screens.
- **dashboard:** Support inline editing and acknowledgement with silent refresh; sort and eager-load `due_soon` statistics.
- **performance:** Extract shared amortization and FX helpers, add `joinedload` and rate caching to remove N+1 queries in analytics.

### Fixed

- **calendar:** Cover recurring-cycle projection logic with tests to keep projected dates and amounts consistent across months.

## [1.1.6] - 2026-09-01

### Changed

- **subscriptions:** Allow subscription price to be set to 0 for free subscriptions (negative prices still rejected); validation message updated accordingly.

## [1.1.5] - 2026-07-19

### Added

- **brand:** Radar/Pilot logo mark and favicon — replaces the default Vite lightning with a brand-aligned radar/sweep/hub symbol on brand blue, exposed via a reusable `Logo` component in the app header.

### Changed

- **subscriptions:** Persist list sort state (column + direction) to localStorage so the chosen sort survives reloads and navigation.

## [1.1.4] - 2026-07-18

### Added

- **ui:** Add semantic success/warning colors and a distinguishable six-hue chart palette so status states stop sharing the brand-blue token with renewal reminders.
- **subscriptions:** Acknowledge undo action (Dashboard + Subscriptions) backed by a new `POST /subscriptions/{id}/unacknowledge` endpoint.
- **shortcuts:** Global keyboard shortcuts (`N` = new subscription, `g` + letter = navigate, `?` = help dialog).
- **errors:** `toastError` helper maps network/403/404/500 to specific i18n messages.

### Changed

- **calendar:** Polish day-grid visual hierarchy — solid primary fill for today, due-soon event priority, responsive mobile grid density, and unified event-marker color language.

### Fixed

- **frontend:** Improve a11y (AAA touch targets, aria-labels, keyboard-accessible sort headers), responsive layout (mobile nav hamburger, calendar label sizing), and state consistency (skeleton loaders, inline confirm-dialog errors).
- **subscriptions:** Add `min-w-0` to card header wrapper so long subscription names truncate instead of pushing status badges out of the card.

## [1.1.3] - 2026-07-18

### Added

- **subscriptions:** Show next renewal date in the subscription management UI.
- **subscriptions:** Add WebP support to logo upload and cache.

### Fixed

- **subscriptions:** Use 'Uncategorized' instead of None key in stats `by_category` to avoid Pydantic ValidationError.

## [1.1.2] - 2026-07-16

### Fixed

- **deploy:** Persist `/app/static/logos` via a named Docker volume so user-uploaded / cached subscription logos survive image updates and container recreation.
- **subscriptions:** Prevent long subscription names from squeezing out the status badge in card view.
- **subscriptions:** Import missing `SubscriptionBrief` in stats router, fixing a runtime error in the stats endpoint.

## [1.1.1] - 2026-07-16

### Added

- **notifications:** Consolidate due reminders into a single summary message instead of one message per subscription.
- **docs:** Bilingual README (English + Simplified Chinese) and curl-based one-command deploy without cloning.

### Fixed

- **subscriptions:** Use locale-aware `Intl` currency formatting for original prices so currency symbols render correctly per locale.
- **subscriptions:** Store a single-cycle `converted_price` and add `monthly_prices` stats field, fixing converted-price display mismatch.
- **subscriptions:** Divide by `cycle_count` in monthly normalization for custom billing cycles.
- **subscriptions:** Align `next_billing_date` to a future date on create/update.
- **subscription-form:** Reset all form state when the dialog reopens, preventing residual data.

## [1.1.0] - 2026-07-13

### Changed

- **Breaking (deploy):** Single Docker image `ghcr.io/<owner>/subpilot` replaces dual `subpilot-backend` + `subpilot-frontend` images. Compose exposes host port **7743** (maps to Nginx on container port 80); uvicorn listens on loopback only. Old dual-image publish is discontinued — see README migration notes.

## [1.0.0] - 2026-07-10

### Added

- First public release of SubPilot
- Subscription management (CRUD, categories, payment methods, renewals, reminders)
- Dashboard, stats, cashflow forecast, multi-currency conversion
- Docker Compose deployment and automated GHCR / GitHub Release pipeline
