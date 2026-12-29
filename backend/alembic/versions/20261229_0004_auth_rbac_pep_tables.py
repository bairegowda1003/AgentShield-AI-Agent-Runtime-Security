"""Phase 2D operator accounts, JWT revocation, and trusted PEP service credentials

Revision ID: 20261229_0004
Revises: 20261227_0003
Create Date: 2026-12-29 12:20:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261229_0004"
down_revision: Union[str, Sequence[str], None] = "20261227_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "operator_accounts",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("email", sa.String(length=180), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("token_version", sa.Integer(), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_operator_accounts")),
        sa.UniqueConstraint("email", name=op.f("uq_operator_accounts_email")),
        sa.UniqueConstraint("username", name=op.f("uq_operator_accounts_username")),
    )
    with op.batch_alter_table("operator_accounts", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_operator_accounts_email"), ["email"], unique=True)
        batch_op.create_index(op.f("ix_operator_accounts_is_active"), ["is_active"], unique=False)
        batch_op.create_index(op.f("ix_operator_accounts_role"), ["role"], unique=False)
        batch_op.create_index(op.f("ix_operator_accounts_username"), ["username"], unique=True)

    op.create_table(
        "revoked_operator_tokens",
        sa.Column("jti", sa.String(length=64), nullable=False),
        sa.Column("operator_id", sa.String(length=36), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["operator_id"],
            ["operator_accounts.id"],
            name=op.f("fk_revoked_operator_tokens_operator_id_operator_accounts"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("jti", name=op.f("pk_revoked_operator_tokens")),
    )
    with op.batch_alter_table("revoked_operator_tokens", schema=None) as batch_op:
        batch_op.create_index(
            op.f("ix_revoked_operator_tokens_expires_at"),
            ["expires_at"],
            unique=False,
        )
        batch_op.create_index(
            op.f("ix_revoked_operator_tokens_operator_id"),
            ["operator_id"],
            unique=False,
        )

    op.create_table(
        "pep_service_credentials",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("service_id", sa.String(length=80), nullable=False),
        sa.Column("description", sa.String(length=300), nullable=False),
        sa.Column("environment", sa.String(length=24), nullable=False),
        sa.Column("credential_id", sa.String(length=40), nullable=False),
        sa.Column("secret_hash", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("issued_by", sa.String(length=120), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pep_service_credentials")),
        sa.UniqueConstraint("credential_id", name=op.f("uq_pep_service_credentials_credential_id")),
        sa.UniqueConstraint("service_id", name=op.f("uq_pep_service_credentials_service_id")),
    )
    with op.batch_alter_table("pep_service_credentials", schema=None) as batch_op:
        batch_op.create_index(
            op.f("ix_pep_service_credentials_credential_id"),
            ["credential_id"],
            unique=True,
        )
        batch_op.create_index(
            op.f("ix_pep_service_credentials_environment"),
            ["environment"],
            unique=False,
        )
        batch_op.create_index(
            op.f("ix_pep_service_credentials_expires_at"),
            ["expires_at"],
            unique=False,
        )
        batch_op.create_index(
            op.f("ix_pep_service_credentials_service_id"),
            ["service_id"],
            unique=True,
        )
        batch_op.create_index(
            op.f("ix_pep_service_credentials_status"),
            ["status"],
            unique=False,
        )


def downgrade() -> None:
    with op.batch_alter_table("pep_service_credentials", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_pep_service_credentials_status"))
        batch_op.drop_index(op.f("ix_pep_service_credentials_service_id"))
        batch_op.drop_index(op.f("ix_pep_service_credentials_expires_at"))
        batch_op.drop_index(op.f("ix_pep_service_credentials_environment"))
        batch_op.drop_index(op.f("ix_pep_service_credentials_credential_id"))
    op.drop_table("pep_service_credentials")

    with op.batch_alter_table("revoked_operator_tokens", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_revoked_operator_tokens_operator_id"))
        batch_op.drop_index(op.f("ix_revoked_operator_tokens_expires_at"))
    op.drop_table("revoked_operator_tokens")

    with op.batch_alter_table("operator_accounts", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_operator_accounts_username"))
        batch_op.drop_index(op.f("ix_operator_accounts_role"))
        batch_op.drop_index(op.f("ix_operator_accounts_is_active"))
        batch_op.drop_index(op.f("ix_operator_accounts_email"))
    op.drop_table("operator_accounts")
