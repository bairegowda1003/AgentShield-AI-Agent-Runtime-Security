/**
 * Typed TypeScript contracts matching the AgentShield FastAPI backend (Phases 2A–3).
 * Strict separation: never includes PEP credentials, JWT signing keys, or private key storage.
 */

export type OperatorRole = 'SUPER_ADMIN' | 'SECURITY_ADMIN' | 'SECURITY_ANALYST' | 'AUDITOR';

export interface BackendOperator {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: OperatorRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackendTokenResponse {
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
  expiresAt: string;
  operator: BackendOperator;
}

export interface BackendHealthResponse {
  status: string;
  service: string;
  environment: string;
  apiVersion: string;
  phase: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface BackendDatabaseHealthResponse {
  status: 'connected' | 'error' | string;
  connected: boolean;
  dialect: string;
  databaseTarget: string;
  alembicRevision: string | null;
  tablesReady: string[];
  latencyMs: number | null;
  detail: string;
  timestamp: string;
}

export interface BackendAgent {
  id: string;
  slug: string;
  name: string;
  owner: string;
  department: string;
  modelProvider: string;
  modelName: string;
  model: string;
  endpoint?: string | null;
  purpose: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION' | 'REVOKED';
  verificationMethod: 'SPIFFE_X509' | 'ED25519_KEY' | 'SIGNED_JWT';
  publicKeyPem: string;
  identityStatus: 'VERIFIED' | 'PENDING' | 'UNVERIFIED';
  identityVerified: boolean;
  identityFingerprint: string;
  riskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  assignedTools: string[];
  requestedPermissions: string[];
  permissionsSummary: string;
  requestsToday: number;
  blockedToday: number;
  isDemo: boolean;
  verifiedAt: string | null;
  suspendedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  lastSeenAt: string;
}

export interface BackendAgentToolManifestItem {
  id: string;
  toolName: string;
  permissionScope: string;
  authorizationStatus: string;
  createdAt: string;
}

export interface BackendAgentLifecycleEvent {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  action: string;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface BackendAgentDetail extends BackendAgent {
  toolManifest: BackendAgentToolManifestItem[];
  lifecycleEvents: BackendAgentLifecycleEvent[];
}

export interface BackendChallengeResponse {
  challengeId: string;
  agentId: string;
  purpose: 'VERIFY_IDENTITY' | 'KEY_ROTATION';
  algorithm: string;
  challenge: string;
  expectedFingerprint: string;
  issuedAt: string;
  expiresAt: string;
}

export type SupportedToolAction =
  | 'READ'
  | 'SEARCH'
  | 'QUERY'
  | 'EXPORT'
  | 'SEND'
  | 'WRITE'
  | 'EXECUTE'
  | 'DELETE'
  | 'QUARANTINE';

export interface BackendToolAuthorization {
  id: string;
  agentId: string;
  toolId: string;
  toolName: string;
  authorizationStatus: 'AUTHORIZED' | 'REVOKED' | 'EXPIRED';
  permissionScope: string;
  grantedBy: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface BackendAgentToolGovernanceItem {
  toolId: string;
  toolName: string;
  requestedScope: string;
  manifestStatus: string;
  createdAt: string;
  authorization: BackendToolAuthorization | null;
}

export interface BackendPolicyRule {
  ruleId: string;
  effect: 'ALLOW' | 'DENY' | 'REQUIRE_APPROVAL';
  description: string;
  agents: string[];
  tools: string[];
  actions: SupportedToolAction[];
  resources: string[];
  scopes: string[];
  conditions?: Array<{
    field: string;
    operator: string;
    value: string | string[];
  }>;
}

export interface BackendPolicy {
  id: string;
  policyKey: string;
  name: string;
  description: string;
  version: number;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
  priority: number;
  policyDefinition: {
    schemaVersion: string;
    rules: BackendPolicyRule[];
  };
  createdAt: string;
  updatedAt: string;
}

export interface BackendPolicyAssignment {
  id: string;
  policyId: string;
  agentId: string;
  assignmentStatus: 'ACTIVE' | 'REVOKED';
  assignedAt: string;
}

export interface BackendPolicyDecision {
  id: string;
  decisionId: string;
  agentId: string;
  toolId: string;
  requestedAction: SupportedToolAction;
  requestedResource: string;
  decision: 'ALLOW' | 'DENY' | 'REQUIRE_APPROVAL';
  reasonCode: string;
  reason: string;
  policyVersion: number | null;
  evaluatedAt: string;
  requestId: string;
  matchedPolicyKey?: string | null;
  matchedRuleId?: string | null;
  approvalRequestId?: string | null;
}

export interface BackendRegisteredTool {
  id: string;
  toolName: string;
  description: string;
  category: string;
  supportedActions: SupportedToolAction[];
  requiredScope: string;
  inputSchema: {
    type: string;
    additionalProperties?: boolean;
    required?: string[];
    properties?: Record<
      string,
      {
        type: string;
        minLength?: number;
        maxLength?: number;
        minimum?: number;
        maximum?: number;
        enum?: string[];
      }
    >;
  };
  handlerKey: string;
  isActive: boolean;
  isDemo: boolean;
  executionModeLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackendDlpFinding {
  ruleId: string;
  category: string;
  location: string;
  fieldPath: string;
  action: 'CLEAN' | 'BLOCK' | 'REDACT' | 'REVIEW';
  maskedPreview: string;
}

export interface BackendThreatFinding {
  threatCategory: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  confidenceScore: number;
  detectionSource: 'DETERMINISTIC_RULES' | 'OLLAMA_CLASSIFIER';
  ruleId: string;
  explanation: string;
  recommendedAction: string;
}

export interface BackendGatewayExecuteRequest {
  agentId: string;
  toolName: string;
  requestedAction: SupportedToolAction;
  requestedResource: string;
  requestedScope: string;
  presentedFingerprint?: string;
  approvalRequestId?: string;
  idempotencyKey?: string;
  toolInput: Record<string, unknown>;
  context?: Record<string, string>;
}

export interface BackendGatewayExecuteResponse {
  gatewayEventId: string;
  requestId: string;
  agentId: string;
  toolName: string;
  outcome: 'ALLOWED' | 'BLOCKED' | 'REQUIRE_APPROVAL' | 'EXECUTION_FAILED';
  reasonCode: string;
  reason: string;
  policyDecisionId: string | null;
  approvalRequestId: string | null;
  executionStatus: 'SUCCESS' | 'SKIPPED' | 'FAILED' | 'TIMED_OUT';
  executionDurationMs: number | null;
  toolOutput: Record<string, unknown> | null;
  isDemoTool: boolean;
  threatDetected: boolean;
  threatFindings: BackendThreatFinding[];
  dlpDetected: boolean;
  dlpAction: 'CLEAN' | 'BLOCK' | 'REDACT' | 'REVIEW';
  dlpFindings: BackendDlpFinding[];
  dlpLimitationNote: string;
  evaluatedAt: string;
}

export interface BackendGatewayEvent {
  id: string;
  idempotencyKey: string | null;
  requestId: string;
  pepServiceId: string;
  agentId: string;
  toolName: string;
  requestedAction: string;
  requestedResource: string;
  requestedScope: string;
  outcome: 'ALLOWED' | 'BLOCKED' | 'REQUIRE_APPROVAL' | 'EXECUTION_FAILED';
  reasonCode: string;
  policyDecisionId: string | null;
  approvalRequestId: string | null;
  threatDetected: boolean;
  threatSeverity: string | null;
  dlpDetected: boolean;
  dlpAction: string | null;
  executionStatus: 'SUCCESS' | 'SKIPPED' | 'FAILED' | 'TIMED_OUT';
  executionDurationMs: number | null;
  totalDurationMs: number;
  findingsSummary: Record<string, unknown>;
  createdAt: string;
}

export interface BackendThreatRecord {
  id: string;
  gatewayEventId: string;
  agentId: string;
  toolName: string;
  threatCategory: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  confidenceScore: number;
  detectionSource: 'DETERMINISTIC_RULES' | 'OLLAMA_CLASSIFIER';
  ruleId: string;
  explanation: string;
  recommendedAction: string;
  createdAt: string;
}

export interface BackendThreatSummary {
  totalFindings: number;
  bySeverity: Record<string, number>;
  byCategory: Record<string, number>;
  bySource: Record<string, number>;
  recentFindings: BackendThreatRecord[];
}

export interface BackendToolExecutionRecord {
  id: string;
  gatewayEventId: string;
  agentId: string;
  toolId: string | null;
  toolName: string;
  requestedAction: string;
  requestedResource: string;
  executionStatus: 'SUCCESS' | 'SKIPPED' | 'FAILED' | 'TIMED_OUT';
  durationMs: number;
  sanitizedOutputPreview: string | null;
  errorCode: string | null;
  isDemoTool: boolean;
  executedAt: string;
}

export interface BackendRuntimeMetrics {
  totalRequests: number;
  allowedCount: number;
  blockedCount: number;
  requireApprovalCount: number;
  executionFailedCount: number;
  threatEventsCount: number;
  dlpEventsCount: number;
  toolExecutionsSuccess: number;
  toolExecutionsFailed: number;
  pendingApprovalsCount: number;
  registeredToolsCount: number;
  activeToolsCount: number;
  avgTotalDurationMs: number;
  ollamaEnabled: boolean;
  generatedAt: string;
}

export interface BackendApprovalRequest {
  id: string;
  agentId: string;
  toolId: string;
  toolName: string;
  requestedAction: SupportedToolAction;
  requestedResource: string;
  requestedScope: string;
  requestContext: Record<string, unknown>;
  policyDecisionId: string;
  matchedPolicyKey: string | null;
  matchedRuleId: string | null;
  reason: string;
  requestedBy: string;
  requestId: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'EXPIRED' | 'CANCELLED';
  expiresAt: string;
  decidedBy: string | null;
  decidedByUsername: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
  consumedByDecisionId: string | null;
  consumedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackendAuditEvent {
  id: string;
  sequenceNumber: number;
  eventId: string;
  eventType: string;
  eventCategory: string;
  occurredAt: string;
  actorId: string | null;
  actorType: string | null;
  agentId: string | null;
  resource: string | null;
  requestId: string | null;
  outcome: string;
  details: Record<string, unknown>;
  previousHash: string;
  currentHash: string;
}

export interface BackendAuditVerification {
  valid: boolean;
  status: string;
  totalRecords: number;
  verifiedRecords: number;
  firstSequence: number | null;
  lastSequence: number | null;
  genesisHash: string;
  headHash: string | null;
  anomalies: Array<{
    sequenceNumber: number | null;
    eventId: string | null;
    anomalyType: string;
    detail: string;
  }>;
  tamperEvidenceDisclaimer: string;
}

export interface BackendIntegrationProbeItem {
  id: string;
  name: string;
  category: string;
  status: string;
  detail: string;
  endpointLabel: string;
  implemented: boolean;
  checkedAt: string;
}

export interface BackendMonitoringIntegrations {
  environment: string;
  overallStatus: string;
  services: BackendIntegrationProbeItem[];
  safePosture: Record<string, string | number | boolean>;
  checkedAt: string;
}
