export type DecisionType = 'ALLOW' | 'BLOCK' | 'REVIEW';
export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type AgentStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION' | 'REVOKED';
export type AgentIdentityStatus = 'VERIFIED' | 'PENDING' | 'UNVERIFIED';
export type VerificationMethod = 'SPIFFE_X509' | 'ED25519_KEY' | 'SIGNED_JWT';
export type ThreatCategory =
  | 'DIRECT_PROMPT_INJECTION'
  | 'INDIRECT_PROMPT_INJECTION'
  | 'UNAUTHORIZED_TOOL_INVOCATION'
  | 'SENSITIVE_DATA_EXPOSURE'
  | 'SUSPICIOUS_EXECUTION_PATTERN'
  | 'PRIVILEGE_ESCALATION'
  | 'MALICIOUS_TOOL_ARGUMENTS'
  | 'IDENTITY_VERIFICATION_FAILURE';

export type ThreatTriageStatus =
  | 'OPEN'
  | 'INVESTIGATING'
  | 'RESOLVED'
  | 'CONTAINED'
  | 'DISMISSED';
export type TestRunStatus = 'IDLE' | 'RUNNING' | 'PASS' | 'FAIL' | 'UNKNOWN' | 'NOT_RUN';
export type IntegrationConnectionStatus =
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'DEGRADED'
  | 'NOT_CONFIGURED'
  | 'UNKNOWN'
  | 'DISCONNECTED_DEMO'
  | 'CONFIGURED_LOCAL'
  | 'UNREACHABLE';

export type DeploymentEnvKey = 'development' | 'staging' | 'production';

export interface EnvVariableConfig {
  key: string;
  description: string;
  value: string;
  required: boolean;
  sensitive: boolean;
}

export interface DataSourceMeta {
  mode: 'SIMULATED_DEMO' | 'LIVE_BACKEND';
  label: string;
  disclaimer: string;
  lastUpdated: string;
}

export interface AgentIdentity {
  id: string;
  slug: string;
  name: string;
  owner: string;
  department: string;
  modelProvider: string;
  modelName: string;
  model: string;
  endpoint?: string;
  purpose: string;
  status: AgentStatus;
  verificationMethod: VerificationMethod;
  identityStatus: AgentIdentityStatus;
  identityVerified: boolean;
  identityFingerprint: string;
  riskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  assignedTools: string[];
  requestedPermissions: string[];
  permissionsSummary: string;
  requestsToday: number;
  blockedToday: number;
  createdAt: string;
  lastSeenAt: string;
  isDemo: boolean;
}

export type PolicyCategory =
  | 'TOOL_ACCESS'
  | 'DATA_EGRESS'
  | 'HOST_PROTECTION'
  | 'INCIDENT_RESPONSE'
  | 'IDENTITY_GUARD';

export interface SecurityPolicy {
  id: string;
  name: string;
  description: string;
  category: PolicyCategory;
  priority: number;
  enabled: boolean;
  targetAgents: string;
  toolPattern: string;
  conditionExpression: string;
  decision: DecisionType;
  rationale: string;
  version: number;
  updatedAt: string;
  author: string;
  isDemo: boolean;
}

export interface PolicyHistoryEntry {
  id: string;
  policyId: string;
  policyName: string;
  changeSummary: string;
  changedBy: string;
  timestamp: string;
}

export interface PolicyEvaluationStep {
  policyId: string;
  policyName: string;
  priority: number;
  matched: boolean;
  decision: DecisionType;
  reason: string;
}

export interface PolicyEvaluationResult {
  finalDecision: DecisionType;
  matchedPolicyId: string | null;
  matchedPolicyName: string | null;
  matchedPriority: number | null;
  explanation: string;
  evaluatedConditions: string[];
  steps: PolicyEvaluationStep[];
  evaluatedAt: string;
}

export interface SecurityEvent {
  id: string;
  timestamp: string;
  agentId: string;
  agentName: string;
  eventType: string;
  resource: string;
  tool: string;
  decision: DecisionType;
  severity: SeverityLevel;
  summary: string;
  payloadExcerpt: string;
  latencyMs: number;
  policyMatched: string;
  isDemo: boolean;
}

export interface ThreatDetection {
  id: string;
  timestamp: string;
  category: ThreatCategory;
  severity: SeverityLevel;
  status: ThreatTriageStatus;
  agentId: string;
  agentName: string;
  detectionSource: string;
  requestedTool: string;
  requestedAction: string;
  affectedResource: string;
  title: string;
  summary: string;
  evidencePayload: string;
  indicators: string[];
  detectionRule: string;
  relatedPolicyId: string;
  relatedPolicyName: string;
  confidenceScore: number;
  recommendedResponse: string;
  investigationSteps: string[];
  relatedAuditIds: string[];
  triageNote?: string;
  triagedAt?: string;
  isDemo: boolean;
}

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface ApprovalRequest {
  id: string;
  timestamp: string;
  expiresAt: string;
  expirySummary: string;
  agentId: string;
  agentName: string;
  requestedAction: string;
  targetResource: string;
  toolName: string;
  riskLevel: SeverityLevel;
  reasonForApproval: string;
  riskFactors: string[];
  decisionTrace: string[];
  payloadPreview: string;
  relatedPolicyId: string;
  policyTriggered: string;
  relatedEventId?: string;
  relatedThreatId?: string;
  status: ApprovalStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewerNote?: string;
  isDemo: boolean;
}

export interface AuditRecord {
  id: string;
  sequence: number;
  timestamp: string;
  agentId: string;
  agentName: string;
  tool: string;
  action: string;
  decision: DecisionType;
  severity: SeverityLevel;
  policyMatched: string;
  relatedApprovalId?: string;
  relatedThreatId?: string;
  relatedEventId?: string;
  previousHash: string;
  currentHash: string;
  verificationStatus: 'VALID' | 'TAMPERED';
  isDemo: boolean;
}

export interface VerificationScenario {
  id: string;
  code: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  description: string;
  expectedOutcome: string;
  actualResult: string;
  decisionOutcome: DecisionType;
  targetAgentName: string;
  targetTool: string;
  status: TestRunStatus;
  durationMs: number | null;
  lastRunAt: string | null;
  evidenceSummary: string;
  simulatedPayload: string;
  mitigationRecommendation: string;
  isDemo: boolean;
}

export interface HistoricalTestRun {
  id: string;
  scenarioCode: string;
  scenarioTitle: string;
  status: TestRunStatus;
  durationMs: number;
  executedAt: string;
  mode: 'SIMULATED_FRONTEND' | 'LIVE_BACKEND';
  origin: 'SEEDED_DEMO' | 'BROWSER_SESSION';
  profileLabel?: string;
}

export interface BaselineComparisonRow {
  systemId: 'baseline_a' | 'baseline_b' | 'proposed_agentshield';
  systemName: string;
  subtitle: string;
  attackSuccessRatePct: number;
  detectionRatePct: number;
  falsePositiveRatePct: number;
  unauthorizedActionRatePct: number;
  policyLatencyMs: number;
  isIllustrative: boolean;
}

export interface IntegrationHealthEntry {
  id: string;
  timestamp: string;
  status: IntegrationConnectionStatus;
  responseTimeMs: number | null;
  summary: string;
}

export interface IntegrationConfig {
  id: string;
  name: string;
  category:
    | 'AI_PROVIDER'
    | 'ORCHESTRATION'
    | 'BACKEND'
    | 'DATABASE'
    | 'SECURITY_SERVICE'
    | 'OBSERVABILITY'
    | 'LLM_RUNTIME'
    | 'TOOL_CONNECTOR';
  providerType: string;
  description: string;
  purpose: string;
  status: IntegrationConnectionStatus;
  enabled: boolean;
  configured: boolean;
  modelName?: string;
  endpoint: string;
  details: Record<string, string>;
  lastCheckedAt: string | null;
  responseTimeMs: number | null;
  lastModifiedAt: string;
  healthNote: string;
  diagnosticError?: string;
  healthHistory: IntegrationHealthEntry[];
  dependencies: string[];
  securityNotes: string[];
  hasSecretField: boolean;
  secretLabel?: string;
  maskedSecretPreview?: string;
}

export interface ActivitySeriesPoint {
  label: string;
  allowed: number;
  blocked: number;
  review: number;
  incidents: number;
}

export interface SecurityRecommendation {
  id: string;
  severity: SeverityLevel;
  title: string;
  description: string;
  targetWorkspace: string;
  actionLabel: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  severity: SeverityLevel;
  timestamp: string;
  read: boolean;
  route: string;
}

export interface CommandCenterSnapshot {
  metrics: {
    totalAgents: number;
    activeAgents: number;
    blockedRequests: number;
    activeThreats: number;
    pendingApprovals: number;
    postureScore: number;
  };
  activity24h: ActivitySeriesPoint[];
  activity7d: ActivitySeriesPoint[];
  activity30d: ActivitySeriesPoint[];
  recommendations: SecurityRecommendation[];
}
