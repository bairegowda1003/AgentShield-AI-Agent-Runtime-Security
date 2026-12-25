"""Phase 2A foundation system metadata table

Revision ID: 20261225_0001
Revises:
Create Date: 2026-12-25 20:40:00
"""

from datetime import datetime, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261225_0001"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    metadata_table = op.create_table(
        "system_metadata",
        sa.Column("key", sa.String(length=100), nullable=False),
        sa.Column("value", sa.String(length=500), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_system_metadata")),
    )

    now = datetime.now(timezone.utc)
    op.bulk_insert(
        metadata_table,
        [
            {
                "key": "schema_phase",
                "value": "phase_2a_foundation",
                "description": "Current AgentShield database migration phase.",
                "updated_at": now,
            },
            {
                "key": "authoritative_policy_mode",
                "value": "deterministic_only",
                "description": "Security authorization uses deterministic policy evaluation; LLMs never authorize actions.",
                "updated_at": now,
            },
            {
                "key": "control_plane_version",
                "value": "0.1.0",
                "description": "FastAPI control plane foundation API version.",
                "updated_at": now,
            },
        ],
    )


def downgrade() -> None:
    op.drop_table("system_metadata")
