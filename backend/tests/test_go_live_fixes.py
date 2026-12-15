import uuid
from decimal import Decimal

import pytest
import pytest_asyncio
from sqlalchemy import select

from app.auth.models import Role, RolePermission, User
from app.config import Settings
from app.core.security import create_access_token, hash_password
from app.inventory.models import StockEntry, StoreLocation
from app.job_cards.models import JobCard, Owner, Vehicle
from app.notifications.models import Notification
from app.performa.models import Performa
from app.seed import seed_database


@pytest_asyncio.fixture
async def setup(db_session):
    admin_role = Role(name="Admin", is_superadmin=True)
    other_role = Role(name="Other", is_superadmin=False)
    db_session.add_all([admin_role, other_role])
    await db_session.flush()
    db_session.add(RolePermission(role_id=other_role.id, module="backups", can_read=True, can_update=True))
    admin = User(phone="+251900000001", hashed_password=hash_password("Password123!x"), full_name="A", role_id=admin_role.id)
    other = User(phone="+251900000002", hashed_password=hash_password("Password123!x"), full_name="B", role_id=other_role.id)
    owner = Owner(name="C", phone="+251911000000")
    db_session.add_all([admin, other, owner])
    await db_session.flush()
    vehicle = Vehicle(owner_id=owner.id, model="T", type="S", engine_number="E", chassis_number="C", plate_number="P1")
    db_session.add(vehicle)
    await db_session.flush()
    job = JobCard(vehicle_id=vehicle.id, owner_id=owner.id, mileage_km=1, description="d", created_by=admin.id)
    db_session.add(job)
    await db_session.flush()
    performa = Performa(vehicle_id=vehicle.id, job_card_id=job.id, subtotal=Decimal("100"),
                        vat_amount=Decimal("15"), grand_total=Decimal("115"), status="approved")
    note = Notification(role_id=other_role.id, title="x", message="y")
    db_session.add_all([performa, note])
    await db_session.commit()

    def headers(user, role):
        token = create_access_token({"user_id": str(user.id), "role_id": str(role.id)})
        return {"Authorization": f"Bearer {token}"}

    return {
        "admin": headers(admin, admin_role), "other": headers(other, other_role),
        "performa": str(performa.id), "job": str(job.id), "vehicle": str(vehicle.id), "note": str(note.id),
    }


@pytest.mark.asyncio
async def test_only_one_invoice_per_proforma_and_proforma_locks(client, setup):
    h = setup["admin"]
    first = await client.post("/api/v1/invoices/from-performa", json={"performa_id": setup["performa"]}, headers=h)
    second = await client.post("/api/v1/invoices/from-performa", json={"performa_id": setup["performa"]}, headers=h)
    assert first.status_code == 201
    assert second.status_code == 409
    lookup = await client.get(f"/api/v1/invoices/by-performa/{setup['performa']}", headers=h)
    assert lookup.status_code == 200
    rejected = await client.patch(f"/api/v1/performas/{setup['performa']}/status", json={"status": "rejected"}, headers=h)
    assert rejected.status_code == 409


@pytest.mark.asyncio
async def test_negative_amounts_are_rejected(client, setup, db_session):
    h = setup["admin"]
    performa = await client.post("/api/v1/performas/", json={
        "vehicle_id": setup["vehicle"],
        "line_items": [{"type": "labor", "description": "x", "quantity": -3, "unit_price": "100"}],
    }, headers=h)
    assert performa.status_code == 422

    location = StoreLocation(name="Main")
    db_session.add(location)
    await db_session.flush()
    item = await client.post("/api/v1/inventory/items/", json={"part_name": "Oil", "unit_price": "10"}, headers=h)
    item_id = item.json()["id"]
    db_session.add(StockEntry(item_id=uuid.UUID(item_id), store_location_id=location.id, quantity=5))
    await db_session.commit()
    usage = await client.post(f"/api/v1/job-cards/{setup['job']}/inventory-usage", json={
        "item_id": item_id, "store_location_id": str(location.id), "quantity": -100,
    }, headers=h)
    assert usage.status_code == 422


@pytest.mark.asyncio
async def test_long_password_login_fails_cleanly(client, setup):
    response = await client.post("/api/v1/auth/login", json={"phone": "+251900000001", "password": "A1!" + "x" * 100})
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_restore_requires_super_admin(client, setup):
    response = await client.post("/api/v1/backups/restore", json={
        "filename": "gms-x.dump", "confirmation": "RESTORE DATABASE",
    }, headers=setup["other"])
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_cannot_mark_other_peoples_notifications(client, setup):
    response = await client.patch(f"/api/v1/notifications/{setup['note']}/read", headers=setup["admin"])
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_seed_keeps_admin_changes(db_session):
    settings = Settings(
        _env_file=None,
        admin_phone="+251900009000",
        admin_password="Admin-password-123",
        seed_tools_phone="+251900009001",
        seed_tools_password="Tools-password-123",
    )
    await seed_database(db_session, settings)
    tools_user = await db_session.scalar(select(User).where(User.phone == settings.seed_tools_phone))
    tools_user.is_active = False
    tools_role = await db_session.scalar(select(Role).where(Role.name == "Tools Manager"))
    permission = await db_session.scalar(select(RolePermission).where(RolePermission.role_id == tools_role.id))
    permission.can_delete = False
    await db_session.commit()

    await seed_database(db_session, settings)
    await db_session.refresh(tools_user)
    await db_session.refresh(permission)
    assert tools_user.is_active is False
    assert permission.can_delete is False


@pytest.mark.asyncio
async def test_non_admin_can_read_own_role_and_manage_own_profile(client, setup):
    h = setup["other"]
    role = await client.get("/api/v1/auth/me/role", headers=h)
    assert role.status_code == 200
    assert role.json()["name"] == "Other"
    other_roles = await client.get("/api/v1/roles/", headers=h)
    assert other_roles.status_code == 403

    renamed = await client.patch("/api/v1/auth/me", json={"full_name": "New Name"}, headers=h)
    assert renamed.status_code == 200
    assert renamed.json()["full_name"] == "New Name"

    weak = await client.patch("/api/v1/auth/me/password", json={"new_password": "short"}, headers=h)
    assert weak.status_code == 422
    changed = await client.patch("/api/v1/auth/me/password", json={"new_password": "Another-Pass-2026!"}, headers=h)
    assert changed.status_code == 200
    login = await client.post("/api/v1/auth/login", json={"phone": "+251900000002", "password": "Another-Pass-2026!"})
    assert login.status_code == 200
