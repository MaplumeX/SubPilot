import os
import unittest
from datetime import date, timedelta
from types import SimpleNamespace

os.environ["SECRET_KEY"] = "test-secret-key-with-at-least-32-characters"

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.deps import get_current_user, get_db
from app.models.category import Category
from app.models.exchange_rate import ExchangeRate
from app.models.payment_method import PaymentMethod
from app.models.subscription import CycleUnit, Subscription, SubscriptionStatus
from app.models.user import User
from app.routers import statistics as statistics_router
from app.routers import subscriptions as subscriptions_router
from app.schemas.statistics import BillingCycleBucket, StatisticsFilters
from app.services.statistics import (
    OTHER_STACK_KEY,
    UNCATEGORIZED_KEY,
    classify_billing_cycle,
    compute_statistics,
    normalize_to_monthly,
)


def _make_sub(
    sub_id: int,
    name: str,
    price: float,
    currency: str = "CNY",
    cycle_count: int = 1,
    cycle_unit: CycleUnit = CycleUnit.month,
    category_id: int | None = 1,
    category_name: str | None = "Cloud",
    payment_method_id: int = 1,
    payment_method_name: str = "Visa",
    status: SubscriptionStatus = SubscriptionStatus.active,
    auto_renew: bool = True,
    next_billing_date: date | None = date(2026, 6, 15),
    logo_url: str | None = None,
):
    category = (
        SimpleNamespace(id=category_id, name=category_name)
        if category_id is not None
        else None
    )
    payment_method = SimpleNamespace(id=payment_method_id, name=payment_method_name)
    return SimpleNamespace(
        id=sub_id,
        name=name,
        price=price,
        currency=currency,
        cycle_count=cycle_count,
        cycle_unit=cycle_unit,
        category_id=category_id,
        category=category,
        payment_method_id=payment_method_id,
        payment_method=payment_method,
        status=status,
        auto_renew=auto_renew,
        next_billing_date=next_billing_date,
        logo_url=logo_url,
    )


class StatisticsServiceUnitTests(unittest.TestCase):
    def setUp(self) -> None:
        self.today = date(2026, 6, 1)
        self.rates = {"CNY": 1.0, "USD": 7.2, "EUR": 7.8}
        self.get_rate = lambda c: self.rates.get(c.upper(), 1.0)

    def test_classify_billing_cycle_buckets(self) -> None:
        self.assertEqual(classify_billing_cycle(1, CycleUnit.day), BillingCycleBucket.daily)
        self.assertEqual(classify_billing_cycle(1, CycleUnit.week), BillingCycleBucket.weekly)
        self.assertEqual(classify_billing_cycle(1, CycleUnit.month), BillingCycleBucket.monthly)
        self.assertEqual(classify_billing_cycle(3, CycleUnit.month), BillingCycleBucket.quarterly)
        self.assertEqual(classify_billing_cycle(1, CycleUnit.year), BillingCycleBucket.yearly)
        self.assertEqual(classify_billing_cycle(6, CycleUnit.month), BillingCycleBucket.custom)
        self.assertEqual(classify_billing_cycle(2, CycleUnit.week), BillingCycleBucket.custom)

    def test_default_excludes_trial_and_cancelled_and_reports_portfolio(self) -> None:
        subs = [
            _make_sub(1, "iCloud", 21.0, "CNY", 1, CycleUnit.month, 1, "Cloud", 1, "Alipay"),
            _make_sub(
                2,
                "JetBrains",
                120.0,
                "USD",
                1,
                CycleUnit.year,
                2,
                "Dev",
                2,
                "Visa",
                next_billing_date=date(2026, 11, 10),
            ),
            _make_sub(
                3,
                "Notion AI",
                10.0,
                "USD",
                1,
                CycleUnit.month,
                2,
                "Dev",
                2,
                "Visa",
                status=SubscriptionStatus.trial,
                next_billing_date=date(2026, 6, 20),
            ),
            _make_sub(
                4,
                "Old VPN",
                30.0,
                "CNY",
                1,
                CycleUnit.month,
                None,
                None,
                1,
                "Alipay",
                status=SubscriptionStatus.cancelled,
            ),
        ]

        res = compute_statistics(subs, "CNY", self.get_rate, today=self.today)

        # Portfolio counts all statuses globally
        self.assertEqual(res.portfolio.total_count, 4)
        self.assertEqual(res.portfolio.active_count, 2)
        self.assertEqual(res.portfolio.trial_count, 1)
        self.assertEqual(res.portfolio.cancelled_count, 1)
        self.assertEqual(res.portfolio.cancelled_monthly_saved, 30.0)
        self.assertEqual(res.portfolio.trial_monthly_potential, 72.0)

        # Active only: 21 + (120 * 7.2 / 12 = 72) = 93.0
        self.assertEqual(res.summary.count, 2)
        self.assertEqual(res.summary.total_monthly, 93.0)
        self.assertEqual(res.summary.total_yearly, 1116.0)
        self.assertEqual(res.summary.avg_monthly, 46.5)
        self.assertEqual(res.summary.top3_percentage, 100.0)
        self.assertEqual(res.summary.most_expensive.name, "JetBrains")
        self.assertEqual(res.summary.cheapest.name, "iCloud")

        # Peak month should be 2026-11 (21 + 864 = 885)
        self.assertIsNotNone(res.summary.peak_month)
        self.assertEqual(res.summary.peak_month.year_month, "2026-11")
        self.assertEqual(res.summary.peak_month.total, 885.0)

        # Next 30 days: only iCloud (21.0), NOT Notion AI trial
        self.assertEqual(res.summary.next_30_days_total, 21.0)

        # Breakdowns sorted descending by monthly amount
        self.assertEqual([b.label for b in res.breakdowns.by_category], ["Dev", "Cloud"])
        self.assertEqual([b.label for b in res.breakdowns.by_payment_method], ["Visa", "Alipay"])
        self.assertEqual([b.label for b in res.breakdowns.by_currency], ["USD", "CNY"])
        self.assertEqual([b.label for b in res.breakdowns.by_cycle], ["yearly", "monthly"])

        # Ranking descending by monthly_amount
        self.assertEqual([r.name for r in res.ranking], ["JetBrains", "iCloud"])
        self.assertEqual(res.ranking[0].converted_price, 864.0)
        self.assertEqual(res.ranking[0].monthly_amount, 72.0)

    def test_include_trial_adds_trials_to_summary_and_forecast(self) -> None:
        subs = [
            _make_sub(1, "iCloud", 21.0, "CNY", next_billing_date=date(2026, 6, 10)),
            _make_sub(
                2,
                "Trial Pro",
                10.0,
                "USD",
                status=SubscriptionStatus.trial,
                next_billing_date=date(2026, 6, 20),
            ),
        ]

        res = compute_statistics(
            subs,
            "CNY",
            self.get_rate,
            filters=StatisticsFilters(include_trial=True, forecast_months=6),
            today=self.today,
        )

        self.assertEqual(res.summary.count, 2)
        self.assertEqual(res.summary.total_monthly, 93.0)
        self.assertEqual(res.summary.next_30_days_total, 93.0)
        self.assertEqual(res.forecast.months_count, 6)
        self.assertEqual(len(res.forecast.months), 6)
        self.assertEqual(len(res.forecast.months[0].items), 2)

    def test_auto_renew_false_included_in_amortization_and_single_charge_forecast(self) -> None:
        subs = [
            _make_sub(1, "AutoSub", 100.0, auto_renew=True, next_billing_date=date(2026, 6, 15)),
            _make_sub(2, "ManualSub", 50.0, auto_renew=False, next_billing_date=date(2026, 6, 20)),
        ]

        res = compute_statistics(
            subs,
            "CNY",
            self.get_rate,
            filters=StatisticsFilters(forecast_months=6),
            today=self.today,
        )

        self.assertEqual(res.summary.auto_renew_count, 1)
        self.assertEqual(res.summary.auto_renew_monthly, 100.0)
        self.assertEqual(res.summary.manual_renew_count, 1)
        self.assertEqual(res.summary.manual_renew_monthly, 50.0)

        # Month 0 (June): both charge (150); Month 1+ (July..): only AutoSub (100)
        self.assertEqual(res.forecast.months[0].total, 150.0)
        self.assertEqual(res.forecast.months[1].total, 100.0)

    def test_uncategorized_item_uses_null_id_and_label(self) -> None:
        subs = [
            _make_sub(1, "Mystery", 40.0, category_id=None, category_name=None),
            _make_sub(2, "Music", 20.0, category_id=5, category_name="Media"),
        ]

        all_res = compute_statistics(subs, "CNY", self.get_rate, today=self.today)
        uncat = all_res.breakdowns.by_category[0]
        self.assertEqual(uncat.key, UNCATEGORIZED_KEY)
        self.assertIsNone(uncat.id)
        self.assertIsNone(uncat.label)

        filtered = compute_statistics(
            subs,
            "CNY",
            self.get_rate,
            filters=StatisticsFilters(uncategorized=True),
            today=self.today,
        )
        self.assertEqual(filtered.summary.count, 1)
        self.assertEqual(filtered.ranking[0].name, "Mystery")

    def test_stacked_forecast_caps_at_six_plus_other_when_over_seven_categories(self) -> None:
        subs = [
            _make_sub(
                idx,
                f"Sub {idx}",
                float(100 - idx * 5),
                category_id=idx,
                category_name=f"Cat {idx}",
                next_billing_date=date(2026, 6, 10),
            )
            for idx in range(1, 10)  # 9 distinct categories
        ]

        res = compute_statistics(
            subs,
            "CNY",
            self.get_rate,
            filters=StatisticsFilters(forecast_months=6),
            today=self.today,
        )

        # 6 top categories + 1 "other" bucket = 7 series max
        self.assertEqual(len(res.forecast.stack_categories), 7)
        self.assertEqual([c.color_index for c in res.forecast.stack_categories], list(range(7)))
        self.assertEqual(res.forecast.stack_categories[-1].key, OTHER_STACK_KEY)
        self.assertIsNone(res.forecast.stack_categories[-1].label)

        # Month 0 stacked category sum must equal month total
        june = res.forecast.months[0]
        stacked_sum = round(sum(c.amount for c in june.by_category), 2)
        self.assertEqual(stacked_sum, june.total)

    def test_combined_filters_currency_cycle_payment_method_and_auto_renew(self) -> None:
        subs = [
            _make_sub(1, "A", 10.0, "USD", 3, CycleUnit.month, 1, "Cloud", 10, "Visa", auto_renew=True),
            _make_sub(2, "B", 20.0, "USD", 1, CycleUnit.month, 1, "Cloud", 10, "Visa", auto_renew=True),
            _make_sub(3, "C", 10.0, "EUR", 3, CycleUnit.month, 1, "Cloud", 10, "Visa", auto_renew=True),
            _make_sub(4, "D", 10.0, "USD", 3, CycleUnit.month, 1, "Cloud", 10, "Visa", auto_renew=False),
        ]

        res = compute_statistics(
            subs,
            "CNY",
            self.get_rate,
            filters=StatisticsFilters(
                category_id=1,
                payment_method_id=10,
                currency="usd",
                billing_cycle=BillingCycleBucket.quarterly,
                auto_renew=True,
            ),
            today=self.today,
        )
        self.assertEqual(res.summary.count, 1)
        self.assertEqual(res.ranking[0].name, "A")
        expected_monthly = round(normalize_to_monthly(10.0, 3, CycleUnit.month) * 7.2, 2)
        self.assertEqual(res.summary.total_monthly, expected_monthly)


class StatisticsEndpointContractTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine)
        self.db = self.SessionLocal()

        self.user_a = User(email="a@example.com", hashed_password="x", base_currency="CNY", locale="zh-CN")
        self.user_b = User(email="b@example.com", hashed_password="x", base_currency="CNY", locale="en")
        self.db.add_all([self.user_a, self.user_b])
        self.db.commit()
        self.db.refresh(self.user_a)
        self.db.refresh(self.user_b)

        self.active_user = self.user_a

        self.cat_cloud = Category(user_id=self.user_a.id, name="Cloud")
        self.cat_media = Category(user_id=self.user_a.id, name="Media")
        self.cat_other_user = Category(user_id=self.user_b.id, name="Secret")
        self.db.add_all([self.cat_cloud, self.cat_media, self.cat_other_user])

        self.pm_visa = PaymentMethod(user_id=self.user_a.id, name="Visa")
        self.pm_alipay = PaymentMethod(user_id=self.user_a.id, name="Alipay")
        self.pm_other_user = PaymentMethod(user_id=self.user_b.id, name="OtherCard")
        self.db.add_all([self.pm_visa, self.pm_alipay, self.pm_other_user])

        self.db.add(
            ExchangeRate(
                base_currency="USD",
                target_currency="CNY",
                rate=7.2,
                date=date.today(),
            )
        )
        self.db.commit()

        today = date.today()
        self.db.add_all(
            [
                Subscription(
                    user_id=self.user_a.id,
                    name="AWS",
                    price=10.0,
                    currency="USD",
                    cycle_count=1,
                    cycle_unit=CycleUnit.month,
                    category_id=self.cat_cloud.id,
                    payment_method_id=self.pm_visa.id,
                    status=SubscriptionStatus.active,
                    start_date=today,
                    next_billing_date=today,
                    auto_renew=True,
                ),
                Subscription(
                    user_id=self.user_a.id,
                    name="Music",
                    price=15.0,
                    currency="CNY",
                    cycle_count=1,
                    cycle_unit=CycleUnit.month,
                    category_id=None,
                    payment_method_id=self.pm_alipay.id,
                    status=SubscriptionStatus.active,
                    start_date=today,
                    next_billing_date=today,
                    auto_renew=False,
                ),
                Subscription(
                    user_id=self.user_a.id,
                    name="Trial Tool",
                    price=50.0,
                    currency="CNY",
                    cycle_count=1,
                    cycle_unit=CycleUnit.month,
                    category_id=self.cat_media.id,
                    payment_method_id=self.pm_visa.id,
                    status=SubscriptionStatus.trial,
                    start_date=today,
                    next_billing_date=today,
                    auto_renew=True,
                ),
                Subscription(
                    user_id=self.user_b.id,
                    name="UserB Private Sub",
                    price=999.0,
                    currency="CNY",
                    cycle_count=1,
                    cycle_unit=CycleUnit.month,
                    category_id=self.cat_other_user.id,
                    payment_method_id=self.pm_other_user.id,
                    status=SubscriptionStatus.active,
                    start_date=today,
                    next_billing_date=today,
                    auto_renew=True,
                ),
            ]
        )
        self.db.commit()

        app = FastAPI()
        app.include_router(subscriptions_router.router)
        app.include_router(statistics_router.router)

        def _override_db():
            yield self.db

        def _override_user():
            return self.active_user

        app.dependency_overrides[get_db] = _override_db
        app.dependency_overrides[get_current_user] = _override_user
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db.close()
        self.engine.dispose()

    def test_parity_with_legacy_stats_and_forecast(self) -> None:
        stats_resp = self.client.get("/api/v1/subscriptions/stats")
        forecast_resp = self.client.get("/api/v1/subscriptions/forecast")
        new_resp = self.client.get("/api/v1/statistics")

        self.assertEqual(stats_resp.status_code, 200)
        self.assertEqual(forecast_resp.status_code, 200)
        self.assertEqual(new_resp.status_code, 200)

        legacy_stats = stats_resp.json()
        legacy_forecast = forecast_resp.json()
        data = new_resp.json()

        self.assertEqual(data["summary"]["total_monthly"], legacy_stats["total_monthly"])
        self.assertEqual(data["summary"]["total_yearly"], legacy_stats["total_yearly"])
        self.assertEqual(data["summary"]["next_30_days_total"], legacy_forecast["next_30_days_total"])
        self.assertEqual(
            [m["total"] for m in data["forecast"]["months"]],
            [m["total"] for m in legacy_forecast["months"]],
        )

    def test_user_isolation(self) -> None:
        self.active_user = self.user_b
        resp = self.client.get("/api/v1/statistics")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["portfolio"]["total_count"], 1)
        self.assertEqual(body["summary"]["total_monthly"], 999.0)
        self.assertEqual([r["name"] for r in body["ranking"]], ["UserB Private Sub"])

    def test_query_validation_returns_422(self) -> None:
        self.assertEqual(self.client.get("/api/v1/statistics?forecast_months=9").status_code, 422)
        self.assertEqual(self.client.get("/api/v1/statistics?billing_cycle=decade").status_code, 422)
        self.assertEqual(self.client.get("/api/v1/statistics?currency=ZZZ").status_code, 422)
        self.assertEqual(
            self.client.get(f"/api/v1/statistics?category_id={self.cat_cloud.id}&uncategorized=true").status_code,
            422,
        )

    def test_filtered_empty_preserves_portfolio_counts(self) -> None:
        resp = self.client.get("/api/v1/statistics?currency=EUR&forecast_months=6")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["portfolio"]["active_count"], 2)
        self.assertEqual(body["portfolio"]["trial_count"], 1)
        self.assertEqual(body["summary"]["count"], 0)
        self.assertEqual(body["summary"]["total_monthly"], 0.0)
        self.assertIsNone(body["summary"]["peak_month"])
        self.assertEqual(len(body["forecast"]["months"]), 6)

    def test_filters_and_include_trial_work_end_to_end(self) -> None:
        resp = self.client.get(
            f"/api/v1/statistics?payment_method_id={self.pm_visa.id}&include_trial=true&forecast_months=6"
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["summary"]["count"], 2)
        self.assertEqual(body["summary"]["total_monthly"], 122.0)  # 72 + 50
        self.assertEqual(body["applied_filters"]["include_trial"], True)
        self.assertEqual(body["applied_filters"]["forecast_months"], 6)

    def test_legacy_stats_due_soon_sorted_and_eager_loaded(self) -> None:
        today = date.today()
        # Insert later date before earlier date so ordering must come from ORDER BY.
        self.db.add_all(
            [
                Subscription(
                    user_id=self.user_a.id,
                    name="Later Renewal",
                    price=20.0,
                    currency="CNY",
                    cycle_count=1,
                    cycle_unit=CycleUnit.month,
                    category_id=self.cat_cloud.id,
                    payment_method_id=self.pm_visa.id,
                    status=SubscriptionStatus.active,
                    start_date=today,
                    next_billing_date=today + timedelta(days=2),
                    auto_renew=True,
                ),
                Subscription(
                    user_id=self.user_a.id,
                    name="Tomorrow Renewal",
                    price=30.0,
                    currency="CNY",
                    cycle_count=1,
                    cycle_unit=CycleUnit.month,
                    category_id=self.cat_media.id,
                    payment_method_id=self.pm_alipay.id,
                    status=SubscriptionStatus.active,
                    start_date=today,
                    next_billing_date=today + timedelta(days=1),
                    auto_renew=True,
                ),
            ]
        )
        self.db.commit()

        resp = self.client.get("/api/v1/subscriptions/stats")
        self.assertEqual(resp.status_code, 200)
        due_soon = resp.json()["due_soon"]
        dates = [item["next_billing_date"] for item in due_soon]
        self.assertEqual(dates, sorted(dates))
        names = [item["name"] for item in due_soon]
        self.assertLess(names.index("Tomorrow Renewal"), names.index("Later Renewal"))
        tomorrow_item = next(item for item in due_soon if item["name"] == "Tomorrow Renewal")
        self.assertEqual(tomorrow_item["category"]["name"], "Media")
        self.assertEqual(tomorrow_item["payment_method"]["name"], "Alipay")


if __name__ == "__main__":
    unittest.main()
