from datetime import datetime
from typing import Any

from app.schemas.common import AuditEventCategory, AuditOutcome, CamelCaseModel


class AuditEventResponse(CamelCaseModel):
    id: str
    sequence_number: int
    event_id: str
    event_type: str
    event_category: AuditEventCategory
    occurred_at: datetime
    actor_id: str | None = None
    actor_type: str | None = None
    agent_id: str | None = None
    resource: str | None = None
    request_id: str | None = None
    outcome: AuditOutcome
    details: dict[str, Any]
    previous_hash: str
    current_hash: str


class AuditChainAnomalyResponse(CamelCaseModel):
    sequence_number: int | None = None
    event_id: str | None = None
    anomaly_type: str
    detail: str


class AuditChainVerificationResponse(CamelCaseModel):
    valid: bool
    status: str
    total_records: int
    verified_records: int
    first_sequence: int | None = None
    last_sequence: int | None = None
    genesis_hash: str
    head_hash: str | None = None
    anomalies: list[AuditChainAnomalyResponse]
    tamper_evidence_disclaimer: str
