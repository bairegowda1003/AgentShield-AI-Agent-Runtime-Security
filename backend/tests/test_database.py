from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.logging import SensitiveRedactionFilter
from app.models.system_metadata import SystemMetadata
from app.security.contracts import SECURITY_INVARIANTS


def test_sqlite_foreign_keys_pragma_enabled(db_session: Session) -> None:
    pragma_value = db_session.execute(text("PRAGMA foreign_keys;")).scalar_one()
    assert pragma_value == 1


def test_system_metadata_roundtrip(db_session: Session) -> None:
    row = db_session.execute(
        select(SystemMetadata).where(SystemMetadata.key == "schema_phase")
    ).scalar_one()
    assert row.value == "phase_2a_foundation"


def test_security_invariants_and_log_redaction() -> None:
    assert SECURITY_INVARIANTS.forbid_dynamic_eval is True
    assert SECURITY_INVARIANTS.llm_authoritative_decisions is False
    assert SECURITY_INVARIANTS.fail_closed_by_default is True
    assert SECURITY_INVARIANTS.audit_log_append_only is True

    import logging

    filt = SensitiveRedactionFilter()
    rec = logging.LogRecord(
        name="agentshield.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Authorization: Bearer super_secret_token_123 password=my_db_pass",
        args=(),
        exc_info=None,
    )
    assert filt.filter(rec) is True
    assert "super_secret_token_123" not in str(rec.msg)
    assert "my_db_pass" not in str(rec.msg)
