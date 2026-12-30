from dataclasses import dataclass
from queue import Empty, Queue
import threading
import time
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.gateway import RegisteredTool
from app.schemas.common import SupportedToolAction, ToolExecutionStatus
from app.security.ed25519_identity import generate_entity_id


class ToolInputValidationError(ValueError):
    """Raised when caller input fails strict registered tool schema validation."""


@dataclass(frozen=True)
class ToolExecutionResult:
    status: ToolExecutionStatus
    duration_ms: float
    output: dict[str, Any] | None = None
    error_code: str | None = None
    error_message: str | None = None


_SAFE_KNOWLEDGE_DOCS: dict[str, dict[str, str]] = {
    "policy-guide": {
        "docId": "policy-guide",
        "title": "AgentShield Policy Evaluation Order",
        "summary": "Deterministic evaluation applies DENY > REQUIRE_APPROVAL > ALLOW and fails closed.",
    },
    "audit-chain": {
        "docId": "audit-chain",
        "title": "Tamper-Evident SHA-256 Audit Chain",
        "summary": "Audit records chain SHA-256 digests from a fixed genesis digest using canonical JSON.",
    },
    "gateway-lifecycle": {
        "docId": "gateway-lifecycle",
        "title": "Runtime Security Gateway Lifecycle",
        "summary": "Requests verify PEP auth, identity, grants, threats, DLP, policy, and approvals before execution.",
    },
}


def _handle_doc_lookup(
    tool_input: dict[str, Any], *, action: str, resource: str
) -> dict[str, Any]:
    query = str(tool_input.get("query", "")).strip().lower()
    max_results = int(tool_input.get("maxResults", 3))
    matches = [
        doc
        for key, doc in _SAFE_KNOWLEDGE_DOCS.items()
        if query in key or query in doc["title"].lower() or query in doc["summary"].lower()
    ][:max_results]
    return {
        "mode": "CONTROLLED_DEMO_EXECUTION",
        "tool": "doc_lookup",
        "action": action,
        "resource": resource,
        "matchCount": len(matches),
        "documents": matches,
    }


def _handle_security_status(
    tool_input: dict[str, Any], *, action: str, resource: str
) -> dict[str, Any]:
    component = str(tool_input.get("component", "gateway")).strip()
    return {
        "mode": "CONTROLLED_DEMO_EXECUTION",
        "tool": "security_status",
        "action": action,
        "resource": resource,
        "component": component,
        "posture": "ENFORCING_DETERMINISTIC_PEP",
        "telemetryTimestamp": "runtime-verified",
    }


def _handle_sample_report(
    tool_input: dict[str, Any], *, action: str, resource: str
) -> dict[str, Any]:
    report_type = str(tool_input.get("reportType", "governance-summary"))
    include_metrics = bool(tool_input.get("includeMetrics", True))
    return {
        "mode": "CONTROLLED_DEMO_EXECUTION",
        "tool": "sample_report",
        "action": action,
        "resource": resource,
        "reportType": report_type,
        "includeMetrics": include_metrics,
        "summary": "Generated sanitized governance compliance report artifact.",
    }


def _handle_sim_notify(
    tool_input: dict[str, Any], *, action: str, resource: str
) -> dict[str, Any]:
    channel = str(tool_input.get("channel", "secops-alerts"))
    message = str(tool_input.get("message", ""))
    return {
        "mode": "CONTROLLED_DEMO_EXECUTION",
        "tool": "sim_notify",
        "action": action,
        "resource": resource,
        "channel": channel,
        "delivered": True,
        "note": "Simulated internal notification recorded locally; no external webhook sent.",
        "echoMessage": message,
    }


ToolHandlerFn = Callable[..., dict[str, Any]]

SAFE_TOOL_HANDLERS: dict[str, ToolHandlerFn] = {
    "doc_lookup_v1": _handle_doc_lookup,
    "security_status_v1": _handle_security_status,
    "sample_report_v1": _handle_sample_report,
    "sim_notify_v1": _handle_sim_notify,
    "custom_demo_lookup_v1": _handle_doc_lookup,
}


DEFAULT_DEMO_TOOLS: tuple[dict[str, Any], ...] = (
    {
        "tool_name": "doc_lookup",
        "description": "Controlled demo tool returning static AgentShield security architecture documentation.",
        "category": "knowledge",
        "supported_actions": [SupportedToolAction.READ.value, SupportedToolAction.SEARCH.value],
        "required_scope": "read:docs",
        "handler_key": "doc_lookup_v1",
        "is_active": True,
        "is_demo": True,
        "input_schema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["query"],
            "properties": {
                "query": {"type": "string", "minLength": 1, "maxLength": 200},
                "maxResults": {"type": "integer", "minimum": 1, "maximum": 10},
            },
        },
    },
    {
        "tool_name": "security_status",
        "description": "Controlled demo tool returning sanitized security enforcement posture.",
        "category": "telemetry",
        "supported_actions": [SupportedToolAction.READ.value],
        "required_scope": "read:telemetry",
        "handler_key": "security_status_v1",
        "is_active": True,
        "is_demo": True,
        "input_schema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["component"],
            "properties": {
                "component": {
                    "type": "string",
                    "enum": ["gateway", "policy-engine", "audit-chain", "identity"],
                }
            },
        },
    },
    {
        "tool_name": "sample_report",
        "description": "Controlled demo tool generating non-destructive compliance report metadata.",
        "category": "reporting",
        "supported_actions": [SupportedToolAction.READ.value, SupportedToolAction.WRITE.value],
        "required_scope": "write:reports",
        "handler_key": "sample_report_v1",
        "is_active": True,
        "is_demo": True,
        "input_schema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["reportType"],
            "properties": {
                "reportType": {"type": "string", "minLength": 2, "maxLength": 120},
                "includeMetrics": {"type": "boolean"},
            },
        },
    },
    {
        "tool_name": "sim_notify",
        "description": "Controlled demo tool simulating internal SecOps alert dispatch without external calls.",
        "category": "notification",
        "supported_actions": [SupportedToolAction.SEND.value],
        "required_scope": "notify:alerts",
        "handler_key": "sim_notify_v1",
        "is_active": True,
        "is_demo": True,
        "input_schema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["channel", "message"],
            "properties": {
                "channel": {"type": "string", "minLength": 2, "maxLength": 64},
                "message": {"type": "string", "minLength": 1, "maxLength": 500},
            },
        },
    },
)


def ensure_default_demo_tools_seeded(db: Session) -> None:
    """Idempotently seed controlled demonstration tools when absent."""
    existing = set(db.execute(select(RegisteredTool.tool_name)).scalars().all())
    added = False
    for spec in DEFAULT_DEMO_TOOLS:
        if spec["tool_name"] in existing:
            continue
        db.add(
            RegisteredTool(
                id=generate_entity_id("tol"),
                tool_name=spec["tool_name"],
                description=spec["description"],
                category=spec["category"],
                supported_actions=list(spec["supported_actions"]),
                required_scope=spec["required_scope"],
                input_schema=dict(spec["input_schema"]),
                handler_key=spec["handler_key"],
                is_active=spec["is_active"],
                is_demo=spec["is_demo"],
            )
        )
        added = True
    if added:
        db.flush()


def validate_tool_input(schema: dict[str, Any], payload: Any) -> dict[str, Any]:
    """Validate tool input deterministically against a constrained JSON schema."""
    if not isinstance(payload, dict):
        raise ToolInputValidationError("toolInput must be a JSON object.")

    properties = schema.get("properties")
    if not isinstance(properties, dict):
        raise ToolInputValidationError("Registered tool schema has invalid properties definition.")

    required = schema.get("required") or []
    for req_key in required:
        if req_key not in payload:
            raise ToolInputValidationError(f"Missing required toolInput field '{req_key}'.")

    if schema.get("additionalProperties", False) is False:
        unexpected = sorted(set(payload.keys()) - set(properties.keys()))
        if unexpected:
            raise ToolInputValidationError(
                f"Unexpected toolInput fields rejected: {', '.join(unexpected)}."
            )

    validated: dict[str, Any] = {}
    for key, val in payload.items():
        prop_spec = properties.get(key)
        if not isinstance(prop_spec, dict):
            continue
        expected_type = prop_spec.get("type")
        if expected_type == "string":
            if not isinstance(val, str):
                raise ToolInputValidationError(f"toolInput.{key} must be a string.")
            if any(ord(ch) == 0 for ch in val):
                raise ToolInputValidationError(f"toolInput.{key} cannot contain null bytes.")
            min_len = prop_spec.get("minLength")
            max_len = prop_spec.get("maxLength")
            if min_len is not None and len(val) < int(min_len):
                raise ToolInputValidationError(f"toolInput.{key} length must be >= {min_len}.")
            if max_len is not None and len(val) > int(max_len):
                raise ToolInputValidationError(f"toolInput.{key} length must be <= {max_len}.")
        elif expected_type == "integer":
            if isinstance(val, bool) or not isinstance(val, int):
                raise ToolInputValidationError(f"toolInput.{key} must be an integer.")
            minimum = prop_spec.get("minimum")
            maximum = prop_spec.get("maximum")
            if minimum is not None and val < int(minimum):
                raise ToolInputValidationError(f"toolInput.{key} must be >= {minimum}.")
            if maximum is not None and val > int(maximum):
                raise ToolInputValidationError(f"toolInput.{key} must be <= {maximum}.")
        elif expected_type == "boolean":
            if not isinstance(val, bool):
                raise ToolInputValidationError(f"toolInput.{key} must be a boolean.")
        else:
            raise ToolInputValidationError(
                f"Unsupported schema property type '{expected_type}' for '{key}'."
            )

        allowed_enum = prop_spec.get("enum")
        if isinstance(allowed_enum, list) and val not in allowed_enum:
            raise ToolInputValidationError(
                f"toolInput.{key} must be one of {allowed_enum}."
            )
        validated[key] = val

    return validated


def execute_registered_tool(
    *,
    tool: RegisteredTool,
    validated_input: dict[str, Any],
    action: str,
    resource: str,
    timeout_seconds: float,
) -> ToolExecutionResult:
    """
    Execute an allowlisted safe tool handler inside a bounded timeout wrapper.
    Never imports dynamic code, never executes shell commands, and never uses eval/exec.
    """
    handler = SAFE_TOOL_HANDLERS.get(tool.handler_key)
    if handler is None:
        return ToolExecutionResult(
            status=ToolExecutionStatus.FAILED,
            duration_ms=0.0,
            error_code="UNREGISTERED_HANDLER",
            error_message="Tool handler is not in the server allowlist.",
        )

    result_queue: Queue[tuple[str, Any]] = Queue(maxsize=1)
    started = time.perf_counter()

    def _runner() -> None:
        try:
            out = handler(validated_input, action=action, resource=resource)
            result_queue.put(("ok", out))
        except Exception as exc:  # pragma: no cover - defensive runtime isolation
            result_queue.put(("err", type(exc).__name__))

    worker = threading.Thread(target=_runner, daemon=True, name=f"tool-{tool.handler_key}")
    worker.start()

    try:
        kind, value = result_queue.get(timeout=max(0.05, float(timeout_seconds)))
    except Empty:
        elapsed = round((time.perf_counter() - started) * 1000.0, 2)
        return ToolExecutionResult(
            status=ToolExecutionStatus.TIMED_OUT,
            duration_ms=elapsed,
            error_code="TOOL_EXECUTION_TIMEOUT",
            error_message=f"Tool execution exceeded bounded limit of {timeout_seconds}s.",
        )

    elapsed = round((time.perf_counter() - started) * 1000.0, 2)
    if kind == "ok":
        return ToolExecutionResult(
            status=ToolExecutionStatus.SUCCESS,
            duration_ms=elapsed,
            output=value,
        )
    return ToolExecutionResult(
        status=ToolExecutionStatus.FAILED,
        duration_ms=elapsed,
        error_code="TOOL_HANDLER_ERROR",
        error_message=f"Tool handler failed safely ({value}).",
    )
