import io
import logging

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.logging import (
    REDACTED_LOG_NAMESPACES,
    SensitiveRedactionFilter,
    configure_logging,
    install_redaction_filters,
)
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

    filt = SensitiveRedactionFilter()
    rec = logging.LogRecord(
        name="agentshield.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Authorization: Bearer synthetic_test_tok password=synthetic_pw postgresql+psycopg://u:pw@host:5432/db",
        args=(),
        exc_info=None,
    )
    assert filt.filter(rec) is True
    assert "synthetic_test_tok" not in str(rec.msg)
    assert "synthetic_pw" not in str(rec.msg)
    assert "u:pw@" not in str(rec.msg)


def test_redaction_filter_protects_app_uvicorn_sqlalchemy_without_duplicates() -> None:
    stream = io.StringIO()
    custom_handlers: list[tuple[logging.Logger, logging.Handler, bool, int]] = []

    try:
        for name in ("agentshield", "uvicorn.error", "uvicorn.access", "sqlalchemy.engine"):
            target_logger = logging.getLogger(name)
            prev_propagate = target_logger.propagate
            prev_level = target_logger.level
            target_logger.propagate = False
            target_logger.setLevel(logging.INFO)
            handler = logging.StreamHandler(stream)
            target_logger.addHandler(handler)
            custom_handlers.append((target_logger, handler, prev_propagate, prev_level))

        configure_logging("INFO")
        configure_logging("INFO")
        install_redaction_filters()

        for namespace in REDACTED_LOG_NAMESPACES:
            logger = logging.getLogger(namespace)
            filter_count = sum(1 for f in logger.filters if isinstance(f, SensitiveRedactionFilter))
            assert filter_count == 1
            for h in logger.handlers:
                h_count = sum(1 for f in h.filters if isinstance(f, SensitiveRedactionFilter))
                assert h_count == 1

        # Emit propagated child log + direct uvicorn + sqlalchemy records
        logging.getLogger("agentshield.child").info("Bearer propagated_tok_99")
        logging.getLogger("uvicorn.error").error("api_key=uvicorn_secret_99")
        logging.getLogger("uvicorn.access").info("token=access_secret_99")
        logging.getLogger("sqlalchemy.engine").warning(
            "Failed connect postgresql+psycopg://dbu:dbsecret99@db.local:5432/app"
        )

        emitted = stream.getvalue()
        assert "propagated_tok_99" not in emitted
        assert "uvicorn_secret_99" not in emitted
        assert "access_secret_99" not in emitted
        assert "dbsecret99" not in emitted
        assert emitted.count("[REDACTED]") >= 5
    finally:
        for target_logger, handler, prev_propagate, prev_level in custom_handlers:
            target_logger.removeHandler(handler)
            target_logger.propagate = prev_propagate
            target_logger.setLevel(prev_level)
            handler.close()
