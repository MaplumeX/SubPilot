from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.currencies import SUPPORTED_CURRENCIES
from app.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.statistics import (
    BillingCycleBucket,
    StatisticsFilters,
    StatisticsOverview,
)
from app.services.statistics import get_user_statistics

router = APIRouter(prefix="/api/v1/statistics", tags=["statistics"])


@router.get("", response_model=StatisticsOverview)
def get_statistics(
    category_id: int | None = Query(None, ge=1),
    uncategorized: bool = Query(False),
    payment_method_id: int | None = Query(None, ge=1),
    currency: str | None = Query(None),
    billing_cycle: BillingCycleBucket | None = Query(None),
    include_trial: bool = Query(False),
    auto_renew: bool | None = Query(None),
    forecast_months: int = Query(12),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if forecast_months not in (6, 12):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="forecast_months must be 6 or 12",
        )

    if category_id is not None and uncategorized:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot combine category_id and uncategorized=true",
        )

    normalized_currency: str | None = None
    if currency is not None:
        normalized_currency = currency.strip().upper()
        if normalized_currency not in SUPPORTED_CURRENCIES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Unsupported currency",
            )

    filters = StatisticsFilters(
        category_id=category_id,
        uncategorized=uncategorized,
        payment_method_id=payment_method_id,
        currency=normalized_currency,
        billing_cycle=billing_cycle,
        include_trial=include_trial,
        auto_renew=auto_renew,
        forecast_months=forecast_months,
    )
    return get_user_statistics(
        db=db,
        user_id=current_user.id,
        base_currency=current_user.base_currency,
        filters=filters,
    )
