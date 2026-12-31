export interface GovernanceWorkflowStage {
  step: number;
  title: string;
  actor: string;
  summary: string;
}

export const HITL_GOVERNANCE_STAGES: GovernanceWorkflowStage[] = [
  {
    step: 1,
    title: 'AI Agent Request',
    actor: 'Autonomous Agent',
    summary: 'Agent proposes a privileged tool invocation with workload identity claims.',
  },
  {
    step: 2,
    title: 'Security Gateway',
    actor: 'AgentShield PEP',
    summary: 'Evaluates tool calls routed through the AgentShield PEP boundary before any registered connector is invoked.',
  },
  {
    step: 3,
    title: 'Policy Evaluation',
    actor: 'Policy Engine',
    summary: 'Priority rules check target agent, tool bindings, and resource constraints.',
  },
  {
    step: 4,
    title: 'Risk Assessment',
    actor: 'Threat & DLP Guard',
    summary: 'Evaluates sensitivity tags, PII volume, blast radius, and payload safety.',
  },
  {
    step: 5,
    title: 'Human Approval',
    actor: 'Governance Queue',
    summary: 'REVIEW verdicts pause execution with bounded expiry SLA for operator decision.',
  },
  {
    step: 6,
    title: 'Allow or Reject',
    actor: 'Authorized Reviewer',
    summary: 'Operator confirms or denies with mandatory rationale; expired gates fail-closed.',
  },
  {
    step: 7,
    title: 'Audit Record',
    actor: 'Audit Engine',
    summary: 'Outcome links via SHA-256 hash chain for tamper-evident traceability.',
  },
];

export const GOVERNANCE_SAFEGUARDS = [
  {
    title: 'High-Risk Action Identification',
    detail:
      'Actions crossing confidential data thresholds (>1,000 rows), modifying protected configs (.env), sending outbound mail, or quarantining live sessions automatically trigger REVIEW.',
  },
  {
    title: 'Human Approval & Mandatory Rationale',
    detail:
      'Operators must inspect payload previews and supply a written justification inside the confirmation dialog before any approval or rejection is recorded.',
  },
  {
    title: 'Fail-Closed Approval Expiry',
    detail:
      'Every held request enforces a bounded SLA deadline (30–90 minutes). If untouched before expiry, status transitions to EXPIRED and downstream tool dispatch remains denied.',
  },
];
