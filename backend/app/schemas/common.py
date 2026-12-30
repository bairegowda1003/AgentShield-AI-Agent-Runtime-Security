from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelCaseModel(BaseModel):
    """Base Pydantic v2 schema emitting camelCase JSON compatible with frontend domain.ts."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class DecisionType(StrEnum):
    ALLOW = "ALLOW"
    BLOCK = "BLOCK"
    REVIEW = "REVIEW"


class SeverityLevel(StrEnum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"


class AgentStatus(StrEnum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"
    SUSPENDED = "SUSPENDED"
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    REVOKED = "REVOKED"


class RiskTier(StrEnum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class ChallengePurpose(StrEnum):
    VERIFY_IDENTITY = "VERIFY_IDENTITY"
    KEY_ROTATION = "KEY_ROTATION"


class ChallengeStatus(StrEnum):
    PENDING = "PENDING"
    CONSUMED = "CONSUMED"
    EXPIRED = "EXPIRED"
    REJECTED = "REJECTED"


class ToolAuthorizationStatus(StrEnum):
    REQUESTED = "REQUESTED"
    DENIED = "DENIED"
    POLICY_GATED = "POLICY_GATED"


class AgentLifecycleAction(StrEnum):
    REGISTERED = "REGISTERED"
    VERIFIED = "VERIFIED"
    ACTIVATED = "ACTIVATED"
    SUSPENDED = "SUSPENDED"
    REVOKED = "REVOKED"
    KEY_ROTATED = "KEY_ROTATED"
    RECOVERY_KEY_ROTATED = "RECOVERY_KEY_ROTATED"
    UPDATED = "UPDATED"


class PolicyDecisionType(StrEnum):
    ALLOW = "ALLOW"
    DENY = "DENY"
    REQUIRE_APPROVAL = "REQUIRE_APPROVAL"


class PolicyLifecycleStatus(StrEnum):
    DRAFT = "DRAFT"
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class PolicyAssignmentStatus(StrEnum):
    ACTIVE = "ACTIVE"
    REVOKED = "REVOKED"


class ToolGrantStatus(StrEnum):
    AUTHORIZED = "AUTHORIZED"
    REVOKED = "REVOKED"
    EXPIRED = "EXPIRED"


class SupportedToolAction(StrEnum):
    READ = "READ"
    SEARCH = "SEARCH"
    QUERY = "QUERY"
    EXPORT = "EXPORT"
    SEND = "SEND"
    WRITE = "WRITE"
    EXECUTE = "EXECUTE"
    DELETE = "DELETE"
    QUARANTINE = "QUARANTINE"


class RuleConditionOperator(StrEnum):
    EQUALS = "EQUALS"
    NOT_EQUALS = "NOT_EQUALS"
    IN = "IN"
    NOT_IN = "NOT_IN"
    STARTS_WITH = "STARTS_WITH"


class RuleConditionField(StrEnum):
    AGENT_RISK_TIER = "agent.riskTier"
    AGENT_DEPARTMENT = "agent.department"
    AGENT_MODEL_PROVIDER = "agent.modelProvider"
    REQUEST_ENVIRONMENT = "request.environment"
    REQUEST_SENSITIVITY = "request.sensitivity"
    REQUEST_IMPACT_LEVEL = "request.impactLevel"


class AgentIdentityStatus(StrEnum):
    VERIFIED = "VERIFIED"
    PENDING = "PENDING"
    UNVERIFIED = "UNVERIFIED"


class VerificationMethod(StrEnum):
    SPIFFE_X509 = "SPIFFE_X509"
    ED25519_KEY = "ED25519_KEY"
    SIGNED_JWT = "SIGNED_JWT"


class ThreatCategory(StrEnum):
    DIRECT_PROMPT_INJECTION = "DIRECT_PROMPT_INJECTION"
    INDIRECT_PROMPT_INJECTION = "INDIRECT_PROMPT_INJECTION"
    UNAUTHORIZED_TOOL_INVOCATION = "UNAUTHORIZED_TOOL_INVOCATION"
    SENSITIVE_DATA_EXPOSURE = "SENSITIVE_DATA_EXPOSURE"
    SUSPICIOUS_EXECUTION_PATTERN = "SUSPICIOUS_EXECUTION_PATTERN"
    PRIVILEGE_ESCALATION = "PRIVILEGE_ESCALATION"
    MALICIOUS_TOOL_ARGUMENTS = "MALICIOUS_TOOL_ARGUMENTS"
    IDENTITY_VERIFICATION_FAILURE = "IDENTITY_VERIFICATION_FAILURE"


class ThreatTriageStatus(StrEnum):
    OPEN = "OPEN"
    INVESTIGATING = "INVESTIGATING"
    RESOLVED = "RESOLVED"
    CONTAINED = "CONTAINED"
    DISMISSED = "DISMISSED"


class TestRunStatus(StrEnum):
    IDLE = "IDLE"
    RUNNING = "RUNNING"
    PASS = "PASS"
    FAIL = "FAIL"
    UNKNOWN = "UNKNOWN"
    NOT_RUN = "NOT_RUN"


class IntegrationConnectionStatus(StrEnum):
    CONNECTED = "CONNECTED"
    DISCONNECTED = "DISCONNECTED"
    DEGRADED = "DEGRADED"
    NOT_CONFIGURED = "NOT_CONFIGURED"
    UNKNOWN = "UNKNOWN"
    DISCONNECTED_DEMO = "DISCONNECTED_DEMO"
    CONFIGURED_LOCAL = "CONFIGURED_LOCAL"
    UNREACHABLE = "UNREACHABLE"


class DeploymentEnvKey(StrEnum):
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"


class PolicyCategory(StrEnum):
    TOOL_ACCESS = "TOOL_ACCESS"
    DATA_EGRESS = "DATA_EGRESS"
    HOST_PROTECTION = "HOST_PROTECTION"
    INCIDENT_RESPONSE = "INCIDENT_RESPONSE"
    IDENTITY_GUARD = "IDENTITY_GUARD"


class ApprovalStatus(StrEnum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    EXPIRED = "EXPIRED"


class DataSourceMode(StrEnum):
    SIMULATED_DEMO = "SIMULATED_DEMO"
    LIVE_BACKEND = "LIVE_BACKEND"


class OperatorRole(StrEnum):
    SUPER_ADMIN = "SUPER_ADMIN"
    SECURITY_ADMIN = "SECURITY_ADMIN"
    SECURITY_ANALYST = "SECURITY_ANALYST"
    AUDITOR = "AUDITOR"


class PepCredentialStatus(StrEnum):
    ACTIVE = "ACTIVE"
    REVOKED = "REVOKED"
    EXPIRED = "EXPIRED"


class ApprovalRequestStatus(StrEnum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    DENIED = "DENIED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class AuditEventCategory(StrEnum):
    AUTHENTICATION = "AUTHENTICATION"
    OPERATOR_RBAC = "OPERATOR_RBAC"
    AGENT_IDENTITY = "AGENT_IDENTITY"
    TOOL_GOVERNANCE = "TOOL_GOVERNANCE"
    POLICY_MANAGEMENT = "POLICY_MANAGEMENT"
    POLICY_EVALUATION = "POLICY_EVALUATION"
    APPROVAL_WORKFLOW = "APPROVAL_WORKFLOW"
    PEP_SECURITY = "PEP_SECURITY"
    SECURITY_CONFIG = "SECURITY_CONFIG"
    RUNTIME_GATEWAY = "RUNTIME_GATEWAY"
    THREAT_DETECTION = "THREAT_DETECTION"


class AuditOutcome(StrEnum):
    SUCCESS = "SUCCESS"
    FAILURE = "FAILURE"
    ALLOWED = "ALLOWED"
    DENIED = "DENIED"
    REQUIRE_APPROVAL = "REQUIRE_APPROVAL"
    APPROVED = "APPROVED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class GatewayOutcome(StrEnum):
    ALLOWED = "ALLOWED"
    BLOCKED = "BLOCKED"
    REQUIRE_APPROVAL = "REQUIRE_APPROVAL"
    EXECUTION_FAILED = "EXECUTION_FAILED"


class ToolExecutionStatus(StrEnum):
    SUCCESS = "SUCCESS"
    SKIPPED = "SKIPPED"
    FAILED = "FAILED"
    TIMED_OUT = "TIMED_OUT"


class DlpAction(StrEnum):
    CLEAN = "CLEAN"
    BLOCK = "BLOCK"
    REDACT = "REDACT"
    REVIEW = "REVIEW"


class ThreatRecommendedAction(StrEnum):
    BLOCK = "BLOCK"
    REVIEW = "REVIEW"
    REDACT = "REDACT"
    MONITOR = "MONITOR"


class DetectionSource(StrEnum):
    DETERMINISTIC_RULES = "DETERMINISTIC_RULES"
    OLLAMA_CLASSIFIER = "OLLAMA_CLASSIFIER"


class DataSourceMetaSchema(CamelCaseModel):
    """Matches DataSourceMeta interface in frontend/src/types/domain.ts."""

    mode: DataSourceMode = DataSourceMode.LIVE_BACKEND
    label: str
    disclaimer: str
    last_updated: datetime
