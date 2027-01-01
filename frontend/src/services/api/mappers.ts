import type {
  BackendAgent,
  BackendApprovalRequest,
  BackendAuditEvent,
  BackendDatabaseHealthResponse,
  BackendGatewayEvent,
  BackendMonitoringIntegrations,
  BackendPolicy,
  BackendThreatRecord,
} from '@/types/backend';
import type {
  AgentIdentity,
  ApprovalRequest,
  ApprovalStatus,
  AuditRecord,
  DecisionType,
  IntegrationConfig,
  IntegrationConnectionStatus,
  SecurityEvent,
  SecurityPolicy,
  SeverityLevel,
  ThreatCategory,
  ThreatDetection,
} from '@/types/domain';

export function isBackendDatabaseConnected(
  dbHealth: BackendDatabaseHealthResponse | null | undefined
): boolean {
  if (!dbHealth) return false;
  return dbHealth.connected === true && dbHealth.status === 'connected';
}

export function mapBackendDecisionToUi(decision: string): DecisionType {
  const norm = decision.toUpperCase();
  if (norm === 'ALLOW' || norm === 'ALLOWED') return 'ALLOW';
  if (norm === 'REQUIRE_APPROVAL' || norm === 'REVIEW') return 'REVIEW';
  return 'BLOCK';
}

export function mapBackendAgent(agent: BackendAgent): AgentIdentity {
  return {
    id: agent.id,
    slug: agent.slug,
    name: agent.name,
    owner: agent.owner,
    department: agent.department,
    modelProvider: agent.modelProvider,
    modelName: agent.modelName,
    model: agent.model || `${agent.modelName} (${agent.modelProvider})`,
    endpoint: agent.endpoint ?? undefined,
    purpose: agent.purpose,
    status: agent.status,
    verificationMethod: agent.verificationMethod,
    identityStatus: agent.identityStatus,
    identityVerified: agent.identityVerified,
    identityFingerprint: agent.identityFingerprint,
    riskTier: agent.riskTier,
    assignedTools: agent.assignedTools,
    requestedPermissions: agent.requestedPermissions,
    permissionsSummary: agent.permissionsSummary,
    requestsToday: agent.requestsToday,
    blockedToday: agent.blockedToday,
    createdAt: agent.createdAt,
    lastSeenAt: agent.lastSeenAt,
    isDemo: agent.isDemo,
  };
}

export function mapBackendPolicy(policy: BackendPolicy): SecurityPolicy {
  const rules = policy.policyDefinition?.rules ?? [];
  const primaryRule = rules[0];
  const hasDeny = rules.some((r) => r.effect === 'DENY');
  const hasReview = rules.some((r) => r.effect === 'REQUIRE_APPROVAL');
  const decision: DecisionType = hasDeny ? 'BLOCK' : hasReview ? 'REVIEW' : 'ALLOW';

  const targetAgents = Array.from(new Set(rules.flatMap((r) => r.agents))).join(', ') || '*';
  const toolPattern = Array.from(new Set(rules.flatMap((r) => r.tools))).join(', ') || '*';
  const actions = Array.from(new Set(rules.flatMap((r) => r.actions))).join(', ');
  const resources = Array.from(new Set(rules.flatMap((r) => r.resources))).join(', ');

  return {
    id: policy.id,
    name: policy.name,
    description: policy.description,
    category: 'TOOL_ACCESS',
    priority: policy.priority,
    enabled: policy.status === 'ACTIVE',
    targetAgents,
    toolPattern,
    conditionExpression: primaryRule
      ? `${actions || '*'} on [${resources || '*'}]`
      : `${rules.length} rule(s)`,
    decision,
    rationale: primaryRule?.description || policy.description,
    version: policy.version,
    updatedAt: policy.updatedAt,
    author: 'Policy Engine (Backend)',
    isDemo: false,
  };
}

export function mapBackendGatewayEvent(
  event: BackendGatewayEvent,
  agentNameLookup: Map<string, string>
): SecurityEvent {
  const decision = mapBackendDecisionToUi(event.outcome);
  const severity: SeverityLevel =
    event.threatSeverity === 'CRITICAL' ||
    event.threatSeverity === 'HIGH' ||
    event.threatSeverity === 'MEDIUM' ||
    event.threatSeverity === 'LOW'
      ? event.threatSeverity
      : decision === 'BLOCK'
        ? 'HIGH'
        : decision === 'REVIEW'
          ? 'MEDIUM'
          : 'LOW';

  return {
    id: event.id,
    timestamp: event.createdAt,
    agentId: event.agentId,
    agentName: agentNameLookup.get(event.agentId) || event.agentId,
    eventType: `${event.requestedAction} (${event.reasonCode})`,
    resource: event.requestedResource,
    tool: event.toolName,
    decision,
    severity,
    summary: `Gateway outcome ${event.outcome} (${event.reasonCode}) | Exec: ${event.executionStatus}${event.dlpDetected ? ` | DLP: ${event.dlpAction}` : ''}`,
    payloadExcerpt: JSON.stringify(event.findingsSummary ?? {}),
    latencyMs: Math.round(event.totalDurationMs),
    policyMatched: event.policyDecisionId || 'N/A',
    isDemo: false,
  };
}

export function mapBackendThreatRecord(
  rec: BackendThreatRecord,
  agentNameLookup: Map<string, string>
): ThreatDetection {
  const validCategories: ThreatCategory[] = [
    'DIRECT_PROMPT_INJECTION',
    'INDIRECT_PROMPT_INJECTION',
    'UNAUTHORIZED_TOOL_INVOCATION',
    'SENSITIVE_DATA_EXPOSURE',
    'SUSPICIOUS_EXECUTION_PATTERN',
    'PRIVILEGE_ESCALATION',
    'MALICIOUS_TOOL_ARGUMENTS',
    'IDENTITY_VERIFICATION_FAILURE',
  ];
  const category = (
    validCategories.includes(rec.threatCategory as ThreatCategory)
      ? rec.threatCategory
      : 'SUSPICIOUS_EXECUTION_PATTERN'
  ) as ThreatCategory;

  const sourceLabel =
    rec.detectionSource === 'OLLAMA_CLASSIFIER'
      ? 'Ollama LLM Advisory (Non-Authoritative)'
      : 'Deterministic Rule Engine';

  return {
    id: rec.id,
    timestamp: rec.createdAt,
    category,
    severity: rec.severity,
    status: rec.recommendedAction === 'BLOCK' ? 'CONTAINED' : 'OPEN',
    agentId: rec.agentId,
    agentName: agentNameLookup.get(rec.agentId) || rec.agentId,
    detectionSource: sourceLabel,
    requestedTool: rec.toolName,
    requestedAction: 'GATEWAY_EXECUTION',
    affectedResource: rec.gatewayEventId,
    title: `${category.replace(/_/g, ' ')} (${rec.ruleId})`,
    summary: rec.explanation,
    evidencePayload: JSON.stringify(
      {
        ruleId: rec.ruleId,
        detectionSource: rec.detectionSource,
        confidenceScore: rec.confidenceScore,
        recommendedAction: rec.recommendedAction,
        gatewayEventId: rec.gatewayEventId,
      },
      null,
      2
    ),
    indicators: [
      `Rule ID: ${rec.ruleId}`,
      `Source: ${rec.detectionSource}`,
      `Confidence: ${Math.round(rec.confidenceScore * 100)}%`,
    ],
    detectionRule: rec.ruleId,
    relatedPolicyId: rec.gatewayEventId,
    relatedPolicyName: 'Runtime Security Gateway',
    confidenceScore: rec.confidenceScore,
    recommendedResponse: rec.recommendedAction,
    investigationSteps: [
      'Review linked Runtime Gateway Event and SHA-256 Audit Event.',
      'Confirm whether the agent requires suspension or tighter tool scoping.',
      'Note: Threat detection telemetry records are immutable backend evidence.',
    ],
    relatedAuditIds: [rec.gatewayEventId],
    isDemo: false,
  };
}

export function mapBackendApproval(
  apr: BackendApprovalRequest,
  agentNameLookup: Map<string, string>
): ApprovalRequest {
  const statusMap: Record<string, ApprovalStatus> = {
    PENDING: 'PENDING',
    APPROVED: 'APPROVED',
    DENIED: 'REJECTED',
    CANCELLED: 'REJECTED',
    EXPIRED: 'EXPIRED',
  };
  const msRemaining = new Date(apr.expiresAt).getTime() - Date.now();
  const minsRemaining = Math.max(0, Math.round(msRemaining / 60000));
  const expirySummary =
    apr.status === 'PENDING'
      ? msRemaining > 0
        ? `Expires in ${minsRemaining}m`
        : 'Expiry window elapsed'
      : `Finalized (${apr.status})`;

  return {
    id: apr.id,
    timestamp: apr.createdAt,
    expiresAt: apr.expiresAt,
    expirySummary,
    agentId: apr.agentId,
    agentName: agentNameLookup.get(apr.agentId) || apr.agentId,
    requestedAction: apr.requestedAction,
    targetResource: apr.requestedResource,
    toolName: apr.toolName,
    riskLevel: apr.matchedRuleId?.includes('deny') ? 'CRITICAL' : 'HIGH',
    reasonForApproval: apr.reason,
    riskFactors: [
      `Scope: ${apr.requestedScope}`,
      apr.matchedPolicyKey ? `Policy: ${apr.matchedPolicyKey}` : 'Deterministic Policy / Threat Gate',
    ],
    decisionTrace: [
      `Requested by ${apr.requestedBy} (requestId=${apr.requestId})`,
      `Policy decision ${apr.policyDecisionId}`,
      apr.decidedByUsername
        ? `Decided (${apr.status}) by ${apr.decidedByUsername}`
        : 'Awaiting authorized operator decision',
    ],
    payloadPreview: JSON.stringify(
      {
        toolId: apr.toolId,
        toolName: apr.toolName,
        requestedScope: apr.requestedScope,
        requestContext: apr.requestContext,
      },
      null,
      2
    ),
    relatedPolicyId: apr.matchedPolicyKey || apr.policyDecisionId,
    policyTriggered: apr.matchedPolicyKey || 'Runtime Governance Policy',
    relatedEventId: apr.requestId,
    status: statusMap[apr.status] || 'EXPIRED',
    reviewedBy: apr.decidedByUsername || apr.decidedBy || undefined,
    reviewedAt: apr.decidedAt || undefined,
    reviewerNote: apr.decisionReason || undefined,
    isDemo: false,
  };
}

export function mapBackendAuditEvent(
  ev: BackendAuditEvent,
  agentNameLookup: Map<string, string>,
  validChain: boolean
): AuditRecord {
  const decision = mapBackendDecisionToUi(ev.outcome);
  const severity: SeverityLevel =
    ev.outcome === 'FAILURE' || ev.outcome === 'DENIED'
      ? 'HIGH'
      : ev.outcome === 'REQUIRE_APPROVAL' || ev.outcome === 'EXPIRED'
        ? 'MEDIUM'
        : 'LOW';

  return {
    id: ev.eventId || ev.id,
    sequence: ev.sequenceNumber,
    timestamp: ev.occurredAt,
    agentId: ev.agentId || ev.actorId || 'system',
    agentName: ev.agentId
      ? agentNameLookup.get(ev.agentId) || ev.agentId
      : ev.actorId || 'Control Plane',
    tool:
      (typeof ev.details?.toolName === 'string' && ev.details.toolName) ||
      (typeof ev.details?.toolId === 'string' && ev.details.toolId) ||
      ev.eventCategory,
    action: ev.eventType,
    decision,
    severity,
    policyMatched:
      (typeof ev.details?.reasonCode === 'string' && ev.details.reasonCode) || ev.eventCategory,
    relatedApprovalId:
      typeof ev.details?.approvalRequestId === 'string' ? ev.details.approvalRequestId : undefined,
    relatedEventId:
      typeof ev.details?.gatewayEventId === 'string'
        ? ev.details.gatewayEventId
        : ev.requestId || undefined,
    previousHash: ev.previousHash,
    currentHash: ev.currentHash,
    verificationStatus: validChain ? 'VALID' : 'TAMPERED',
    isDemo: false,
  };
}

export function mapBackendIntegrations(
  probe: BackendMonitoringIntegrations
): IntegrationConfig[] {
  return probe.services.map((svc) => {
    const validStatuses: IntegrationConnectionStatus[] = [
      'CONNECTED',
      'DISCONNECTED',
      'DEGRADED',
      'NOT_CONFIGURED',
      'UNKNOWN',
      'UNREACHABLE',
    ];
    const mappedStatus = (
      validStatuses.includes(svc.status as IntegrationConnectionStatus)
        ? svc.status
        : 'UNKNOWN'
    ) as IntegrationConnectionStatus;

    const categoryMap: Record<string, IntegrationConfig['category']> = {
      BACKEND: 'BACKEND',
      DATABASE: 'DATABASE',
      SECURITY: 'SECURITY_SERVICE',
      ORCHESTRATION: 'ORCHESTRATION',
      LLM_RUNTIME: 'LLM_RUNTIME',
    };

    return {
      id: svc.id,
      name: svc.name,
      category: categoryMap[svc.category] || 'SECURITY_SERVICE',
      providerType: svc.implemented ? 'FastAPI Runtime Component' : 'Planned',
      description: svc.detail,
      purpose: svc.detail,
      endpoint: svc.endpointLabel,
      status: mappedStatus,
      enabled: svc.status !== 'NOT_CONFIGURED',
      configured: svc.status !== 'NOT_CONFIGURED',
      lastCheckedAt: svc.checkedAt,
      responseTimeMs: null,
      lastModifiedAt: svc.checkedAt,
      healthNote: svc.detail,
      healthHistory: [
        {
          id: `hh-${svc.id}`,
          timestamp: svc.checkedAt,
          status: mappedStatus,
          responseTimeMs: null,
          summary: svc.detail,
        },
      ],
      dependencies: svc.id === 'runtime-gateway' ? ['sqlite-database', 'tool-registry'] : [],
      securityNotes: ['Live health verified by authenticated FastAPI backend probe.'],
      hasSecretField: false,
      details: {
        Endpoint: svc.endpointLabel,
        Category: svc.category,
        Status: svc.status,
      },
    };
  });
}
