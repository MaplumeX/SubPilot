from datetime import date, timedelta

from dateutil.relativedelta import relativedelta
from sqlalchemy.orm import Session, joinedload

from app.models.renewal_record import RenewalRecord, RenewalSource
from app.models.subscription import CycleUnit, Subscription, SubscriptionStatus

# Cap catch-up iterations to prevent runaway ledger writes after prolonged downtime.
# Mirrors forecast.py and subscriptions.py. See ADR 2026-12-07-early-renewal-and-ledger.
_MAX_CATCH_UP = 2000


def advance_next_billing_date(next_date: date, cycle_count: int, cycle_unit: CycleUnit) -> date:
    """Advance a billing date by one cycle."""
    if cycle_unit == CycleUnit.day:
        return next_date + timedelta(days=cycle_count)

    if cycle_unit == CycleUnit.week:
        return next_date + timedelta(weeks=cycle_count)

    if cycle_unit == CycleUnit.month:
        return next_date + relativedelta(months=cycle_count)

    if cycle_unit == CycleUnit.year:
        return next_date + relativedelta(years=cycle_count)

    return next_date


def process_renewals(db: Session, today: date | None = None) -> int:
    """Process auto-renewals for all eligible subscriptions.

    Queries subscriptions where auto_renew=True, status=active,
    and next_billing_date <= today. Advances each subscription by one
    billing cycle repeatedly until next_billing_date > today (catch-up
    for missed cycles after downtime), writing an automatic RenewalRecord
    for each stepped cycle in the same transaction.

    Returns the count of renewed subscriptions (subscription-level).
    """
    effective_today = today if today is not None else date.today()

    subscriptions = (
        db.query(Subscription)
        .options(joinedload(Subscription.payment_method))
        .filter(
            Subscription.auto_renew.is_(True),
            Subscription.status == SubscriptionStatus.active,
            Subscription.next_billing_date.isnot(None),
            Subscription.next_billing_date <= effective_today,
        )
        .all()
    )

    count = 0
    for sub in subscriptions:
        steps = 0
        pm_name = sub.payment_method.name if sub.payment_method is not None else None
        while (
            sub.next_billing_date is not None
            and sub.next_billing_date <= effective_today
            and steps < _MAX_CATCH_UP
        ):
            prev_date = sub.next_billing_date
            next_date = advance_next_billing_date(
                prev_date, sub.cycle_count, sub.cycle_unit
            )
            sub.next_billing_date = next_date
            sub.acknowledged_billing_date = None
            db.add(
                RenewalRecord(
                    subscription_id=sub.id,
                    user_id=sub.user_id,
                    source=RenewalSource.auto,
                    paid_at=prev_date,
                    amount=sub.price,
                    currency=sub.currency,
                    payment_method_id=sub.payment_method_id,
                    payment_method_name=pm_name,
                    period_count=sub.cycle_count,
                    period_unit=sub.cycle_unit,
                    previous_billing_date=prev_date,
                    new_billing_date=next_date,
                )
            )
            steps += 1
        if steps > 0:
            count += 1

    if count > 0:
        db.commit()

    return count
