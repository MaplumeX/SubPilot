import enum
from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Date, DateTime, Enum, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.subscription import CycleUnit

if TYPE_CHECKING:
    from app.models.payment_method import PaymentMethod
    from app.models.subscription import Subscription


class RenewalSource(str, enum.Enum):
    manual = "manual"
    auto = "auto"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class RenewalRecord(Base):
    __tablename__ = "renewal_records"
    __table_args__ = (
        Index("ix_renewal_records_sub_paid", "subscription_id", "paid_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    subscription_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source: Mapped[RenewalSource] = mapped_column(
        Enum(RenewalSource), nullable=False, default=RenewalSource.manual
    )
    paid_at: Mapped[date] = mapped_column(Date, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    # Snapshotting payment_method_name alongside SET NULL keeps historical ledger
    # rows readable even after a retired payment method is deleted.
    # See ADR 2026-12-07-early-renewal-and-ledger.
    payment_method_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("payment_methods.id", ondelete="SET NULL"), nullable=True
    )
    payment_method_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    period_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    period_unit: Mapped[CycleUnit | None] = mapped_column(Enum(CycleUnit), nullable=True)
    previous_billing_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    new_billing_date: Mapped[date] = mapped_column(Date, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, onupdate=_utcnow)

    subscription: Mapped["Subscription"] = relationship(back_populates="renewal_records")
    payment_method: Mapped["PaymentMethod | None"] = relationship("PaymentMethod")
