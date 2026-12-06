# ADR: Twilight Indigo Design System

Status: implemented

## Problem

SubPilot's frontend relied on default shadcn/ui (`base-nova`) styling with a generic bright electric blue primary hue (`oklch(0.488 0.243 264.376)`), identical pure-white canvas and card lightness (`L=1`), a crowded top navigation bar (leaving `--sidebar-*` tokens unused), a 3-equal-card Dashboard that duplicated Yearly Spend, a 663-line centered modal subscription form, `10px` calendar labels, and a left-hugging Settings page that left over half of desktop viewports blank. It also lacked a documented design system (`DESIGN.md`), used `transition-all` in core primitives, and omitted explicit error states (causing failed fetches to render "All Clear" on Dashboard or `null` in Settings).

## Decision

SubPilot adopts a **Twilight Indigo** design system across all 7 frontend views (`Dashboard`, `Subscriptions`, `Calendar`, `Statistics`, `Settings`, `Login`, `Register`), defined in `frontend/src/index.css` via Tailwind v4 `@theme inline`, documented in `frontend/DESIGN.md`, and applied across Light and Dark modes with zero added font or UI dependencies.

### Visual Direction

- **Visual thesis**: Cool fog-slate canvas (`#f6f7fb`) holding crisp white cards (`#ffffff`) in light mode, paired with deep twilight obsidian (`#111218`) and stepped raised surfaces (`#1a1c26`) with `1px` hairline borders in dark mode; twilight indigo owns brand and primary action, warm amber marks upcoming renewal windows, emerald marks all-clear/acknowledged states, and crimson rose is reserved strictly for danger and errors.
- **Content plan**: Operational screens open with renewal status and core monthly spend (no marketing hero); tabular numerals (`tabular-nums`) align all monetary and date figures, and asymmetric layouts eliminate equal-weight 3-card rows and half-empty Settings pages.
- **Interaction thesis**: Explicit `transform`/`opacity` and property-scoped transitions (`150–250ms`), zero `transition: all`, full `prefers-reduced-motion` support, persistent keyboard shortcuts (`N`, `g+d/s/c/t/e`, `?`), and undoable renewal acknowledgements.

### Color System (Programmatically Derived 9-Step Ramps)

Derived via `.agents/skills/mm-ui/scripts/generate_ramp.py` and verified with `.agents/skills/mm-ui/scripts/check_contrast.py` (all body text pairs `>= 5.22:1`, exceeding WCAG AA `4.5:1`):

- **Cool Fog-Slate Neutral (`neutral`)**: `100 #f6f7fb`, `200 #e2e4ef`, `300 #c7cbdc`, `400 #969bb5`, `500 #767b96`, `600 #5f637a`, `700 #424559`, `800 #262938`, `900 #14151f` (plus dark canvas `950 #111218`, dark raised `#1a1c26`, dark sidebar `#151720`, light sidebar `#f0f1f7`). Pure `#000` is forbidden.
- **Primary (`primary`, Twilight Indigo)**: Light `#4338ca` (`#ffffff` fg, `7.90:1`; hover `#372eb0`, `9.63:1`; subtle `#f0eefc`); dark `#818cf8` (`#111218` fg, `6.27:1`; hover `#9a8fe7`; subtle `#1f2140`).
- **Pending / Warning (`amber`)**: Light `#87450a` on `#fefbeb` (`7.00:1`); dark `#f4cc6f` on `#271e12` (`10.71:1`).
- **Success (`emerald`)**: Light `#0f603e` on `#edfdfa` (`7.25:1`); dark `#5ae6c2` on `#132922` (`9.89:1`).
- **Destructive (`crimson rose`)**: Light `#ba252f` on `#fdedf1` (`5.47:1`); dark `#ed91a0` on `#2d171c` (`7.32:1`).
- **Auth Brand Panel**: Midnight indigo `#1e1b4b` with white `#ffffff` heading (`15.99:1`) and same-hue lavender tints `#d5d2ff` / `#bdb8f7` (`11.03:1` / `8.65:1`).
- **Charts (`--chart-1` .. `--chart-7`)**: `--chart-1` inherits twilight indigo; `2..7` use balanced sky, amber, emerald, pink, violet, and slate hues stepped for both light and dark surfaces; donut `<Sector>` strokes bind to `var(--card)`.

### Typography, Scale, Shell & Component Contracts

- **Fonts**: Retains local `@fontsource-variable/geist` with CJK system sans fallback (`'PingFang SC', 'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif`) and `tabular-nums` for figures/dates; zero external CDN requests and zero added font packages.
- **Scale & Radii**: Fixed type scale `12 / 14 / 16 / 18 / 20 / 24 / 30 / 36px` (no `< 12px` UI text and no `< 400` weights); two active radii (`8px` controls/rows, `12px` cards/panels); control heights `32 / 36 / 44px`; z-index layers `0 / 10 / 20 / 30 / 40 / 50`.
- **Shell & Bounded Main**: Fixed `232px` desktop left sidebar (`>= 1024px`) collapsing to a top bar + left `Sheet` drawer (`frontend/src/components/ui/sheet.tsx`) on `< 1024px`. Fluid main area with explicit `max-width`: `max-w-6xl` for Dashboard/Subscriptions/Calendar/Statistics, `max-w-4xl` for two-column Settings (`210px` label column + fluid card column), `max-w-sm` for auth forms (`AuthShell.tsx`), `max-w-prose` for prose.
- **Form Container & Table Density**: `SubscriptionForm` renders inside a right-side slide-over `Sheet` built on `@base-ui/react/dialog` (with `Select` portals at `z-50` above `Sheet` at `z-40`) organized into 4 titled sections. `SubscriptionsPage` merges related fields into 6 scannable ledger columns (Name, Price/Cycle, Category/Payment Method, Status, Next Billing/Auto-renew, Actions) alongside client-side instant search.
- **Action Pyramid & States**: Maximum 1 solid primary button per screen; sidebar quick-add uses outline weight. Shared `EmptyState` and `ErrorBanner` (`frontend/src/components/StateViews.tsx`) cover `default / empty / loading / error / edge` explicitly across all operational pages, distinguishing empty-data from filtered-empty and never misreporting API failures as "All Clear".
- **Brand Mark**: The radar `Logo` (`default` and `inverted` variants) is unified across `AppLayout`, `LoginPage`, `RegisterPage`, and `frontend/public/favicon.svg` (`#4338ca`).

## Alternatives considered

- **Warm Editorial Ledger (warm stone paper `#f5f3ef` + deep pine `#1a5f45`)**: Implemented first and reviewed live in preview, then replaced at user request because the earthy warm-beige and dark-green mood felt less crisp than desired.
- **Monochrome Ink (`#18181b` primary on cool light grey)**: Ultra-minimal, but lacked the distinct brand identity and jewel-toned dark-mode clarity of Twilight Indigo.
- **Nordic Cobalt (`#1e40af`) & Coastal Slate (`#0e5a6d`)**: Clean financial alternatives presented side-by-side in palette review; user selected Twilight Indigo for its crisp, transparent light/dark balance.
- **Refined Top Navigation + Single-Column Flow**: Smaller migration surface, but left persistent desktop space unbalanced (especially Settings) and failed to cleanly separate navigation, utilities, and primary page actions.
- **100dvh Split-Pane Master-Detail Workbench**: Fast for high-frequency editing, but required heavy interaction-model rewrites and dual desktop/mobile state maintenance.
- **Adding a Local Serif Display Font (`@fontsource` Newsreader)**: Stronger English editorial flair, but fell back to system Songti for Chinese headings and added bundle weight.
- **Pure Visual Reskin Without Structural/State Fixes**: Failed to resolve the duplicate Yearly Spend card, left-hugging Settings whitespace, cramped 663-line modal form, and missing API error states.

## Consequences

- **Unified token authority**: All Light and Dark surfaces, borders, charts, and semantic statuses resolve through CSS custom properties in `frontend/src/index.css` and `frontend/DESIGN.md`; future components must consume semantic tokens rather than raw colors or shadows in dark mode.
- **Verified contrast & rendering baseline**: All 32 Light/Dark semantic and auth-panel pairs pass `check_contrast.py` (`>= 5.22:1`), `eslint` passes with 0 errors and 0 warnings, `tsc -b && vite build` succeeds cleanly, and Playwright inspection across all 7 routes (`default`, `empty`, `error`, open `Sheet` drawer, Light & Dark, `1440px` & `400px`) verifies zero errors, zero broken images, and zero horizontal overflow.
- **Portal stacking stays on scale**: Keeping `Sheet` at `z-40` and `@base-ui/react` `Select` / `Popover` / `DropdownMenu` portals + `Toaster` at `z-50` avoids clipping inside the slide-over form without arbitrary `z-[9999]` overrides.
- **No backend coupling**: Client-side subscription search filters the currently loaded list; if future pagination is introduced on `/api/v1/subscriptions`, search should move server-side.
