from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.deps import get_current_user, get_db
from app.models.payment_method import PaymentMethod
from app.models.renewal_record import RenewalRecord, RenewalSource
from app.models.subscription import Subscription, SubscriptionStatus
from app.models.user import User
from app.schemas.renewal import (
    DeleteRenewalResponse,
    RenewalAnchor,
    RenewalCreate,
    RenewalHistoryResponse,
    RenewalMode,
    RenewalRecordResponse,
    RenewalUpdate,
    RenewSubscriptionResponse,
)
from app.services.exchange_rate import get_rate
from app.services.renewal import advance_next_billing_date
from app.services.statistics import converted_price as _converted_price

router = APIRouter(prefix="/api/v1/subscriptions", tags=["renewals"])


def _get_owned_subscription(
    db: Session, subscription_id: int, user_id: int
) -> Subscription:
    subscription = (
        db.query(Subscription)
        .options(joinedload(Subscription.category), joinedload(Subscription.payment_method))
        .filter(Subscription.id == subscription_id, Subscription.user_id == user_id)
        .first()
    )
    if subscription is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found",
        )
    return subscription


def _get_owned_payment_method(
    db: Session, payment_method_id: int, user_id: int
) -> PaymentMethod:
    pm = (
        db.query(PaymentMethod)
        .filter(PaymentMethod.id == payment_method_id, PaymentMethod.user_id == user_id)
        .first()
    )
    if pm is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment method not found",
        )
    return pm


def _latest_record_id(db: Session, subscription_id: int) -> int | None:
    # Rollback eligibility uses max(id) (application order of billing-date transitions)
    # rather than paid_at, because users may backdate paid_at when recording a renewal.
    # See ADR 2026-12-07-early-renewal-and-ledger.
    row = (
        db.query(RenewalRecord.id)
        .filter(RenewalRecord.subscription_id == subscription_id)
        .order_by(RenewalRecord.id.desc())
        .first()
    )
    return row[0] if row is not None else None


def _can_revert(
    sub: Subscription, record: RenewalRecord, latest_id: int | None
) -> bool:
    return (
        latest_id is not None
        and record.id == latest_id
        and record.previous_billing_date is not None
        and sub.next_billing_date == record.new_billing_date
    )


def _serialize_record(
    record: RenewalRecord,
    sub: Subscription,
    converted_amount: float,
    latest_id: int | None,
) -> RenewalRecordResponse:
    pm_name = (
        record.payment_method.name
        if record.payment_method is not None
        else record.payment_method_name
    )
    return RenewalRecordResponse(
        id=record.id,
        subscription_id=record.subscription_id,
        source=record.source,
        paid_at=record.paid_at,
        amount=record.amount,
        currency=record.currency,
        converted_amount=converted_amount,
        payment_method_id=record.payment_method_id,
        payment_method_name=pm_name,
        period_count=record.period_count,
        period_unit=record.period_unit,
        previous_billing_date=record.previous_billing_date,
        new_billing_date=record.new_billing_date,
        notes=record.notes,
        created_at=record.created_at,
        updated_at=record.updated_at,
        can_revert_billing_date=_can_revert(sub, record, latest_id),
    )


def _attach_converted_price(
    db: Session, sub: Subscription, base_currency: str
) -> Subscription:
    rate = get_rate(db, sub.currency, base_currency)
    sub.converted_price = _converted_price(sub.price, rate)  # type: ignore[attr-defined]
    return sub


@router.post(
    "/{subscription_id}/renew",
    response_model=RenewSubscriptionResponse,
    status_code=status.HTTP_201_CREATED,
)
def renew_subscription(
    subscription_id: int,
    data: RenewalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sub = _get_owned_subscription(db, subscription_id, current_user.id)
    if sub.status != SubscriptionStatus.active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active subscriptions can be renewed",
        )

    today = date.today()
    previous_date = sub.next_billing_date

    if data.mode == RenewalMode.date:
        assert data.target_date is not None
        new_date = data.target_date
        period_count = None
        period_unit = None
    else:
        if data.anchor == RenewalAnchor.today or previous_date is None:
            base_date = today
        else:
            base_date = previous_date

        if data.mode == RenewalMode.cycle:
            period_count = sub.cycle_count
            period_unit = sub.cycle_unit
        else:
            assert data.period_count is not None and data.period_unit is not None
            period_count = data.period_count
            period_unit = data.period_unit

        new_date = advance_next_billing_date(base_date, period_count, period_unit)

    if data.payment_method_id is not None:
        pm = _get_owned_payment_method(db, data.payment_method_id, current_user.id)
        pm_id = pm.id
        pm_name = pm.name
    else:
        pm_id = sub.payment_method_id
        pm_name = sub.payment_method.name if sub.payment_method is not None else None

    amount = data.amount if data.amount is not None else sub.price
    currency = data.currency if data.currency is not None else sub.currency
    paid_at = data.paid_at if data.paid_at is not None else today

    record = RenewalRecord(
        subscription_id=sub.id,
        user_id=current_user.id,
        source=RenewalSource.manual,
        paid_at=paid_at,
        amount=amount,
        currency=currency,
        payment_method_id=pm_id,
        payment_method_name=pm_name,
        period_count=period_count,
        period_unit=period_unit,
        previous_billing_date=previous_date,
        new_billing_date=new_date,
        notes=data.notes,
    )
    sub.next_billing_date = new_date
    sub.acknowledged_billing_date = None

    db.add(record)
    db.commit()
    db.refresh(record)
    db.refresh(sub)

    base = current_user.base_currency
    _attach_converted_price(db, sub, base)
    record_rate = get_rate(db, record.currency, base)
    converted_amt = _converted_price(record.amount, record_rate)
    return RenewSubscriptionResponse(
        subscription=sub,
        record=_serialize_record(record, sub, converted_amt, record.id),
    )


@router.get(
    "/{subscription_id}/renewals",
    response_model=RenewalHistoryResponse,
)
def list_renewal_records(
    subscription_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sub = _get_owned_subscription(db, subscription_id, current_user.id)
    records = (
        db.query(RenewalRecord)
        .options(joinedload(RenewalRecord.payment_method))
        .filter(
            RenewalRecord.subscription_id == sub.id,
            RenewalRecord.user_id == current_user.id,
        )
        .order_by(RenewalRecord.paid_at.desc(), RenewalRecord.id.desc())
        .all()
    )

    latest_id = _latest_record_id(db, sub.id)
    base = current_user.base_currency
    rate_cache: dict[str, float] = {}

    def _rate_for(curr: str) -> float:
        key = curr.upper()
        if key not in rate_cache:
            rate_cache[key] = get_rate(db, key, base)
        return rate_cache[key]

    serialized: list[RenewalRecordResponse] = []
    total_spent = 0.0
    for rec in records:
        converted = _converted_price(rec.amount, _rate_for(rec.currency))
        total_spent += converted
        serialized.append(_serialize_record(rec, sub, converted, latest_id))

    return RenewalHistoryResponse(
        records=serialized,
        total_count=len(serialized),
        total_spent=round(total_spent, 2),
        base_currency=base,
    )


@router.patch(
    "/{subscription_id}/renewals/{record_id}",
    response_model=RenewalRecordResponse,
)
def update_renewal_record(
    subscription_id: int,
    record_id: int,
    data: RenewalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sub = _get_owned_subscription(db, subscription_id, current_user.id)
    record = (
        db.query(RenewalRecord)
        .options(joinedload(RenewalRecord.payment_method))
        .filter(
            RenewalRecord.id == record_id,
            RenewalRecord.subscription_id == sub.id,
            RenewalRecord.user_id == current_user.id,
        )
        .first()
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Renewal record not found",
        )

    update_data = data.model_dump(exclude_unset=True)
    if "payment_method_id" in update_data:
        pm_id = update_data["payment_method_id"]
        if pm_id is None:
            record.payment_method_id = None
            record.payment_method_name = None
        else:
            pm = _get_owned_payment_method(db, pm_id, current_user.id)
            record.payment_method_id = pm.id
            record.payment_method_name = pm.name
        update_data.pop("payment_method_id")

    for field, value in update_data.items():
        setattr(record, field, value)

    db.commit()
    db.refresh(record)

    latest_id = _latest_record_id(db, sub.id)
    base = current_user.base_currency
    converted = _converted_price(record.amount, get_rate(db, record.currency, base))
    return _serialize_record(record, sub, converted, latest_id)


@router.delete(
    "/{subscription_id}/renewals/{record_id}",
    response_model=DeleteRenewalResponse,
)
def delete_renewal_record(
    subscription_id: int,
    record_id: int,
    revert_billing_date: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sub = _get_owned_subscription(db, subscription_id, current_user.id)
    record = (
        db.query(RenewalRecord)
        .filter(
            RenewalRecord.id == record_id,
            RenewalRecord.subscription_id == sub.id,
            RenewalRecord.user_id == current_user.id,
        )
        .first()
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Renewal record not found",
        )

    reverted = False
    if revert_billing_date:
        latest_id = _latest_record_id(db, sub.id)
        if not _can_revert(sub, record, latest_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot revert billing date for this renewal record",
            )
        sub.next_billing_date = record.previous_billing_date
        sub.acknowledged_billing_date = None
        reverted = True

    db.delete(record)
    db.commit()
    db.refresh(sub)

    _attach_converted_price(db, sub, current_user.base_currency)
    return DeleteRenewalResponse(subscription=sub, reverted=reverted)
