"""add renewal_records table

Revision ID: c3e8f1a4b2d9
Revises: a7c4e2f9b1d0
Create Date: 2026-12-07 12:00:00.000000

Adds renewal_records ledger table to persist manual/early and automatic renewal
payments alongside billing date transitions.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c3e8f1a4b2d9"
down_revision: Union[str, None] = "a7c4e2f9b1d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "renewal_records",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column(
            "subscription_id",
            sa.Integer(),
            sa.ForeignKey("subscriptions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source",
            sa.Enum("manual", "auto", name="renewalsource"),
            nullable=False,
            server_default=sa.text("'manual'"),
        ),
        sa.Column("paid_at", sa.Date(), nullable=False),
        sa.Column("amount", sa.Float(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column(
            "payment_method_id",
            sa.Integer(),
            sa.ForeignKey("payment_methods.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("payment_method_name", sa.String(length=100), nullable=True),
        sa.Column("period_count", sa.Integer(), nullable=True),
        sa.Column(
            "period_unit",
            sa.Enum("day", "week", "month", "year", name="cycleunit"),
            nullable=True,
        ),
        sa.Column("previous_billing_date", sa.Date(), nullable=True),
        sa.Column("new_billing_date", sa.Date(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_renewal_records_id", "renewal_records", ["id"])
    op.create_index("ix_renewal_records_subscription_id", "renewal_records", ["subscription_id"])
    op.create_index("ix_renewal_records_user_id", "renewal_records", ["user_id"])
    op.create_index("ix_renewal_records_sub_paid", "renewal_records", ["subscription_id", "paid_at"])


def downgrade() -> None:
    op.drop_index("ix_renewal_records_sub_paid", table_name="renewal_records")
    op.drop_index("ix_renewal_records_user_id", table_name="renewal_records")
    op.drop_index("ix_renewal_records_subscription_id", table_name="renewal_records")
    op.drop_index("ix_renewal_records_id", table_name="renewal_records")
    op.drop_table("renewal_records")
