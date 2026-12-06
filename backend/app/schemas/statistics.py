import enum
from datetime import date

from pydantic import BaseModel

from app.models.subscription import CycleUnit, SubscriptionStatus


class BillingCycleBucket(str, enum.Enum):
    daily = "daily"
    weekly = "weekly"
    monthly = "monthly"
    quarterly = "quarterly"
    yearly = "yearly"
    custom = "custom"


class PortfolioOverview(BaseModel):
    total_count: int
    active_count: int
    trial_count: int
    cancelled_count: int
    cancelled_monthly_saved: float
    trial_monthly_potential: float


class PeakMonthSummary(BaseModel):
    year_month: str
    total: float


class SubscriptionHighlight(BaseModel):
    subscription_id: int
    name: str
    monthly_amount: float


class StatisticsSummary(BaseModel):
    count: int
    total_monthly: float
    total_yearly: float
    total_daily: float
    avg_monthly: float
    top3_percentage: float
    auto_renew_count: int
    auto_renew_monthly: float
    manual_renew_count: int
    manual_renew_monthly: float
    peak_month: PeakMonthSummary | None = None
    next_30_days_total: float
    most_expensive: SubscriptionHighlight | None = None
    cheapest: SubscriptionHighlight | None = None


class DimensionBreakdownItem(BaseModel):
    key: str
    id: int | None = None
    label: str | None = None
    monthly_amount: float
    yearly_amount: float
    daily_amount: float
    percentage: float
    count: int


class StatisticsBreakdowns(BaseModel):
    by_category: list[DimensionBreakdownItem]
    by_payment_method: list[DimensionBreakdownItem]
    by_currency: list[DimensionBreakdownItem]
    by_cycle: list[DimensionBreakdownItem]


class StackCategoryMeta(BaseModel):
    key: str
    label: str | None = None
    color_index: int


class ForecastCategoryAmount(BaseModel):
    key: str
    label: str | None = None
    amount: float


class StatisticsForecastItem(BaseModel):
    subscription_id: int
    name: str
    logo_url: str | None = None
    billing_date: date
    amount: float
    original_price: float
    currency: str
    cycle_count: int
    cycle_unit: CycleUnit
    category_key: str
    category_name: str | None = None
    auto_renew: bool
    status: SubscriptionStatus


class StatisticsForecastMonth(BaseModel):
    year_month: str
    total: float
    by_category: list[ForecastCategoryAmount]
    items: list[StatisticsForecastItem]


class StatisticsForecast(BaseModel):
    months_count: int
    months: list[StatisticsForecastMonth]
    stack_categories: list[StackCategoryMeta]


class RankingItem(BaseModel):
    subscription_id: int
    name: str
    logo_url: str | None = None
    category_key: str
    category_name: str | None = None
    payment_method_name: str
    status: SubscriptionStatus
    auto_renew: bool
    price: float
    currency: str
    cycle_count: int
    cycle_unit: CycleUnit
    billing_cycle: BillingCycleBucket
    converted_price: float
    monthly_amount: float
    yearly_amount: float
    daily_amount: float
    share_percentage: float
    next_billing_date: date | None = None


class StatisticsFilters(BaseModel):
    category_id: int | None = None
    uncategorized: bool = False
    payment_method_id: int | None = None
    currency: str | None = None
    billing_cycle: BillingCycleBucket | None = None
    include_trial: bool = False
    auto_renew: bool | None = None
    forecast_months: int = 12


class StatisticsOverview(BaseModel):
    base_currency: str
    applied_filters: StatisticsFilters
    portfolio: PortfolioOverview
    summary: StatisticsSummary
    breakdowns: StatisticsBreakdowns
    forecast: StatisticsForecast
    ranking: list[RankingItem]
