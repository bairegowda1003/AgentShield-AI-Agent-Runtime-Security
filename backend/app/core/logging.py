import logging
import re


class SensitiveRedactionFilter(logging.Filter):
    """Mask bearer tokens, passwords, and API key parameters in emitted logs."""

    _PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
        (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
        (
            re.compile(
                r"((?:password|secret|api_key|token)\s*[:=]\s*)([^\s,;]+)",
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


def configure_logging(level: str = "INFO") -> None:
    """Configure application logging with sensitive credential masking."""
    root = logging.getLogger("agentshield")
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(
            logging.Formatter("%(asctime)s | %(levelname)s | %(name)s | %(message)s")
        )
        handler.addFilter(SensitiveRedactionFilter())
        root.addHandler(handler)
