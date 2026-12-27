from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR, Settings
from app.db.base import Base
from app.db.session import build_engine
from app.models.agent import Agent
from app.schemas.agent import AgentRegisterRequest
from app.security.ed25519_identity import parse_and_canonicalize_ed25519_public_key
from app.services.agent_service import register_agent

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat


def _gen_spki_pem() -> str:
    priv = Ed25519PrivateKey.generate()
    return priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")


def test_sqlite_cascade_deletes_agent_children(db_session: Session) -> None:
    pem = _gen_spki_pem()
    req = AgentRegisterRequest(
        name="Cascade Probe Agent",
        slug="cascade-probe-agent",
        purpose="Verify foreign-key cascade behavior on SQLite.",
        owner="Security Team",
        department="AppSec",
        model_provider="Ollama",
        model_name="llama3.2:1b",
        public_key_pem=pem,
        assigned_tools=["web_search", "kb_public_lookup"],
        requested_permissions=["search:public_web"],
        permissions_summary="Read-only public web and knowledge base lookup.",
        risk_tier="LOW",
    )
    created = register_agent(db_session, req)

    agent = db_session.get(Agent, created.id)
    assert agent is not None
    db_session.delete(agent)
    db_session.commit()

    assert db_session.execute(text("SELECT COUNT(*) FROM agent_tools")).scalar_one() == 0
    assert db_session.execute(text("SELECT COUNT(*) FROM agent_lifecycle_events")).scalar_one() == 0
    assert db_session.execute(text("SELECT COUNT(*) FROM agent_identity_challenges")).scalar_one() == 0


def test_alembic_0002_upgrade_downgrade_roundtrip(tmp_path: Path, monkeypatch) -> None:
    temp_db = tmp_path / "alembic_roundtrip.db"
    db_url = f"sqlite:///{temp_db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)

    # Refresh module-level config used by alembic env.py cleanly for isolated test DB
    import app.core.config as cfg_mod

    monkeypatch.setattr(cfg_mod.settings, "database_url", db_url)

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    command.upgrade(alembic_cfg, "20261226_0002")
    with sqlite3.connect(temp_db) as conn:
        tables = {
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        assert {
            "alembic_version",
            "system_metadata",
            "agents",
            "agent_identity_challenges",
            "agent_tools",
            "agent_lifecycle_events",
        }.issubset(tables)
        rev = conn.execute("SELECT version_num FROM alembic_version").fetchone()
        assert rev == ("20261226_0002",)

    command.downgrade(alembic_cfg, "20261225_0001")
    with sqlite3.connect(temp_db) as conn:
        tables_after_down = {
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        assert "system_metadata" in tables_after_down
        assert "agents" not in tables_after_down

    command.upgrade(alembic_cfg, "20261226_0002")
    with sqlite3.connect(temp_db) as conn:
        rev_final = conn.execute("SELECT version_num FROM alembic_version").fetchone()
        assert rev_final == ("20261226_0002",)
