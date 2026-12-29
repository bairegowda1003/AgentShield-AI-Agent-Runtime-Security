from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR
from app.models.policy import PolicyAssignment, PolicyDecision, SecurityPolicy, ToolAuthorization
from app.schemas.agent import AgentRegisterRequest
from app.schemas.policy import (
    PolicyAssignmentCreateRequest,
    PolicyCreateRequest,
    PolicyDefinitionSchema,
    PolicyEvaluateRequest,
    PolicyRuleSchema,
    ToolAuthorizeRequest,
)
from app.schemas.common import PolicyDecisionType, SupportedToolAction
from app.services import agent_service, policy_service


def _gen_keypair():
    priv = Ed25519PrivateKey.generate()
    pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    return priv, pem


def test_alembic_0003_upgrade_downgrade_roundtrip(tmp_path: Path, monkeypatch) -> None:
    temp_db = tmp_path / "alembic_phase2c.db"
    db_url = f"sqlite:///{temp_db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)

    import app.core.config as cfg_mod

    monkeypatch.setattr(cfg_mod.settings, "database_url", db_url)

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    command.upgrade(alembic_cfg, "20261227_0003")
    with sqlite3.connect(temp_db) as conn:
        tables = {
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert {
            "alembic_version",
            "system_metadata",
            "agents",
            "security_policies",
            "policy_assignments",
            "tool_authorizations",
            "policy_decisions",
        }.issubset(tables)
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("20261227_0003",)

    command.downgrade(alembic_cfg, "20261226_0002")
    with sqlite3.connect(temp_db) as conn:
        tables_down = {
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert "agents" in tables_down
        assert "security_policies" not in tables_down
        assert "policy_decisions" not in tables_down

    command.upgrade(alembic_cfg, "20261227_0003")
    with sqlite3.connect(temp_db) as conn:
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("20261227_0003",)


def test_policy_fk_cascades_and_unknown_agent_decision_persistence(
    db_session: Session,
    test_settings,
) -> None:
    import base64

    priv, pem = _gen_keypair()
    created_agent = agent_service.register_agent(
        db_session,
        AgentRegisterRequest(
            name="Cascade Policy Agent",
            slug="cascade-policy-agent",
            purpose="Verify cascade deletes on assignments and tool authorizations.",
            owner="SecOps",
            department="Security",
            model_provider="Ollama",
            model_name="llama3.2:1b",
            public_key_pem=pem,
            assigned_tools=["web_search"],
            requested_permissions=["search:public_web"],
            permissions_summary="Read-only public web lookup.",
            risk_tier="LOW",
        ),
    )
    ch = agent_service.create_agent_challenge(db_session, test_settings, created_agent.id)
    sig = base64.b64encode(priv.sign(ch.challenge.encode("utf-8"))).decode("ascii")
    from app.schemas.agent import AgentVerifyRequest

    agent_service.verify_agent_challenge(
        db_session,
        created_agent.id,
        AgentVerifyRequest(challenge_id=ch.challenge_id, challenge=ch.challenge, signature=sig),
    )

    policy = policy_service.create_policy(
        db_session,
        PolicyCreateRequest(
            policy_key="cascade-pol",
            name="Cascade Policy",
            description="Policy used to verify FK cascades.",
            priority=10,
            policy_definition=PolicyDefinitionSchema(
                rules=[
                    PolicyRuleSchema(
                        rule_id="r-allow",
                        effect=PolicyDecisionType.ALLOW,
                        description="Allow web search on public docs",
                        agents=["cascade-policy-agent"],
                        tools=["web_search"],
                        actions=[SupportedToolAction.SEARCH],
                        resources=["docs/public/"],
                        scopes=["search:public_web"],
                    )
                ]
            ),
        ),
    )
    policy_service.assign_policy_to_agent(
        db_session,
        policy.id,
        PolicyAssignmentCreateRequest(agent_id=created_agent.id),
    )
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=created_agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="test-admin",
    )

    # Unknown agent evaluation persists PolicyDecision cleanly without FK errors
    unknown_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id="agt_nonexistent_unknown",
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/faq",
            requested_scope="search:public_web",
        ),
        request_id="req-unknown-1",
    )
    assert unknown_res.decision == PolicyDecisionType.DENY
    assert unknown_res.reason_code == "AGENT_NOT_FOUND"
    assert db_session.execute(text("SELECT COUNT(*) FROM policy_decisions")).scalar_one() == 1

    # Deleting SecurityPolicy cascades cleanly to PolicyAssignment
    pol_row = db_session.get(SecurityPolicy, policy.id)
    assert pol_row is not None
    db_session.delete(pol_row)
    db_session.commit()
    assert db_session.execute(text("SELECT COUNT(*) FROM policy_assignments")).scalar_one() == 0
    assert db_session.execute(text("SELECT COUNT(*) FROM tool_authorizations")).scalar_one() == 1
