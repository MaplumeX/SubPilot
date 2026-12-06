"""Multi-dimensional statistics aggregation for SubPilot subscriptions.

Single source of truth for amortization, multi-dimensional breakdowns,
filtered cashflow stacking, and ranking metrics.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from datetime import date

from sqlalchemy.orm import Session, joinedload

from app.models.subscription import CycleUnit, Subscription, SubscriptionStatus
from app.schemas.statistics import (
    BillingCycleBucket,
    DimensionBreakdownItem,
    ForecastCategoryAmount,
    PeakMonthSummary,
    PortfolioOverview,
    RankingItem,
    StackCategoryMeta,
    StatisticsBreakdowns,
    StatisticsFilters,
    StatisticsForecast,
    StatisticsForecastItem,
    StatisticsForecastMonth,
    StatisticsOverview,
    StatisticsSummary,
    SubscriptionHighlight,
)
from app.services.exchange_rate import get_rate
from app.services.forecast import MonthlyBucket, build_forecast

# Keep stacked category series within the 7-color Twilight Indigo chart ramp (--chart-1..7).
# Exceeding 7 series repeats chart colors and muddies stacked bars.
# See ADR 2026-12-06-statistics-module-redesign.
_MAX_STACK_SERIES = 7
_TOP_STACK_CATEGORIES = 6
UNCATEGORIZED_KEY = "uncategorized"
OTHER_STACK_KEY = "other"


def converted_price(price: float, rate: float) -> float:
    """Single-cycle converted price: price * rate (no monthly normalization)."""
    return round(price * rate, 2)


def normalize_to_monthly(price: float, cycle_count: int, cycle_unit: CycleUnit) -> float:
    """Normalize a single-cycle price into its monthly amortized equivalent."""
    if cycle_unit == CycleUnit.day:
        return price / cycle_count * 365 / 12
    if cycle_unit == CycleUnit.week:
        return price / cycle_count * 52 / 12
    if cycle_unit == CycleUnit.month:
        return price / cycle_count
    if cycle_unit == CycleUnit.year:
        return price / cycle_count / 12
    return price


def classify_billing_cycle(cycle_count: int, cycle_unit: CycleUnit) -> BillingCycleBucket:
    """Map (cycle_count, cycle_unit) onto canonical user-facing billing cycle buckets."""
    if cycle_count == 1 and cycle_unit == CycleUnit.day:
        return BillingCycleBucket.daily
    if cycle_count == 1 and cycle_unit == CycleUnit.week:
        return BillingCycleBucket.weekly
    if cycle_count == 1 and cycle_unit == CycleUnit.month:
        return BillingCycleBucket.monthly
    if cycle_count == 3 and cycle_unit == CycleUnit.month:
        return BillingCycleBucket.quarterly
    if cycle_count == 1 and cycle_unit == CycleUnit.year:
        return BillingCycleBucket.yearly
    return BillingCycleBucket.custom


def _category_meta(sub: Subscription) -> tuple[str, int | None, str | None]:
    # Returning id=None and label=None for uncategorized lets frontend i18n localize cleanly
    # instead of hardcoding English strings on the server.
    # See ADR 2026-12-06-statistics-module-redesign.
    if sub.category_id is None or sub.category is None:
        return UNCATEGORIZED_KEY, None, None
    return f"cat:{sub.category_id}", sub.category_id, sub.category.name


def _matches_filters(sub: Subscription, filters: StatisticsFilters) -> bool:
    # Default scope counts active subscriptions only so Statistics totals stay in lockstep
    # with Dashboard monthly/yearly totals; trials join only when include_trial=True.
    # See ADR 2026-12-06-statistics-module-redesign.
    allowed_statuses = (
        {SubscriptionStatus.active, SubscriptionStatus.trial}
        if filters.include_trial
        else {SubscriptionStatus.active}
    )
    if sub.status not in allowed_statuses:
        return False

    if filters.uncategorized:
        if sub.category_id is not None:
            return False
    elif filters.category_id is not None:
        if sub.category_id != filters.category_id:
            return False

    if filters.payment_method_id is not None and sub.payment_method_id != filters.payment_method_id:
        return False

    if filters.currency is not None and sub.currency.upper() != filters.currency.upper():
        return False

    if filters.billing_cycle is not None:
        if classify_billing_cycle(sub.cycle_count, sub.cycle_unit) != filters.billing_cycle:
            return False

    if filters.auto_renew is not None and sub.auto_renew != filters.auto_renew:
        return False

    return True


def _build_breakdown_list(
    buckets: dict[str, dict],
    total_monthly: float,
) -> list[DimensionBreakdownItem]:
    ordered = sorted(
        buckets.values(),
        key=lambda item: (-item["monthly"], item["label"] or "", item["key"]),
    )
    result: list[DimensionBreakdownItem] = []
    for item in ordered:
        monthly = item["monthly"]
        pct = round(monthly / total_monthly * 100, 2) if total_monthly > 0 else 0.0
        result.append(
            DimensionBreakdownItem(
                key=item["key"],
                id=item["id"],
                label=item["label"],
                monthly_amount=round(monthly, 2),
                yearly_amount=round(monthly * 12, 2),
                daily_amount=round(monthly * 12 / 365, 2),
                percentage=pct,
                count=item["count"],
            )
        )
    return result


def _build_stacked_forecast(
    monthly_buckets: list[MonthlyBucket],
    months_count: int,
) -> StatisticsForecast:
    category_totals: dict[str, float] = {}
    category_labels: dict[str, str | None] = {}

    for bucket in monthly_buckets:
        for item in bucket.items:
            category_totals[item.category_key] = category_totals.get(item.category_key, 0.0) + item.amount
            if item.category_key not in category_labels:
                category_labels[item.category_key] = item.category_name

    sorted_keys = sorted(
        category_totals.keys(),
        key=lambda k: (-category_totals[k], k),
    )

    if len(sorted_keys) <= _MAX_STACK_SERIES:
        primary_keys = sorted_keys
        has_other = False
    else:
        primary_keys = sorted_keys[:_TOP_STACK_CATEGORIES]
        has_other = True

    primary_set = set(primary_keys)
    stack_categories: list[StackCategoryMeta] = [
        StackCategoryMeta(
            key=key,
            label=category_labels.get(key),
            color_index=idx,
        )
        for idx, key in enumerate(primary_keys)
    ]
    if has_other:
        stack_categories.append(
            StackCategoryMeta(
                key=OTHER_STACK_KEY,
                label=None,
                color_index=_TOP_STACK_CATEGORIES,
            )
        )

    forecast_months: list[StatisticsForecastMonth] = []
    for bucket in monthly_buckets:
        cat_sums: dict[str, float] = {}
        for item in bucket.items:
            target_key = item.category_key if item.category_key in primary_set else OTHER_STACK_KEY
            cat_sums[target_key] = cat_sums.get(target_key, 0.0) + item.amount

        by_cat: list[ForecastCategoryAmount] = []
        for meta in stack_categories:
            amt = round(cat_sums.get(meta.key, 0.0), 2)
            if amt > 0:
                by_cat.append(
                    ForecastCategoryAmount(
                        key=meta.key,
                        label=meta.label,
                        amount=amt,
                    )
                )

        forecast_months.append(
            StatisticsForecastMonth(
                year_month=bucket.year_month,
                total=bucket.total,
                by_category=by_cat,
                items=[
                    StatisticsForecastItem(
                        subscription_id=item.subscription_id,
                        name=item.name,
                        logo_url=item.logo_url,
                        billing_date=item.billing_date,
                        amount=item.amount,
                        original_price=item.original_price,
                        currency=item.currency,
                        cycle_count=item.cycle_count,
                        cycle_unit=item.cycle_unit,
                        category_key=item.category_key,
                        category_name=item.category_name,
                        auto_renew=item.auto_renew,
                        status=item.status,
                    )
                    for item in bucket.items
                ],
            )
        )

    return StatisticsForecast(
        months_count=months_count,
        months=forecast_months,
        stack_categories=stack_categories,
    )


def compute_statistics(
    all_subscriptions: Iterable[Subscription],
    base_currency: str,
    get_rate_fn: Callable[[str], float],
    filters: StatisticsFilters | None = None,
    today: date | None = None,
) -> StatisticsOverview:
    """Compute complete statistics overview from a user's subscriptions."""
    applied = filters or StatisticsFilters()
    subs_list = list(all_subscriptions)

    # Account-wide portfolio metrics (independent of active chart filters)
    active_count = 0
    trial_count = 0
    cancelled_count = 0
    cancelled_monthly_saved = 0.0
    trial_monthly_potential = 0.0

    for sub in subs_list:
        rate = get_rate_fn(sub.currency)
        monthly = normalize_to_monthly(sub.price, sub.cycle_count, sub.cycle_unit) * rate
        if sub.status == SubscriptionStatus.active:
            active_count += 1
        elif sub.status == SubscriptionStatus.trial:
            trial_count += 1
            trial_monthly_potential += monthly
        elif sub.status == SubscriptionStatus.cancelled:
            cancelled_count += 1
            cancelled_monthly_saved += monthly

    portfolio = PortfolioOverview(
        total_count=len(subs_list),
        active_count=active_count,
        trial_count=trial_count,
        cancelled_count=cancelled_count,
        cancelled_monthly_saved=round(cancelled_monthly_saved, 2),
        trial_monthly_potential=round(trial_monthly_potential, 2),
    )

    matched = [sub for sub in subs_list if _matches_filters(sub, applied)]

    total_monthly = 0.0
    auto_renew_count = 0
    auto_renew_monthly = 0.0
    manual_renew_count = 0
    manual_renew_monthly = 0.0

    cat_buckets: dict[str, dict] = {}
    pm_buckets: dict[str, dict] = {}
    curr_buckets: dict[str, dict] = {}
    cycle_buckets: dict[str, dict] = {}

    enriched_rows: list[tuple[Subscription, float, float, BillingCycleBucket]] = []

    for sub in matched:
        rate = get_rate_fn(sub.currency)
        monthly = normalize_to_monthly(sub.price, sub.cycle_count, sub.cycle_unit) * rate
        single_converted = converted_price(sub.price, rate)
        cycle_bucket = classify_billing_cycle(sub.cycle_count, sub.cycle_unit)

        total_monthly += monthly
        if sub.auto_renew:
            auto_renew_count += 1
            auto_renew_monthly += monthly
        else:
            manual_renew_count += 1
            manual_renew_monthly += monthly

        cat_key, cat_id, cat_label = _category_meta(sub)
        if cat_key not in cat_buckets:
            cat_buckets[cat_key] = {"key": cat_key, "id": cat_id, "label": cat_label, "monthly": 0.0, "count": 0}
        cat_buckets[cat_key]["monthly"] += monthly
        cat_buckets[cat_key]["count"] += 1

        pm_key = f"pm:{sub.payment_method_id}"
        pm_label = sub.payment_method.name if sub.payment_method else str(sub.payment_method_id)
        if pm_key not in pm_buckets:
            pm_buckets[pm_key] = {"key": pm_key, "id": sub.payment_method_id, "label": pm_label, "monthly": 0.0, "count": 0}
        pm_buckets[pm_key]["monthly"] += monthly
        pm_buckets[pm_key]["count"] += 1

        curr_key = sub.currency.upper()
        if curr_key not in curr_buckets:
            curr_buckets[curr_key] = {"key": curr_key, "id": None, "label": curr_key, "monthly": 0.0, "count": 0}
        curr_buckets[curr_key]["monthly"] += monthly
        curr_buckets[curr_key]["count"] += 1

        cyc_key = cycle_bucket.value
        if cyc_key not in cycle_buckets:
            cycle_buckets[cyc_key] = {"key": cyc_key, "id": None, "label": cyc_key, "monthly": 0.0, "count": 0}
        cycle_buckets[cyc_key]["monthly"] += monthly
        cycle_buckets[cyc_key]["count"] += 1

        enriched_rows.append((sub, monthly, single_converted, cycle_bucket))

    enriched_rows.sort(key=lambda row: (-row[1], row[0].name.lower(), row[0].id))

    count = len(matched)
    avg_monthly = round(total_monthly / count, 2) if count else 0.0
    top3_sum = sum(row[1] for row in enriched_rows[:3])
    top3_percentage = round(top3_sum / total_monthly * 100, 2) if total_monthly > 0 else 0.0

    most_expensive = (
        SubscriptionHighlight(
            subscription_id=enriched_rows[0][0].id,
            name=enriched_rows[0][0].name,
            monthly_amount=round(enriched_rows[0][1], 2),
        )
        if enriched_rows
        else None
    )
    cheapest = (
        SubscriptionHighlight(
            subscription_id=enriched_rows[-1][0].id,
            name=enriched_rows[-1][0].name,
            monthly_amount=round(enriched_rows[-1][1], 2),
        )
        if enriched_rows
        else None
    )

    include_statuses = (
        frozenset({SubscriptionStatus.active, SubscriptionStatus.trial})
        if applied.include_trial
        else frozenset({SubscriptionStatus.active})
    )
    monthly_buckets, next_30_days_total = build_forecast(
        matched,
        get_rate_fn,
        today=today,
        months=applied.forecast_months,
        include_statuses=include_statuses,
    )
    forecast = _build_stacked_forecast(monthly_buckets, applied.forecast_months)

    peak_month: PeakMonthSummary | None = None
    if monthly_buckets:
        best_bucket = max(monthly_buckets, key=lambda b: b.total)
        if best_bucket.total > 0:
            peak_month = PeakMonthSummary(
                year_month=best_bucket.year_month,
                total=best_bucket.total,
            )

    summary = StatisticsSummary(
        count=count,
        total_monthly=round(total_monthly, 2),
        total_yearly=round(total_monthly * 12, 2),
        total_daily=round(total_monthly * 12 / 365, 2),
        avg_monthly=avg_monthly,
        top3_percentage=top3_percentage,
        auto_renew_count=auto_renew_count,
        auto_renew_monthly=round(auto_renew_monthly, 2),
        manual_renew_count=manual_renew_count,
        manual_renew_monthly=round(manual_renew_monthly, 2),
        peak_month=peak_month,
        next_30_days_total=next_30_days_total,
        most_expensive=most_expensive,
        cheapest=cheapest,
    )

    breakdowns = StatisticsBreakdowns(
        by_category=_build_breakdown_list(cat_buckets, total_monthly),
        by_payment_method=_build_breakdown_list(pm_buckets, total_monthly),
        by_currency=_build_breakdown_list(curr_buckets, total_monthly),
        by_cycle=_build_breakdown_list(cycle_buckets, total_monthly),
    )

    ranking = [
        RankingItem(
            subscription_id=sub.id,
            name=sub.name,
            logo_url=sub.logo_url,
            category_key=_category_meta(sub)[0],
            category_name=sub.category.name if sub.category else None,
            payment_method_name=sub.payment_method.name if sub.payment_method else str(sub.payment_method_id),
            status=sub.status,
            auto_renew=sub.auto_renew,
            price=sub.price,
            currency=sub.currency,
            cycle_count=sub.cycle_count,
            cycle_unit=sub.cycle_unit,
            billing_cycle=cycle_bucket,
            converted_price=single_converted,
            monthly_amount=round(monthly, 2),
            yearly_amount=round(monthly * 12, 2),
            daily_amount=round(monthly * 12 / 365, 2),
            share_percentage=round(monthly / total_monthly * 100, 2) if total_monthly > 0 else 0.0,
            next_billing_date=sub.next_billing_date,
        )
        for sub, monthly, single_converted, cycle_bucket in enriched_rows
    ]

    return StatisticsOverview(
        base_currency=base_currency,
        applied_filters=applied,
        portfolio=portfolio,
        summary=summary,
        breakdowns=breakdowns,
        forecast=forecast,
        ranking=ranking,
    )


def get_user_statistics(
    db: Session,
    user_id: int,
    base_currency: str,
    filters: StatisticsFilters | None = None,
    today: date | None = None,
) -> StatisticsOverview:
    """Query a user's subscriptions with eager-loaded relations and cached FX rates."""
    subscriptions = (
        db.query(Subscription)
        .options(joinedload(Subscription.category), joinedload(Subscription.payment_method))
        .filter(Subscription.user_id == user_id)
        .all()
    )

    rate_cache: dict[str, float] = {}

    def _rate_for(currency: str) -> float:
        key = currency.upper()
        if key not in rate_cache:
            rate_cache[key] = get_rate(db, key, base_currency)
        return rate_cache[key]

    return compute_statistics(
        subscriptions,
        base_currency=base_currency,
        get_rate_fn=_rate_for,
        filters=filters,
        today=today,
    )
