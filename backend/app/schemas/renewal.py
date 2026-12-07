import enum
from datetime import date, datetime

from pydantic import BaseModel, Field, field_validator, model_validator

from app.currencies import SUPPORTED_CURRENCIES
from app.models.renewal_record import RenewalSource
from app.models.subscription import CycleUnit
from app.schemas.subscription import SubscriptionResponse


class RenewalMode(str, enum.Enum):
    cycle = "cycle"
    duration = "duration"
    date = "date"


class RenewalAnchor(str, enum.Enum):
    billing_date = "billing_date"
    today = "today"


class RenewalCreate(BaseModel):
    mode: RenewalMode = RenewalMode.cycle
    anchor: RenewalAnchor = RenewalAnchor.billing_date
    period_count: int | None = Field(default=None, ge=1)
    period_unit: CycleUnit | None = None
    target_date: date | None = None
    paid_at: date | None = None
    amount: float | None = Field(default=None, ge=0)
    currency: str | None = None
    payment_method_id: int | None = None
    notes: str | None = None

    @field_validator("currency")
    @classmethod
    def _valid_currency(cls, value: str | None) -> str | None:
        if value is not None and value not in SUPPORTED_CURRENCIES:
            raise ValueError("Unsupported currency")
        return value

    @model_validator(mode="after")
    def _validate_mode(self) -> "RenewalCreate":
        if self.mode == RenewalMode.duration:
            if self.period_count is None or self.period_unit is None:
                raise ValueError(
                    "period_count and period_unit are required when mode is 'duration'"
                )
        elif self.mode == RenewalMode.date:
            if self.target_date is None:
                raise ValueError("target_date is required when mode is 'date'")
        return self


class RenewalUpdate(BaseModel):
    paid_at: date | None = None
    amount: float | None = Field(default=None, ge=0)
    currency: str | None = None
    payment_method_id: int | None = None
    notes: str | None = None

    @field_validator("currency")
    @classmethod
    def _valid_currency(cls, value: str | None) -> str | None:
        if value is not None and value not in SUPPORTED_CURRENCIES:
            raise ValueError("Unsupported currency")
        return value

    @model_validator(mode="after")
    def _validate_non_null_fields(self) -> "RenewalUpdate":
        for req_field in ("paid_at", "amount", "currency"):
            if req_field in self.model_fields_set and getattr(self, req_field) is None:
                raise ValueError(f"{req_field} must not be null")
        return self


class RenewalRecordResponse(BaseModel):
    id: int
    subscription_id: int
    source: RenewalSource
    paid_at: date
    amount: float
    currency: str
    converted_amount: float
    payment_method_id: int | None
    payment_method_name: str | None
    period_count: int | None
    period_unit: CycleUnit | None
    previous_billing_date: date | None
    new_billing_date: date
    notes: str | None
    created_at: datetime
    updated_at: datetime | None
    can_revert_billing_date: bool = False


class RenewalHistoryResponse(BaseModel):
    records: list[RenewalRecordResponse]
    total_count: int
    total_spent: float
    base_currency: str


class RenewSubscriptionResponse(BaseModel):
    subscription: SubscriptionResponse
    record: RenewalRecordResponse


class DeleteRenewalResponse(BaseModel):
    subscription: SubscriptionResponse
    reverted: bool
