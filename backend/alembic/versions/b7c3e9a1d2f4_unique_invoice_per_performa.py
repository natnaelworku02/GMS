"""one invoice per proforma

Revision ID: b7c3e9a1d2f4
Revises: a3d9e72f4c11
"""

from typing import Sequence, Union

from alembic import context, op


revision: str = "b7c3e9a1d2f4"
down_revision: Union[str, Sequence[str], None] = "a3d9e72f4c11"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    duplicates = []
    if not context.is_offline_mode():
        duplicates = op.get_bind().exec_driver_sql(
            "SELECT performa_id FROM invoices GROUP BY performa_id HAVING COUNT(*) > 1"
        ).fetchall()
    if duplicates:
        raise RuntimeError(
            "Some proformas have more than one invoice. Resolve the duplicates "
            "before applying this migration."
        )
    op.create_unique_constraint("uq_invoices_performa_id", "invoices", ["performa_id"])


def downgrade() -> None:
    op.drop_constraint("uq_invoices_performa_id", "invoices", type_="unique")
