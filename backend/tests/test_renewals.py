import os
import unittest
from datetime import date, timedelta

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
from app.models.renewal_record import RenewalRecord, RenewalSource
from app.models.subscription import CycleUnit, Subscription, SubscriptionStatus
from app.models.user import User
from app.routers import payment_methods as payment_methods_router
from app.routers import renewals as renewals_router
from app.routers import subscriptions as subscriptions_router
from app.services.renewal import process_renewals


class RenewalLedgerEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)
        self.db = self.SessionLocal()

        self.user = User(
            email="alice@example.com",
            hashed_password="x",
            base_currency="CNY",
        )
        self.other_user = User(
            email="bob@example.com",
            hashed_password="x",
            base_currency="CNY",
        )
        self.db.add_all([self.user, self.other_user])
        self.db.commit()
        self.db.refresh(self.user)
        self.db.refresh(self.other_user)

        self.pm_visa = PaymentMethod(user_id=self.user.id, name="Visa")
        self.pm_alipay = PaymentMethod(user_id=self.user.id, name="Alipay")
        self.pm_bob = PaymentMethod(user_id=self.other_user.id, name="Bob Card")
        self.cat = Category(user_id=self.user.id, name="Productivity")
        self.db.add_all([self.pm_visa, self.pm_alipay, self.pm_bob, self.cat])
        self.db.add(
            ExchangeRate(
                base_currency="USD",
                target_currency="CNY",
                rate=7.2,
                date=date.today(),
            )
        )
        self.db.commit()
        self.db.refresh(self.pm_visa)
        self.db.refresh(self.pm_alipay)
        self.db.refresh(self.pm_bob)
        self.db.refresh(self.cat)

        self.active_user = self.user

        app = FastAPI()
        app.include_router(subscriptions_router.router)
        app.include_router(renewals_router.router)
        app.include_router(payment_methods_router.router)

        def _override_db():
            db = self.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = _override_db
        app.dependency_overrides[get_current_user] = lambda: self.active_user
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db.close()
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()

    def _create_sub(self, **overrides) -> dict:
        payload = {
            "name": "Annual Cloud",
            "price": 120.0,
            "currency": "CNY",
            "cycle_count": 1,
            "cycle_unit": "year",
            "category_id": self.cat.id,
            "payment_method_id": self.pm_visa.id,
            "status": "active",
            "start_date": "2026-01-01",
            "next_billing_date": "2027-01-01",
            "auto_renew": True,
        }
        payload.update(overrides)
        resp = self.client.post("/api/v1/subscriptions", json=payload)
        self.assertEqual(resp.status_code, 201, resp.text)
        return resp.json()

    def test_explicit_next_billing_date_preserved_on_create_and_unrelated_edit(self) -> None:
        sub = self._create_sub(start_date="2026-01-01", next_billing_date="2027-03-01")
        self.assertEqual(sub["next_billing_date"], "2027-03-01")

        # Edit notes and even send start_date/cycle — next_billing_date must NOT be silently overwritten
        resp = self.client.put(
            f"/api/v1/subscriptions/{sub['id']}",
            json={
                "start_date": "2026-01-01",
                "cycle_count": 1,
                "cycle_unit": "year",
                "notes": "Extended early by 2 months",
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertEqual(resp.json()["next_billing_date"], "2027-03-01")
        self.assertEqual(resp.json()["notes"], "Extended early by 2 months")

    def test_explicit_next_billing_date_change_clears_stale_acknowledge(self) -> None:
        sub = self._create_sub(next_billing_date="2027-01-01")
        ack = self.client.post(f"/api/v1/subscriptions/{sub['id']}/acknowledge")
        self.assertEqual(ack.json()["acknowledged_billing_date"], "2027-01-01")

        upd = self.client.put(
            f"/api/v1/subscriptions/{sub['id']}",
            json={"next_billing_date": "2027-03-01"},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["next_billing_date"], "2027-03-01")
        self.assertIsNone(upd.json()["acknowledged_billing_date"])

    def test_early_irregular_renewal_plus_2_months_on_yearly_sub(self) -> None:
        sub = self._create_sub(
            start_date="2026-01-01",
            next_billing_date="2027-01-01",
            price=120.0,
            currency="CNY",
        )
        # Acknowledge current cycle first, then early-renew +2 months for promo price 25 CNY
        self.client.post(f"/api/v1/subscriptions/{sub['id']}/acknowledge")

        resp = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={
                "mode": "duration",
                "anchor": "billing_date",
                "period_count": 2,
                "period_unit": "month",
                "paid_at": "2026-11-01",
                "amount": 25.0,
                "currency": "CNY",
                "payment_method_id": self.pm_alipay.id,
                "notes": "Promo +2 months early",
            },
        )
        self.assertEqual(resp.status_code, 201, resp.text)
        body = resp.json()
        self.assertEqual(body["subscription"]["next_billing_date"], "2027-03-01")
        self.assertIsNone(body["subscription"]["acknowledged_billing_date"])
        # Regular subscription plan stays 120 / year
        self.assertEqual(body["subscription"]["price"], 120.0)
        self.assertEqual(body["subscription"]["cycle_count"], 1)
        self.assertEqual(body["subscription"]["cycle_unit"], "year")

        rec = body["record"]
        self.assertEqual(rec["source"], "manual")
        self.assertEqual(rec["previous_billing_date"], "2027-01-01")
        self.assertEqual(rec["new_billing_date"], "2027-03-01")
        self.assertEqual(rec["period_count"], 2)
        self.assertEqual(rec["period_unit"], "month")
        self.assertEqual(rec["amount"], 25.0)
        self.assertEqual(rec["payment_method_name"], "Alipay")
        self.assertTrue(rec["can_revert_billing_date"])

    def test_regular_cycle_and_custom_date_and_expired_today_anchor(self) -> None:
        past_due = (date.today() - timedelta(days=10)).isoformat()
        sub = self._create_sub(
            cycle_count=1,
            cycle_unit="month",
            next_billing_date=past_due,
            auto_renew=False,
        )

        # Anchor = today extends from today + 1 month
        resp = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={"mode": "cycle", "anchor": "today"},
        )
        self.assertEqual(resp.status_code, 201, resp.text)
        first_new = resp.json()["subscription"]["next_billing_date"]
        self.assertGreater(first_new, date.today().isoformat())

        # Custom date mode sets exact target_date
        resp2 = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={
                "mode": "date",
                "target_date": "2028-06-15",
                "amount": 10.0,
                "currency": "USD",
            },
        )
        self.assertEqual(resp2.status_code, 201, resp2.text)
        self.assertEqual(resp2.json()["subscription"]["next_billing_date"], "2028-06-15")
        self.assertIsNone(resp2.json()["record"]["period_count"])
        self.assertIsNone(resp2.json()["record"]["period_unit"])
        self.assertEqual(resp2.json()["record"]["converted_amount"], 72.0)

        # History totals convert USD + CNY to base currency CNY
        hist = self.client.get(f"/api/v1/subscriptions/{sub['id']}/renewals").json()
        self.assertEqual(hist["total_count"], 2)
        self.assertEqual(hist["total_spent"], 192.0)
        # Only latest record can revert
        by_id = {r["id"]: r for r in hist["records"]}
        self.assertFalse(by_id[resp.json()["record"]["id"]]["can_revert_billing_date"])
        self.assertTrue(by_id[resp2.json()["record"]["id"]]["can_revert_billing_date"])

    def test_renew_rejects_non_active_subscriptions(self) -> None:
        trial_sub = self._create_sub(status="trial", next_billing_date="2027-01-01")
        resp = self.client.post(
            f"/api/v1/subscriptions/{trial_sub['id']}/renew",
            json={"mode": "cycle"},
        )
        self.assertEqual(resp.status_code, 400)

    def test_edit_renewal_record_and_delete_with_atomic_rollback(self) -> None:
        sub = self._create_sub(next_billing_date="2027-01-01")
        r1 = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={"mode": "duration", "period_count": 2, "period_unit": "month", "amount": 20.0},
        ).json()["record"]
        r2 = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={"mode": "duration", "period_count": 1, "period_unit": "month", "amount": 10.0},
        ).json()["record"]

        # Edit metadata of r2 — must NOT mutate subscription.next_billing_date
        patch = self.client.patch(
            f"/api/v1/subscriptions/{sub['id']}/renewals/{r2['id']}",
            json={"amount": 15.0, "notes": "Adjusted amount", "payment_method_id": self.pm_alipay.id},
        )
        self.assertEqual(patch.status_code, 200, patch.text)
        self.assertEqual(patch.json()["amount"], 15.0)
        self.assertEqual(patch.json()["payment_method_name"], "Alipay")

        # Trying to revert older record r1 must fail with 409
        bad_del = self.client.delete(
            f"/api/v1/subscriptions/{sub['id']}/renewals/{r1['id']}?revert_billing_date=true"
        )
        self.assertEqual(bad_del.status_code, 409)

        # Deleting latest record r2 with revert_billing_date=true rolls back 2027-04-01 -> 2027-03-01
        ok_del = self.client.delete(
            f"/api/v1/subscriptions/{sub['id']}/renewals/{r2['id']}?revert_billing_date=true"
        )
        self.assertEqual(ok_del.status_code, 200, ok_del.text)
        self.assertTrue(ok_del.json()["reverted"])
        self.assertEqual(ok_del.json()["subscription"]["next_billing_date"], "2027-03-01")

        # Now r1 IS the latest record and matches sub.next_billing_date == 2027-03-01
        hist = self.client.get(f"/api/v1/subscriptions/{sub['id']}/renewals").json()
        self.assertEqual(hist["total_count"], 1)
        self.assertTrue(hist["records"][0]["can_revert_billing_date"])

        # Deleting without revert leaves next_billing_date unchanged
        del_no_rev = self.client.delete(
            f"/api/v1/subscriptions/{sub['id']}/renewals/{r1['id']}?revert_billing_date=false"
        )
        self.assertEqual(del_no_rev.status_code, 200)
        self.assertFalse(del_no_rev.json()["reverted"])
        self.assertEqual(del_no_rev.json()["subscription"]["next_billing_date"], "2027-03-01")

    def test_cross_user_isolation(self) -> None:
        sub = self._create_sub(next_billing_date="2027-01-01")
        rec = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={"mode": "cycle"},
        ).json()["record"]

        self.active_user = self.other_user
        self.assertEqual(
            self.client.get(f"/api/v1/subscriptions/{sub['id']}/renewals").status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub['id']}/renew", json={"mode": "cycle"}
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/subscriptions/{sub['id']}/renewals/{rec['id']}",
                json={"notes": "hack"},
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/v1/subscriptions/{sub['id']}/renewals/{rec['id']}"
            ).status_code,
            404,
        )

    def test_payment_method_deletion_preserves_snapshot_name(self) -> None:
        sub = self._create_sub(payment_method_id=self.pm_visa.id, next_billing_date="2027-01-01")
        self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={"mode": "cycle", "payment_method_id": self.pm_alipay.id},
        )
        # Alipay is not referenced by any Subscription, so it can be deleted
        del_pm = self.client.delete(f"/api/v1/payment-methods/{self.pm_alipay.id}")
        self.assertEqual(del_pm.status_code, 204, del_pm.text)

        hist = self.client.get(f"/api/v1/subscriptions/{sub['id']}/renewals").json()
        self.assertEqual(hist["total_count"], 1)
        self.assertIsNone(hist["records"][0]["payment_method_id"])
        self.assertEqual(hist["records"][0]["payment_method_name"], "Alipay")

    def test_auto_renewal_writes_ledger_atomically_and_is_idempotent(self) -> None:
        sub = Subscription(
            user_id=self.user.id,
            name="Auto Monthly",
            price=30.0,
            currency="CNY",
            cycle_count=1,
            cycle_unit=CycleUnit.month,
            payment_method_id=self.pm_visa.id,
            status=SubscriptionStatus.active,
            start_date=date(2026, 8, 1),
            next_billing_date=date(2026, 10, 1),
            acknowledged_billing_date=date(2026, 10, 1),
            auto_renew=True,
        )
        self.db.add(sub)
        self.db.commit()
        self.db.refresh(sub)

        # Simulate catching up 2 cycles (Oct 1 and Nov 1) as of Nov 15
        renewed_count = process_renewals(self.db, today=date(2026, 11, 15))
        self.assertEqual(renewed_count, 1)

        self.db.refresh(sub)
        self.assertEqual(sub.next_billing_date, date(2026, 12, 1))
        self.assertIsNone(sub.acknowledged_billing_date)

        records = (
            self.db.query(RenewalRecord)
            .filter(RenewalRecord.subscription_id == sub.id)
            .order_by(RenewalRecord.id.asc())
            .all()
        )
        self.assertEqual(len(records), 2)
        self.assertEqual(records[0].source, RenewalSource.auto)
        self.assertEqual(records[0].paid_at, date(2026, 10, 1))
        self.assertEqual(records[0].previous_billing_date, date(2026, 10, 1))
        self.assertEqual(records[0].new_billing_date, date(2026, 11, 1))
        self.assertEqual(records[0].payment_method_name, "Visa")
        self.assertEqual(records[1].paid_at, date(2026, 11, 1))
        self.assertEqual(records[1].new_billing_date, date(2026, 12, 1))

        # Running again on the same date is a no-op (no duplicate records)
        self.assertEqual(process_renewals(self.db, today=date(2026, 11, 15)), 0)
        self.assertEqual(
            self.db.query(RenewalRecord).filter(RenewalRecord.subscription_id == sub.id).count(),
            2,
        )

    def test_deleting_subscription_cascades_renewal_records(self) -> None:
        sub = self._create_sub(next_billing_date="2027-01-01")
        self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/renew",
            json={"mode": "cycle"},
        )
        self.assertEqual(
            self.db.query(RenewalRecord).filter(RenewalRecord.subscription_id == sub["id"]).count(),
            1,
        )
        resp = self.client.delete(f"/api/v1/subscriptions/{sub['id']}")
        self.assertEqual(resp.status_code, 204)
        self.db.expire_all()
        self.assertEqual(
            self.db.query(RenewalRecord).filter(RenewalRecord.subscription_id == sub["id"]).count(),
            0,
        )


if __name__ == "__main__":
    unittest.main()
