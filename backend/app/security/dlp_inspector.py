from dataclasses import dataclass
import re
from typing import Any

from app.schemas.common import DlpAction

DLP_LIMITATION_DISCLAIMER = (
    "Pattern-based DLP inspection identifies common PII and secret formats deterministically; "
    "regex rules cannot guarantee 100% detection of arbitrary unstructured or obfuscated sensitive data."
)


@dataclass(frozen=True)
class DlpPatternSpec:
    rule_id: str
    category: str
    pattern: re.Pattern[str]
    action_override: DlpAction | None
    replacement: str


@dataclass(frozen=True)
class DlpFinding:
    rule_id: str
    category: str
    location: str
    field_path: str
    action: DlpAction
    masked_preview: str


_SUSPICIOUS_SECRET_FIELD_KEYS = frozenset(
    {
        "password",
        "passwd",
        "secret",
        "clientsecret",
        "apikey",
        "accesstoken",
        "refreshtoken",
        "privatekey",
        "bearer",
        "token",
        "authorization",
    }
)

_SAFE_PLACEHOLDERS = frozenset({"placeholder", "example", "redacted", "[redacted]", "none", "n/a", "test-only"})

_DLP_ACTION_PRIORITY: dict[DlpAction, int] = {
    DlpAction.CLEAN: 0,
    DlpAction.REDACT: 1,
    DlpAction.REVIEW: 2,
    DlpAction.BLOCK: 3,
}

_DLP_RULES: tuple[DlpPatternSpec, ...] = (
    DlpPatternSpec(
        rule_id="dlp-private-key-pem",
        category="PRIVATE_KEY_MATERIAL",
        pattern=re.compile(
            r"-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----[\s\S]*?-----END(?: [A-Z0-9]+)* PRIVATE KEY-----",
            re.IGNORECASE,
        ),
        action_override=DlpAction.BLOCK,
        replacement="[REDACTED_PRIVATE_KEY]",
    ),
    DlpPatternSpec(
        rule_id="dlp-agentshield-pep-token",
        category="CREDENTIAL_OR_SECRET",
        pattern=re.compile(r"\bagsp_[a-z0-9_]+\.[A-Za-z0-9_-]{12,}\b"),
        action_override=DlpAction.BLOCK,
        replacement="[REDACTED_PEP_TOKEN]",
    ),
    DlpPatternSpec(
        rule_id="dlp-jwt-token",
        category="CREDENTIAL_OR_SECRET",
        pattern=re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
        action_override=DlpAction.BLOCK,
        replacement="[REDACTED_JWT]",
    ),
    DlpPatternSpec(
        rule_id="dlp-api-key-pattern",
        category="CREDENTIAL_OR_SECRET",
        pattern=re.compile(
            r"\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})\b"
        ),
        action_override=DlpAction.BLOCK,
        replacement="[REDACTED_API_KEY]",
    ),
    DlpPatternSpec(
        rule_id="dlp-bearer-header",
        category="CREDENTIAL_OR_SECRET",
        pattern=re.compile(r"\bBearer\s+[A-Za-z0-9\-._~+/]{12,}=*", re.IGNORECASE),
        action_override=DlpAction.BLOCK,
        replacement="Bearer [REDACTED]",
    ),
    DlpPatternSpec(
        rule_id="dlp-aadhaar-like",
        category="GOVT_ID_AADHAAR_LIKE",
        pattern=re.compile(r"(?<!\d)[2-9]\d{3}[\s-]\d{4}[\s-]\d{4}(?!\d)|\b[2-9]\d{11}\b"),
        action_override=None,
        replacement="[REDACTED_AADHAAR_ID]",
    ),
    DlpPatternSpec(
        rule_id="dlp-pan-like",
        category="GOVT_ID_PAN_LIKE",
        pattern=re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b"),
        action_override=None,
        replacement="[REDACTED_PAN_ID]",
    ),
    DlpPatternSpec(
        rule_id="dlp-email-address",
        category="PII_EMAIL",
        pattern=re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
        action_override=None,
        replacement="[REDACTED_EMAIL]",
    ),
    DlpPatternSpec(
        rule_id="dlp-phone-number",
        category="PII_PHONE",
        pattern=re.compile(
            r"(?<!\w)(?:\+\d{1,3}[\s-]?\d{3,5}[\s-]?\d{3,4}[\s-]?\d{3,4}|(?:\(\d{3}\)|\b\d{3})[\s-]\d{3}[\s-]\d{4})\b"
        ),
        action_override=None,
        replacement="[REDACTED_PHONE]",
    ),
)


def _mask_match(value: str) -> str:
    """Create a masked preview without exposing raw secrets or PII."""
    compact = " ".join(value.split())
    if len(compact) <= 6:
        return "***"
    return f"{compact[:2]}***{compact[-2:]}"


def _norm_key(key: str) -> str:
    return re.sub(r"[^a-z0-9]", "", key.lower())


def inspect_payload_for_dlp(
    payload: Any,
    *,
    location: str,
    default_pii_action: DlpAction = DlpAction.REDACT,
) -> tuple[DlpAction, list[DlpFinding], Any]:
    """
    Recursively inspect request or tool output payload for sensitive data and secrets.
    Returns (highest_severity_action, sanitized_findings, redacted_copy).
    Never mutates the input in place and never records raw sensitive matches.
    """
    findings: list[DlpFinding] = []
    highest_action = DlpAction.CLEAN

    def _upgrade_action(candidate: DlpAction) -> None:
        nonlocal highest_action
        if _DLP_ACTION_PRIORITY[candidate] > _DLP_ACTION_PRIORITY[highest_action]:
            highest_action = candidate

    def _scan_string(text: str, field_path: str) -> str:
        updated = text
        for spec in _DLP_RULES:
            matches = list(spec.pattern.finditer(updated))
            if not matches:
                continue
            action = spec.action_override if spec.action_override is not None else default_pii_action
            _upgrade_action(action)
            for match in matches[:5]:
                findings.append(
                    DlpFinding(
                        rule_id=spec.rule_id,
                        category=spec.category,
                        location=location,
                        field_path=field_path,
                        action=action,
                        masked_preview=_mask_match(match.group(0)),
                    )
                )
            updated = spec.pattern.sub(spec.replacement, updated)
        return updated

    def _walk(node: Any, field_path: str, current_key: str | None = None) -> Any:
        if isinstance(node, dict):
            out: dict[str, Any] = {}
            for k, v in node.items():
                key_str = str(k)
                child_path = f"{field_path}.{key_str}" if field_path else key_str
                if (
                    _norm_key(key_str) in _SUSPICIOUS_SECRET_FIELD_KEYS
                    and isinstance(v, str)
                    and v.strip()
                    and v.strip().lower() not in _SAFE_PLACEHOLDERS
                ):
                    _upgrade_action(DlpAction.BLOCK)
                    findings.append(
                        DlpFinding(
                            rule_id="dlp-sensitive-field-key",
                            category="CREDENTIAL_OR_SECRET",
                            location=location,
                            field_path=child_path,
                            action=DlpAction.BLOCK,
                            masked_preview=_mask_match(v),
                        )
                    )
                    out[key_str] = "[REDACTED_CREDENTIAL]"
                else:
                    out[key_str] = _walk(v, child_path, current_key=key_str)
            return out
        if isinstance(node, list):
            return [_walk(item, f"{field_path}[{idx}]", current_key=current_key) for idx, item in enumerate(node)]
        if isinstance(node, str):
            return _scan_string(node, field_path or "root")
        return node

    redacted = _walk(payload, "")
    return highest_action, findings, redacted
