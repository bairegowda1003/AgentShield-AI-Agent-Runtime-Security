import logging
import re

REDACTED_LOG_NAMESPACES: tuple[str, ...] = (
    "agentshield",
    "uvicorn",
    "uvicorn.error",
    "uvicorn.access",
    "sqlalchemy",
    "sqlalchemy.engine",
)


class SensitiveRedactionFilter(logging.Filter):
    """Mask bearer tokens, passwords, API keys, and DSN credentials in emitted logs."""

    _PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
        (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
        (
            re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"),
            "[REDACTED_JWT]",
        ),
        (re.compile(r"agsp_[a-z0-9_]+\.[A-Za-z0-9_-]+"), "[REDACTED_PEP_TOKEN]"),
        (re.compile(r"scrypt\$\d+\$\d+\$\d+\$[^\s]+"), "[REDACTED_PASSWORD_HASH]"),
        (
            re.compile(r"([a-zA-Z][a-zA-Z0-9+.\-]*://)([^:/@\s]+):([^@\s]+)@"),
            r"\1[REDACTED]:[REDACTED]@",
        ),
        (
            re.compile(
                r"((?:password|secret|api_key|token|x-pep-token|x-bootstrap-token|issuedToken|issued_token)\s*[:=]\s*)([^\s,;]+)",
                re.IGNORECASE,
            ),
            r"\1[REDACTED]",
        ),
    )

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        for pattern, replacement in self._PATTERNS:
            message = pattern.sub(replacement, message)
        record.msg = message
        record.args = ()
        return True


def _attach_filter_once(
    target: logging.Logger | logging.Handler,
    redactor: SensitiveRedactionFilter,
) -> None:
    if not any(isinstance(existing, SensitiveRedactionFilter) for existing in target.filters):
        target.addFilter(redactor)


def install_redaction_filters(
    namespaces: tuple[str, ...] = REDACTED_LOG_NAMESPACES,
) -> SensitiveRedactionFilter:
    """Attach SensitiveRedactionFilter once across handlers and target logger namespaces."""
    redactor = SensitiveRedactionFilter()

    root_logger = logging.getLogger()
    _attach_filter_once(root_logger, redactor)
    for handler in root_logger.handlers:
        _attach_filter_once(handler, redactor)

    for namespace in namespaces:
        logger = logging.getLogger(namespace)
        _attach_filter_once(logger, redactor)
        for handler in logger.handlers:
            _attach_filter_once(handler, redactor)

    return redactor


def configure_logging(level: str = "INFO") -> None:
    """Configure application logging with sensitive credential masking across handlers."""
    app_logger = logging.getLogger("agentshield")
    app_logger.setLevel(getattr(logging, level.upper(), logging.INFO))
    if not app_logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(
            logging.Formatter("%(asctime)s | %(levelname)s | %(name)s | %(message)s")
        )
        app_logger.addHandler(handler)

    install_redaction_filters()
