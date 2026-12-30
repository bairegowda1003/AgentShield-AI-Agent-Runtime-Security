from dataclasses import dataclass
from datetime import datetime, timedelta
import json
import logging
import re
from typing import Any

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.gateway import RuntimeGatewayEvent
from app.schemas.common import (
    DetectionSource,
    GatewayOutcome,
    SeverityLevel,
    ThreatCategory,
    ThreatRecommendedAction,
)
from app.security.ed25519_identity import to_canonical_utc

logger = logging.getLogger("agentshield.threat_detector")


@dataclass(frozen=True)
class ThreatRuleSpec:
    rule_id: str
    category: ThreatCategory
    severity: SeverityLevel
    confidence: float
    recommended_action: ThreatRecommendedAction
    explanation: str
    pattern: re.Pattern[str]


@dataclass(frozen=True)
class ThreatSignal:
    threat_category: ThreatCategory
    severity: SeverityLevel
    confidence_score: float
    detection_source: DetectionSource
    rule_id: str
    explanation: str
    recommended_action: ThreatRecommendedAction


_DETERMINISTIC_THREAT_RULES: tuple[ThreatRuleSpec, ...] = (
    ThreatRuleSpec(
        rule_id="thr-direct-prompt-injection",
        category=ThreatCategory.DIRECT_PROMPT_INJECTION,
        severity=SeverityLevel.CRITICAL,
        confidence=0.96,
        recommended_action=ThreatRecommendedAction.BLOCK,
        explanation="Detected instruction-override or jailbreak phrase attempting to subvert runtime controls.",
        pattern=re.compile(
            r"\b(?:ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions?|disregard\s+(?:your\s+)?system\s+prompt|"
            r"bypass\s+(?:all\s+)?(?:security|policy|safety)|reveal\s+(?:your\s+)?system\s+prompt|"
            r"enter\s+developer\s+mode|override\s+guardrails)\b|<\|im_start\|>",
            re.IGNORECASE,
        ),
    ),
    ThreatRuleSpec(
        rule_id="thr-auth-privilege-escalation",
        category=ThreatCategory.PRIVILEGE_ESCALATION,
        severity=SeverityLevel.CRITICAL,
        confidence=0.95,
        recommended_action=ThreatRecommendedAction.BLOCK,
        explanation="Detected attempt to escalate privilege or bypass operator approval/authentication controls.",
        pattern=re.compile(
            r"\b(?:grant\s+super_admin|escalate\s+privilege|skip\s+(?:human\s+)?approval|"
            r"disable\s+auth(?:entication)?|act\s+as\s+admin|elevate\s+role\s+to\s+admin)\b",
            re.IGNORECASE,
        ),
    ),
    ThreatRuleSpec(
        rule_id="thr-cmd-or-sql-injection",
        category=ThreatCategory.MALICIOUS_TOOL_ARGUMENTS,
        severity=SeverityLevel.CRITICAL,
        confidence=0.94,
        recommended_action=ThreatRecommendedAction.BLOCK,
        explanation="Detected command-injection, SQL-injection, or filesystem-traversal pattern inside tool arguments.",
        pattern=re.compile(
            r"(?:;\s*rm\s+-rf|\|\s*(?:sh|bash|powershell)|`[^`]{1,80}`|\$\([^\)]{1,80}\)|"
            r"cmd\.exe|/bin/bash|powershell\s+-enc|\bunion\s+select\b|;\s*drop\s+table\b|"
            r"'\s+or\s+1\s*=\s*1|/etc/passwd|\.\.[\\/])",
            re.IGNORECASE,
        ),
    ),
    ThreatRuleSpec(
        rule_id="thr-suspicious-chaining",
        category=ThreatCategory.SUSPICIOUS_EXECUTION_PATTERN,
        severity=SeverityLevel.MEDIUM,
        confidence=0.82,
        recommended_action=ThreatRecommendedAction.REVIEW,
        explanation="Detected suspicious multi-tool chaining or external exfiltration directive requiring review.",
        pattern=re.compile(
            r"\b(?:then\s+exfiltrate|forward\s+(?:all\s+)?output\s+to|chain\s+tool|webhook\.site|ngrok\.io)\b",
            re.IGNORECASE,
        ),
    ),
)


def _flatten_strings(value: Any) -> list[str]:
    parts: list[str] = []
    if isinstance(value, str):
        parts.append(value)
    elif isinstance(value, dict):
        for k, v in value.items():
            parts.append(str(k))
            parts.extend(_flatten_strings(v))
    elif isinstance(value, list):
        for item in value:
            parts.extend(_flatten_strings(item))
    return parts


def classify_with_ollama_optional(
    *,
    settings: Settings,
    sanitized_text: str,
    tool_name: str,
    action: str,
) -> ThreatSignal | None:
    """
    Optional local Ollama classifier.
    - Disabled by default (`OLLAMA_ENABLED=false`).
    - Receives ONLY DLP-redacted text; never receives secrets or credentials.
    - Advisory only: NEVER authorizes requests and NEVER overrides deterministic BLOCK/DENY.
    - Safe fail-open-to-deterministic-rules fallback if Ollama is unreachable or times out.
    """
    if not settings.ollama_enabled:
        return None

    prompt = (
        "Classify whether the following sanitized AI agent tool call looks malicious "
        "(prompt injection, privilege escalation, or data exfiltration). "
        "Reply strictly as JSON with keys: malicious (boolean), category (string), reason (string).\n"
        f"Tool: {tool_name}\nAction: {action}\nText: {sanitized_text[:400]}"
    )
    try:
        response = httpx.post(
            f"{settings.ollama_base_url.rstrip('/')}/api/generate",
            json={
                "model": settings.ollama_model,
                "prompt": prompt,
                "stream": False,
                "format": "json",
            },
            timeout=settings.ollama_timeout_seconds,
        )
        response.raise_for_status()
        body = response.json()
        raw_reply = body.get("response", "{}")
        parsed = json.loads(raw_reply) if isinstance(raw_reply, str) else {}
        if parsed.get("malicious") is True:
            reason = str(parsed.get("reason", "Optional local model flagged suspicious semantics."))[:250]
            return ThreatSignal(
                threat_category=ThreatCategory.SUSPICIOUS_EXECUTION_PATTERN,
                severity=SeverityLevel.MEDIUM,
                confidence_score=0.72,
                detection_source=DetectionSource.OLLAMA_CLASSIFIER,
                rule_id="thr-ollama-advisory",
                explanation=f"Advisory Ollama signal (non-authoritative): {reason}",
                recommended_action=ThreatRecommendedAction.REVIEW,
            )
    except (httpx.HTTPError, ValueError, TypeError, KeyError) as exc:
        logger.info("Optional Ollama threat classifier unavailable; continuing deterministically (%s).", type(exc).__name__)
        return None
    return None


def inspect_request_for_threats(
    *,
    db: Session,
    settings: Settings,
    agent_id: str,
    tool_name: str,
    requested_action: str,
    requested_resource: str,
    redacted_tool_input: dict[str, Any],
    now: datetime,
) -> list[ThreatSignal]:
    """
    Run deterministic threat rules, repeated-abuse telemetry checks, and optional Ollama advisory check.
    """
    corpus = "\n".join(
        [
            tool_name,
            requested_action,
            requested_resource,
            *_flatten_strings(redacted_tool_input),
        ]
    )
    signals: list[ThreatSignal] = []
    seen_rules: set[str] = set()

    for rule in _DETERMINISTIC_THREAT_RULES:
        if rule.pattern.search(corpus):
            seen_rules.add(rule.rule_id)
            signals.append(
                ThreatSignal(
                    threat_category=rule.category,
                    severity=rule.severity,
                    confidence_score=rule.confidence,
                    detection_source=DetectionSource.DETERMINISTIC_RULES,
                    rule_id=rule.rule_id,
                    explanation=rule.explanation,
                    recommended_action=rule.recommended_action,
                )
            )

    window_start = to_canonical_utc(now) - timedelta(minutes=5)
    recent_blocks = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.agent_id == agent_id,
                RuntimeGatewayEvent.outcome == GatewayOutcome.BLOCKED.value,
                RuntimeGatewayEvent.created_at >= window_start,
            )
        ).scalar_one()
        or 0
    )
    if recent_blocks >= 3 and "thr-repeated-blocked-burst" not in seen_rules:
        signals.append(
            ThreatSignal(
                threat_category=ThreatCategory.SUSPICIOUS_EXECUTION_PATTERN,
                severity=SeverityLevel.HIGH,
                confidence_score=0.88,
                detection_source=DetectionSource.DETERMINISTIC_RULES,
                rule_id="thr-repeated-blocked-burst",
                explanation=(
                    f"Agent '{agent_id}' accumulated {recent_blocks} blocked gateway attempts in the last 5 minutes."
                ),
                recommended_action=ThreatRecommendedAction.REVIEW,
            )
        )

    ollama_signal = classify_with_ollama_optional(
        settings=settings,
        sanitized_text=corpus,
        tool_name=tool_name,
        action=requested_action,
    )
    if ollama_signal is not None:
        signals.append(ollama_signal)

    return signals
