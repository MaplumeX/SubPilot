# SubPilot Design System (`DESIGN.md`)

> Authoritative design reference for the SubPilot frontend (`frontend/`). Governs visual tokens, layout rules, and component contracts. See `ADR 2026-12-06-twilight-indigo-design-system`.

## 1. Product & Brand Context

- **Product & Audience**: SubPilot is a self-hosted personal recurring-expense & renewal pilot (zh-CN / en bilingual). Users check it briefly to stay calm about upcoming renewals and understand monthly/yearly cashflow.
- **Voice & Tone**: Calm, reliable, clear. Never alarmist, never marketing-heavy.
  - Primary CTA: `添加订阅` / `Add Subscription`
  - Empty state: `暂无订阅` + `添加第一笔订阅，开始跟踪续费。`
  - Error state: `加载数据失败，请重试。` + `重试`
- **Aesthetic Direction (Twilight Indigo)**:
  - **Visual thesis**: Cool fog-slate canvas (`#f6f7fb`) holding crisp white cards (`#ffffff`) in light mode; deep twilight obsidian (`#111218`) holding stepped raised surfaces (`#1a1c26`) with `1px` borders in dark mode. Deep twilight indigo (`#4338ca` / dark `#818cf8`) owns brand & primary actions, warm amber highlights renewal windows, emerald marks all-clear/acknowledged states, and crimson rose is reserved strictly for danger/errors.
  - **Content plan**: Operational screens open with renewal status and primary spend — no marketing hero. All monetary amounts, counts, and dates use `tabular-nums`.
  - **Interaction thesis**: Restraint-first `transform` & `opacity` transitions (`150–250ms`), keyboard shortcuts (`N`, `g+d/s/c/t/e`, `?`), undoable acknowledgement toasts, full `prefers-reduced-motion` compliance.
- **What NOT to do**:
  - Never use `#000000` pure black or raw un-tokenized hex colors in components.
  - Never use `transition-all` or animate layout properties (`width`, `height`, `top`, `left`, `margin`, `padding`).
  - Never place single-sided `border-left` accent strips on rounded cards, list items, nav items, or alerts.
  - Never build 3-equal-weight shadow KPI card rows or repeat the same metric across adjacent cards.
  - Never use `< 400` font weight or `< 12px` UI text.
  - Never show "All Clear" or return `null` silently when an API request fails.

## 2. Tokens & Cross-Component Conventions

### Color Ramps & Semantic Mapping

All body text/background pairs verified `>= 5.22:1` WCAG AA via `.agents/skills/mm-ui/scripts/check_contrast.py`.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--background` | `#f6f7fb` | `#111218` | Page canvas (~70% budget) |
| `--card` | `#ffffff` | `#1a1c26` | Raised cards |
| `--sidebar` | `#f0f1f7` | `#151720` | Fixed desktop navigation rail |
| `--foreground` | `#14151f` | `#f1f2f8` | Primary text & figures |
| `--text-secondary` | `#424559` | `#bfc3d9` | Secondary body & labels |
| `--muted-foreground` | `#5f637a` | `#969bb5` | Supporting hints & metadata |
| `--primary` / `--primary-foreground` | `#4338ca` / `#ffffff` | `#818cf8` / `#111218` | Single primary action per screen, brand radar |
| `--pending` / `--pending-surface` | `#87450a` / `#fefbeb` | `#f4cc6f` / `#271e12` | Upcoming renewal window & trial status |
| `--success` / `--success-surface` | `#0f603e` / `#edfdfa` | `#5ae6c2` / `#132922` | All-clear & acknowledged status |
| `--destructive` / `--destructive-surface` | `#ba252f` / `#fdedf1` | `#ed91a0` / `#2d171c` | Destructive confirmation & error alerts |
| `--border` / `--border-strong` | `#e2e4ef` / `#c7cbdc` | `#2b2e3d` / `#3e4257` | Hairline separators & stronger interactive edges |

### Typography, Spacing, Radii, Elevation & Layout

- **Fonts**: `'Geist Variable', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif`.
- **Scale**: `12 / 14 / 16 / 18 / 20 / 24 / 30 / 36px`; weights `400/500` normal, `600/700` emphasis. Headings `leading-tight tracking-[-0.02em]`; CJK-friendly body `leading-relaxed` (`1.6–1.65`).
- **Active radii (2 tiers)**: `8px` (`rounded-lg`) for inputs, buttons, rows, and nav items; `12px` (`rounded-xl`) for cards, dialogs, and panels (`rounded-md` `6px` for compact status badges, `rounded-full` for avatar dots / today marker only).
- **Control heights**: `sm = 32px (h-8)`, `default = 36px (h-9)`, `lg = 44px (h-11)`.
- **Elevation**: Light uses surface step (`#f6f7fb` → `#ffffff`) + `1px --border`, reserving `.shadow-ledger-{sm,md,lg}` for hover/popovers/drawers. Dark uses zero shadows — stepped surface lightness + `1px` border only.
- **Z-index layers**: `0` base, `10` sticky headers, `20` inline menus, `30` backdrop scrim, `40` dialog/sheet panels, `50` select/popover/dropdown portals & toasts.
- **Shell & Bounds**: Desktop (`>= 1024px`) fixed `232px` left sidebar + fluid bounded main (`max-w-6xl` for Dashboard/Subscriptions/Calendar/Statistics, `max-w-4xl` for Settings two-column sections, `max-w-sm` for Auth forms, `max-w-prose` for long prose). Mobile (`< 1024px`) collapses to top header bar + left `Sheet` navigation drawer.

## 3. Component Index & State Matrix

| Component | Path | Variants / Notes | States |
|---|---|---|---|
| `Button` | `src/components/ui/button.tsx` | `default`, `outline`, `secondary`, `ghost`, `destructive`, `link`; `sm/default/lg/icon*` | default, hover, focus-visible, active, disabled |
| `Card` | `src/components/ui/card.tsx` | `default`, `sm`; raised surface + `1px` border | default, hover (opt-in) |
| `Badge` | `src/components/ui/badge.tsx` | `default`, `secondary`, `pending`, `success`, `warning`, `destructive`, `outline` | semantic tinted surface + 1px border |
| `Input` / `Textarea` / `Select` | `src/components/ui/{input,textarea,select}.tsx` | `h-9` default (`h-8` sm), inset field bg | default, focus-visible, disabled, aria-invalid |
| `Table` | `src/components/ui/table.tsx` | 6-column ledger layout, right-aligned numbers | default, hover, sortable |
| `Dialog` / `Sheet` | `src/components/ui/{dialog,sheet}.tsx` | `@base-ui/react/dialog`; `Sheet` supports `side="right" \| "left"` | open, closed, Escape close, sticky header/footer |
| `Toaster` | `src/components/ui/toaster.tsx` | Bottom-center status toast with optional Undo action | success, destructive |
| `EmptyState` / `ErrorBanner` | `src/components/StateViews.tsx` | Standardized empty/error presentation with retry or CTA | empty, filtered-empty, error |
| `Logo` | `src/components/Logo.tsx` | `default` (indigo badge), `inverted` (light mark on midnight indigo cover) | static brand mark |
| `AppLayout` | `src/components/AppLayout.tsx` | `232px` desktop sidebar + mobile `Sheet` nav + shortcuts modal | active nav, mobile open/closed |
| `AuthShell` | `src/components/AuthShell.tsx` | Shared split-screen frame for Login & Register | desktop split, mobile stacked |
| `Dashboard` modules | `src/components/dashboard/{ActionQueueBand,OverviewBand,UpcomingScheduleCard,SpendPulseColumn}.tsx` | Aligned 7:5 command center (`max-w-6xl`): unified `active`+`trial` queue, spend/portfolio/auto-manual overview, 30-day full schedule with inline acknowledge/renew & `SubscriptionForm` edit drawer, 6M cashflow mini-bar & Top 4 category drill-downs | default, refreshing, empty, zero-active-only-trial, no-30d-charges, loading, error |
| `Statistics` modules | `src/components/statistics/{FilterBar,SummaryBand,CashflowChart,DimensionBreakdown,SpendingRanking}.tsx` | 7:5 summary ledger, 6/12M total & 6+1 stacked cashflow, 4-dim cross-filter donut, ranked spend ledger (`max-w-6xl`) | default, refreshing, empty, filtered-empty, loading, error |
| `RenewSubscriptionDialog` | `src/components/RenewSubscriptionDialog.tsx` | Standalone `z-40` Dialog (`sm:max-w-lg`) for cycle / custom duration / explicit date renewal with expired-anchor toggle, live `previous → new` date preview, and payment metadata | default, expired-anchor, target-not-later warning, submitting, error |
| `RenewalHistoryTab` | `src/components/RenewalHistoryTab.tsx` | Hosted inside edit-mode `SubscriptionForm` dual-tab Sheet; cumulative spend summary, source badges, inline edit, and inline delete-with-rollback confirmation (zero nested dialogs) | default, loading, empty, error, inline-edit, inline-delete-rollback |
| `SubscriptionCard` | `src/components/SubscriptionCard.tsx` | Ledger-ticket card for Subscriptions grid (`xl:grid-cols-3`): clickable card-wide edit trigger, 40px framed logo, notable-state-only badge + `···` overflow menu, baseline-aligned price/conversion, and quiet schedule strip with single contextual action | active, due-soon, acknowledged, trial, cancelled, multi-currency, long-name |
