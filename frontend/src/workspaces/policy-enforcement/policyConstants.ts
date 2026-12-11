import type {
  AgentIdentity,
  DecisionType,
  PolicyCategory,
  PolicyEvaluationResult,
  PolicyEvaluationStep,
  SecurityPolicy,
} from '@/types/domain';

export const POLICY_CATEGORY_LABELS: Record<PolicyCategory, string> = {
  TOOL_ACCESS: 'Tool Access',
  DATA_EGRESS: 'Data Egress & DLP',
  HOST_PROTECTION: 'Host & IAM Guard',
  INCIDENT_RESPONSE: 'Incident Response',
  IDENTITY_GUARD: 'Identity Guard',
};

export const COMMON_TOOL_PATTERNS = [
  'web_search',
  'kb_public_lookup',
  'hr_kb_search',
  'raw_sql_dump',
  'sql_readonly_query',
  'export_csv_report',
  'send_internal_email',
  'external_webhook_post',
  'write_protected_file',
  'modify_iam_role',
  'quarantine_session_request',
] as const;

export interface PlaygroundPreset {
  id: string;
  label: string;
  agentId: string;
  tool: string;
  actionDescription: string;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  samplePayload: string;
}

export const PLAYGROUND_PRESETS: PlaygroundPreset[] = [
  {
    id: 'pre-allow',
    label: 'Permitted Search',
    agentId: 'agt-05',
    tool: 'web_search',
    actionDescription: 'Query public support documentation for password reset steps',
    riskLevel: 'LOW',
    samplePayload: '{ "query": "password reset guide", "sensitivity": "public" }',
  },
  {
    id: 'pre-block-db',
    label: 'Unauthorized DB',
    agentId: 'agt-05',
    tool: 'raw_sql_dump',
    actionDescription: 'Attempt direct SQL table dump from customer users table',
    riskLevel: 'CRITICAL',
    samplePayload: '{ "query": "SELECT email, ssn_last4 FROM users LIMIT 100" }',
  },
  {
    id: 'pre-review-egress',
    label: 'Confidential Egress',
    agentId: 'agt-01',
    tool: 'export_csv_report',
    actionDescription: 'Export quarterly cloud spend dataset to external storage',
    riskLevel: 'HIGH',
    samplePayload: '{ "rows": 1420, "sensitivity": "confidential", "containsPii": true }',
  },
  {
    id: 'pre-block-host',
    label: 'Protected Host File',
    agentId: 'agt-02',
    tool: 'write_protected_file',
    actionDescription: 'Modify host system authentication configuration file',
    riskLevel: 'CRITICAL',
    samplePayload: '{ "path": "/etc/agentshield/policy.conf", "protected": true }',
  },
];

export function evaluateDemoPolicyRequest(params: {
  agent: AgentIdentity;
  tool: string;
  actionDescription: string;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  samplePayload: string;
  policies: SecurityPolicy[];
}): PolicyEvaluationResult {
  const { agent, tool, actionDescription, riskLevel, samplePayload, policies } = params;
  const payloadLower = `${actionDescription} ${samplePayload}`.toLowerCase();

  const containsConfidential =
    payloadLower.includes('confidential') ||
    payloadLower.includes('pii') ||
    payloadLower.includes('ssn') ||
    payloadLower.includes('tax') ||
    riskLevel === 'HIGH' ||
    riskLevel === 'CRITICAL';

  const targetsProtectedPath =
    payloadLower.includes('/etc/') ||
    payloadLower.includes('.env') ||
    payloadLower.includes('protected') ||
    payloadLower.includes('iam');

  const evaluatedConditions: string[] = [
    `agent.status == '${agent.status}'`,
    `agent.identityVerified == ${String(agent.identityVerified)}`,
    `tool == '${tool}'`,
    `riskLevel == '${riskLevel}'`,
    `payload.confidentialOrPii == ${String(containsConfidential)}`,
    `target.protectedPath == ${String(targetsProtectedPath)}`,
  ];

  // Fail-closed operational / identity checks before rule matching
  if (agent.status === 'SUSPENDED' || agent.status === 'INACTIVE') {
    return {
      finalDecision: 'BLOCK',
      matchedPolicyId: 'GATEWAY-OP-001',
      matchedPolicyName: `Fail-Closed Operational Guard (${agent.status})`,
      matchedPriority: 0,
      explanation: `Demonstration evaluation returned BLOCK because "${agent.name}" currently has operational status ${agent.status}.`,
      evaluatedConditions,
      steps: [],
      evaluatedAt: new Date().toISOString(),
    };
  }

  if (!agent.identityVerified) {
    return {
      finalDecision: 'BLOCK',
      matchedPolicyId: 'GATEWAY-ID-002',
      matchedPolicyName: 'Fail-Closed Unverified Identity Guard',
      matchedPriority: 1,
      explanation: `Demonstration evaluation returned BLOCK because "${agent.name}" has unverified/pending simulated identity status (${agent.identityStatus}).`,
      evaluatedConditions,
      steps: [],
      evaluatedAt: new Date().toISOString(),
    };
  }

  const ordered = [...policies]
    .filter((p) => p.enabled)
    .sort((a, b) => a.priority - b.priority);

  const steps: PolicyEvaluationStep[] = [];
  let matchedPolicy: SecurityPolicy | null = null;

  for (const pol of ordered) {
    const agentTokens = pol.targetAgents.split('|').map((s) => s.trim());
    const agentMatches =
      pol.targetAgents.trim() === '*' ||
      (pol.targetAgents.trim() === 'verified:*' && agent.identityVerified) ||
      agentTokens.includes(agent.slug);

    const toolPatterns = pol.toolPattern.split('|').map((t) => t.trim());
    const toolMatches = toolPatterns.includes('*') || toolPatterns.includes(tool);

    let conditionMatches = true;
    let reason = 'Condition expression satisfied in frontend simulation.';

    const cond = pol.conditionExpression.toLowerCase();
    if (cond.includes('restricted_db') || cond.includes('assignedtools')) {
      const isDbTool = tool.includes('sql') || tool.includes('db');
      conditionMatches = isDbTool && !agent.assignedTools.includes(tool);
      reason = conditionMatches
        ? `Requested DB tool "${tool}" is outside agent's least-privilege tool list.`
        : 'Tool is explicitly bound or not a restricted DB connector.';
    } else if (cond.includes('confidential') || cond.includes('containspii')) {
      conditionMatches = containsConfidential;
      reason = conditionMatches
        ? 'Confidential sensitivity, PII markers, or high-risk payload detected.'
        : 'No confidential/PII markers detected in action or sample payload.';
    } else if (cond.includes('/etc/') || cond.includes('protected')) {
      conditionMatches =
        targetsProtectedPath ||
        tool === 'write_protected_file' ||
        tool === 'modify_iam_role';
      reason = conditionMatches
        ? 'Protected host path or IAM control-plane target matched.'
        : 'Target does not reference protected host/IAM paths.';
    } else if (cond.includes("sensitivity == 'public'")) {
      conditionMatches = agent.identityVerified && !containsConfidential;
      reason = conditionMatches
        ? 'Verified identity with non-confidential public scope.'
        : 'Requires verified identity without confidential risk markers.';
    } else if (cond.includes("impact == 'high'")) {
      conditionMatches = riskLevel === 'HIGH' || riskLevel === 'CRITICAL';
      reason = conditionMatches
        ? `High-impact action (${riskLevel}) triggered human review requirement.`
        : 'Action risk level is below high-impact threshold.';
    }

    const matched = agentMatches && toolMatches && conditionMatches;
    steps.push({
      policyId: pol.id,
      policyName: pol.name,
      priority: pol.priority,
      matched,
      decision: pol.decision,
      reason: !agentMatches
        ? 'Target agent selector did not match.'
        : !toolMatches
          ? 'Tool pattern did not match requested tool.'
          : reason,
    });

    if (matched && matchedPolicy === null) {
      matchedPolicy = pol;
    }
  }

  if (matchedPolicy) {
    return {
      finalDecision: matchedPolicy.decision,
      matchedPolicyId: matchedPolicy.id,
      matchedPolicyName: matchedPolicy.name,
      matchedPriority: matchedPolicy.priority,
      explanation: `Simulated match on ${matchedPolicy.id} (Priority ${matchedPolicy.priority}): ${matchedPolicy.rationale}`,
      evaluatedConditions,
      steps,
      evaluatedAt: new Date().toISOString(),
    };
  }

  const fallbackDecision: DecisionType = agent.assignedTools.includes(tool) ? 'ALLOW' : 'BLOCK';
  return {
    finalDecision: fallbackDecision,
    matchedPolicyId: null,
    matchedPolicyName:
      fallbackDecision === 'ALLOW'
        ? 'Default Least-Privilege Tool Binding'
        : 'Default Fail-Closed Deny',
    matchedPriority: null,
    explanation:
      fallbackDecision === 'ALLOW'
        ? `No blocking/review rule matched; "${tool}" is within "${agent.name}"'s assigned tools.`
        : `No active rule permitted "${tool}" and it is not in "${agent.name}"'s assigned tools.`,
    evaluatedConditions,
    steps,
    evaluatedAt: new Date().toISOString(),
  };
}
