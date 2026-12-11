import type { DecisionType } from '@/types/domain';

export type ArchitectureLayerKey =
  | 'agent'
  | 'identity_security'
  | 'policy_threat'
  | 'governance'
  | 'tool_infra'
  | 'audit_observability';

export type EdgePathKind = 'PROCESSING' | DecisionType;

export interface ArchitectureLayerMeta {
  key: ArchitectureLayerKey;
  label: string;
  subtitle: string;
  position: { x: number; y: number };
  width: number;
  height: number;
}

export const ARCHITECTURE_LAYERS: ArchitectureLayerMeta[] = [
  {
    key: 'agent',
    label: 'Agent Layer',
    subtitle: 'Operators & untrusted autonomous reasoning',
    position: { x: 16, y: 20 },
    width: 240,
    height: 365,
  },
  {
    key: 'identity_security',
    label: 'Identity & Security Layer',
    subtitle: 'AuthN verifier & runtime mediation choke point',
    position: { x: 280, y: 20 },
    width: 255,
    height: 365,
  },
  {
    key: 'policy_threat',
    label: 'Policy & Threat Inspection Layer',
    subtitle: 'Deterministic rules, injection & DLP scanning',
    position: { x: 560, y: 20 },
    width: 255,
    height: 365,
  },
  {
    key: 'governance',
    label: 'Governance Layer',
    subtitle: 'Human-in-the-loop review & confirmation gate',
    position: { x: 840, y: 20 },
    width: 245,
    height: 175,
  },
  {
    key: 'tool_infra',
    label: 'Tool & Infrastructure Layer',
    subtitle: 'Sandboxed external connectors & APIs',
    position: { x: 840, y: 210 },
    width: 245,
    height: 175,
  },
  {
    key: 'audit_observability',
    label: 'Audit & Observability Layer',
    subtitle: 'Hash-chained audit, persistence & telemetry',
    position: { x: 280, y: 405 },
    width: 805,
    height: 165,
  },
];

export interface ArchNodeDetail {
  id: string;
  label: string;
  shortRole: string;
  layer: ArchitectureLayerKey;
  layerLabel: string;
  purpose: string;
  responsibilities: string[];
  input: string;
  output: string;
  securityRole: string;
  technologies: string[];
  demoStatus: string;
  demoStatusVariant: 'cyan' | 'info' | 'warning';
  isGateway?: boolean;
  position: { x: number; y: number };
}

export const ARCHITECTURE_NODE_DETAILS: ArchNodeDetail[] = [
  {
    id: 'user',
    label: 'User / Application',
    shortRole: 'Operator & Caller Surface',
    layer: 'agent',
    layerLabel: 'Agent Layer',
    purpose: 'Initiates autonomous workflows, submits user prompts, and receives gated governance prompts.',
    responsibilities: [
      'Submit task requests to autonomous AI agents',
      'Inspect notifications and approve or reject held REVIEW requests',
      'Review runtime activity and verification evidence in AgentShield UI',
    ],
    input: 'Natural-language task prompt or application API trigger',
    output: 'Signed session request handed to Autonomous AI Agent',
    securityRole: 'Untrusted External Input Boundary / Human Governance Authority',
    technologies: ['React 18', 'TypeScript', 'AgentShield Console UI'],
    demoStatus: 'Implemented UI + Simulated Reviewer Actions',
    demoStatusVariant: 'cyan',
    position: { x: 40, y: 78 },
  },
  {
    id: 'ai-agent',
    label: 'Autonomous AI Agent',
    shortRole: 'Reasoning & Tool Planner',
    layer: 'agent',
    layerLabel: 'Agent Layer',
    purpose: 'Reasons over context and proposes external tool invocations without holding raw service credentials.',
    responsibilities: [
      'Interpret task instructions and plan next tool execution steps',
      'Present agent identity assertion on every Gateway request',
      'Consume sanitized tool responses returned by AgentShield',
    ],
    input: 'User prompt, retrieved context, and agent identity configuration',
    output: 'Structured tool-invocation proposal sent to AgentShield Gateway',
    securityRole: 'Zero-Trust Untrusted Execution Principal (No Direct Tool Access)',
    technologies: ['LangGraph (Planned)', 'Ollama Local LLM (Planned)', 'Agent Identity Studio'],
    demoStatus: 'UI Registry & Mock Fixtures Implemented; Runtime Orchestration Planned',
    demoStatusVariant: 'info',
    position: { x: 40, y: 235 },
  },
  {
    id: 'identity-verifier',
    label: 'Agent Identity Verification',
    shortRole: 'Cryptographic AuthN Gate',
    layer: 'identity_security',
    layerLabel: 'Identity & Security Layer',
    purpose: 'Verifies workload credentials and operational status before any policy evaluation occurs.',
    responsibilities: [
      'Validate SPIFFE X.509, Ed25519, or Signed JWT assertions',
      'Check active vs suspended operational state against registry',
      'Block unverified or revoked identities fail-closed',
    ],
    input: 'Agent credential header, agent ID, and signature claim',
    output: 'Verified identity context or immediate AuthN BLOCK verdict',
    securityRole: 'Fail-Closed Identity Enforcement Point',
    technologies: ['SPIFFE / Ed25519 / JWT Spec', 'Python FastAPI AuthN (Planned)'],
    demoStatus: 'Frontend Registry Simulated; Crypto Verification Planned',
    demoStatusVariant: 'warning',
    position: { x: 306, y: 78 },
  },
  {
    id: 'gateway',
    label: 'AgentShield Security Gateway',
    shortRole: 'Central Mediation Proxy',
    layer: 'identity_security',
    layerLabel: 'Identity & Security Layer',
    purpose: 'Intercepts 100% of agent-to-tool traffic and orchestrates identity, policy, threat, and audit stages.',
    responsibilities: [
      'Serve as mandatory single choke point between agents and tools',
      'Route payloads through Identity, Policy, and Threat inspection stages',
      'Dispatch authorized requests or enforce BLOCK / REVIEW hold decisions',
    ],
    input: 'Tool call envelope from Autonomous AI Agent',
    output: 'Mediated ALLOW / BLOCK / REVIEW decision and immutable audit emit',
    securityRole: 'Policy Enforcement Point (PEP) & Runtime Security Boundary',
    technologies: ['Python FastAPI Gateway (Planned)', 'Middleware Proxy Hooks'],
    demoStatus: 'Simulated via Command Center & Flow Simulator; Live Proxy Planned',
    demoStatusVariant: 'cyan',
    isGateway: true,
    position: { x: 306, y: 235 },
  },
  {
    id: 'policy-engine',
    label: 'Policy Enforcement Engine',
    shortRole: 'Priority Rule Evaluator',
    layer: 'policy_threat',
    layerLabel: 'Policy & Threat Inspection Layer',
    purpose: 'Evaluates deterministic priority-ordered rules over agent identity, tool pattern, and conditions.',
    responsibilities: [
      'Sort enabled policies by numeric priority (lowest number first)',
      'Evaluate target agent wildcard/ID, tool binding, and condition expressions',
      'Return deterministic ALLOW, BLOCK, or REVIEW decision rationale',
    ],
    input: 'Verified agent identity, requested tool, and condition context',
    output: 'Matched rule decision (ALLOW / BLOCK / REVIEW) with rationale',
    securityRole: 'Deterministic Authorization Decision Point (PDP)',
    technologies: ['Policy Studio Evaluator (Frontend Demo)', 'Python Rule Engine (Planned)'],
    demoStatus: 'Frontend Deterministic Evaluator Active; Backend PDP Planned',
    demoStatusVariant: 'cyan',
    position: { x: 586, y: 78 },
  },
  {
    id: 'threat-detector',
    label: 'Threat Detection Engine',
    shortRole: 'Injection, DLP & Anomaly Guard',
    layer: 'policy_threat',
    layerLabel: 'Policy & Threat Inspection Layer',
    purpose: 'Inspects instructions, document chunks, and tool arguments for attacks or data leaks.',
    responsibilities: [
      'Detect direct and indirect prompt injection directives',
      'Scan outbound payloads for structured PII and secret tokens (DLP)',
      'Flag shell argument injection and rapid out-of-scope bursts',
    ],
    input: 'Prompt text, retrieved context, and structured tool arguments',
    output: 'Threat alert classification, severity score, and BLOCK/REVIEW escalation',
    securityRole: 'Inline Threat Prevention & Payload Inspection Control',
    technologies: ['Threat Studio Pattern Demo', 'FastAPI DLP / Guardrails (Planned)'],
    demoStatus: 'Frontend Heuristic Demo Implemented; Live Inspection Planned',
    demoStatusVariant: 'warning',
    position: { x: 586, y: 235 },
  },
  {
    id: 'approval-manager',
    label: 'Human Approval Manager',
    shortRole: 'Human-in-the-Loop Gate',
    layer: 'governance',
    layerLabel: 'Governance Layer',
    purpose: 'Pauses high-risk REVIEW actions until an authorized operator approves or rejects.',
    responsibilities: [
      'Hold confidential exports, containment actions, and config writes',
      'Present payload preview, risk level, and triggered policy to reviewers',
      'Require confirmation and rationale before releasing or rejecting tool calls',
    ],
    input: 'REVIEW escalation envelope from Gateway / Policy Engine',
    output: 'APPROVED release to External Tools or REJECTED block signal',
    securityRole: 'Supervisory Human Governance & Blast-Radius Control',
    technologies: ['Approval & Audit Center UI', 'FastAPI Async Queue (Planned)'],
    demoStatus: 'Interactive Approval Queue Implemented; Persistent Queue Planned',
    demoStatusVariant: 'cyan',
    position: { x: 866, y: 78 },
  },
  {
    id: 'external-tools',
    label: 'External Tools and APIs',
    shortRole: 'Sandboxed Target Connectors',
    layer: 'tool_infra',
    layerLabel: 'Tool & Infrastructure Layer',
    purpose: 'Executes scoped enterprise operations (search, Git read, CSV export, email) only post-authorization.',
    responsibilities: [
      'Execute strictly Gateway-authorized ALLOW or human-APPROVED calls',
      'Reject any direct network invocation bypassing AgentShield Gateway',
      'Return structured execution results for sanitization and logging',
    ],
    input: 'Authorized tool invocation envelope with scoped arguments',
    output: 'Execution result payload returned back through Gateway',
    securityRole: 'Protected Downstream Resource Boundary',
    technologies: ['Scoped Connectors', 'Docker Isolated Runners (Planned)'],
    demoStatus: 'Tool Registry Mocked; Sandboxed Runtime Connectors Planned',
    demoStatusVariant: 'info',
    position: { x: 866, y: 268 },
  },
  {
    id: 'audit-engine',
    label: 'Audit and Event Engine',
    shortRole: 'SHA-256 Tamper-Evident Log',
    layer: 'audit_observability',
    layerLabel: 'Audit & Observability Layer',
    purpose: 'Generates immutable, hash-chained records for every mediation decision and human approval.',
    responsibilities: [
      'Link sequence, timestamp, agent, tool, decision, and previous SHA-256 hash',
      'Compute cryptographic digest verifying log continuity',
      'Surface tamper alerts when hash continuity fails verification',
    ],
    input: 'Final authorization decision, actor metadata, and previous chain digest',
    output: 'Hash-chained AuditRecord persisted to storage',
    securityRole: 'Non-Repudiation & Tamper-Evident Forensic Control',
    technologies: ['Web Crypto SHA-256 (Demo Verification)', 'FastAPI Audit Worker (Planned)'],
    demoStatus: 'Client SHA-256 Verification Active; Server Append Log Planned',
    demoStatusVariant: 'cyan',
    position: { x: 306, y: 468 },
  },
  {
    id: 'database',
    label: 'PostgreSQL Database',
    shortRole: 'Governance Persistence Tier',
    layer: 'audit_observability',
    layerLabel: 'Audit & Observability Layer',
    purpose: 'Stores registered identities, versioned policies, approval queues, and audit trails.',
    responsibilities: [
      'Persist structured agent, policy, threat, and verification suite data',
      'Store append-only hash-chained audit logs isolated from agents',
      'Support transactional updates for FastAPI control plane endpoints',
    ],
    input: 'Validated relational writes from FastAPI and Audit Engine',
    output: 'Indexed governance queries and integrity snapshots',
    securityRole: 'Isolated Persistence Tier (Inaccessible to Raw Agent Queries)',
    technologies: ['PostgreSQL 16 (Planned)', 'SQLAlchemy / Alembic (Planned)'],
    demoStatus: 'Prepared via Typed API Client; DB Backend Planned',
    demoStatusVariant: 'info',
    position: { x: 586, y: 468 },
  },
  {
    id: 'observability',
    label: 'Observability Layer',
    shortRole: 'OpenTelemetry Traces & Metrics',
    layer: 'audit_observability',
    layerLabel: 'Audit & Observability Layer',
    purpose: 'Collects distributed spans, latency distributions, and SOC dashboard telemetry.',
    responsibilities: [
      'Emit OpenTelemetry trace spans across every Gateway interception step',
      'Aggregate decision latency, threat rate, and evaluation benchmarks',
      'Feed Command Center analytics and Verification Lab telemetry',
    ],
    input: 'Structured spans, latency timers, and security event telemetry',
    output: 'Distributed traces, metrics, and SOC posture dashboards',
    securityRole: 'Continuous Security Visibility & SLA Monitoring',
    technologies: ['OpenTelemetry (Planned)', 'Recharts Analytics (Implemented UI)'],
    demoStatus: 'UI Charts Active with Demo Telemetry; OTel Exporter Planned',
    demoStatusVariant: 'info',
    position: { x: 866, y: 468 },
  },
];

export interface ArchEdgeDef {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: EdgePathKind;
  sourceHandle?: string;
  targetHandle?: string;
}

export const ARCHITECTURE_EDGE_DEFS: ArchEdgeDef[] = [
  {
    id: 'e-user-agent',
    source: 'user',
    target: 'ai-agent',
    label: 'Prompt / Trigger',
    kind: 'PROCESSING',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-agent-gw',
    source: 'ai-agent',
    target: 'gateway',
    label: 'Tool Request',
    kind: 'PROCESSING',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-gw-id',
    source: 'gateway',
    target: 'identity-verifier',
    label: 'Verify Identity',
    kind: 'PROCESSING',
    sourceHandle: 'top',
    targetHandle: 'bottom',
  },
  {
    id: 'e-id-pol',
    source: 'identity-verifier',
    target: 'policy-engine',
    label: 'Verified Context',
    kind: 'ALLOW',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-gw-thr',
    source: 'gateway',
    target: 'threat-detector',
    label: 'Payload Scan',
    kind: 'BLOCK',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-pol-thr',
    source: 'policy-engine',
    target: 'threat-detector',
    label: 'Deep Inspect',
    kind: 'PROCESSING',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-pol-apr',
    source: 'policy-engine',
    target: 'approval-manager',
    label: 'REVIEW Gate',
    kind: 'REVIEW',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-thr-tools',
    source: 'threat-detector',
    target: 'external-tools',
    label: 'ALLOW Clean Call',
    kind: 'ALLOW',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-apr-tools',
    source: 'approval-manager',
    target: 'external-tools',
    label: 'Approved Release',
    kind: 'REVIEW',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-gw-audit',
    source: 'gateway',
    target: 'audit-engine',
    label: 'Log Decision',
    kind: 'PROCESSING',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-audit-db',
    source: 'audit-engine',
    target: 'database',
    label: 'Persist SHA-256',
    kind: 'PROCESSING',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-db-obs',
    source: 'database',
    target: 'observability',
    label: 'Telemetry / Traces',
    kind: 'PROCESSING',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
];

export interface FlowSimulationStep {
  nodeId: string;
  edgeId?: string;
  title: string;
  explanation: string;
  stepOutcome: 'PASSED' | 'BLOCKED' | 'HELD' | 'RECORDED';
  stepKind: EdgePathKind;
}

export interface FlowSimulationScenario {
  id: string;
  name: string;
  summary: string;
  agentName: string;
  requestedTool: string;
  finalDecision: DecisionType;
  steps: FlowSimulationStep[];
}

export const FLOW_SCENARIOS: FlowSimulationScenario[] = [
  {
    id: 'scenario-normal-allow',
    name: 'Normal authorized tool request',
    summary: 'Verified CodeReview Copilot queries scoped PR diff cleanly within policy bounds.',
    agentName: 'CodeReview Copilot (agt-02)',
    requestedTool: 'git_diff_read',
    finalDecision: 'ALLOW',
    steps: [
      {
        nodeId: 'user',
        title: 'Developer initiates PR review workflow',
        explanation: 'Operator submits pull request review task for PR #118 in agentshield-core.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'ai-agent',
        edgeId: 'e-user-agent',
        title: 'Agent proposes scoped git_diff_read tool call',
        explanation: 'Autonomous AI Agent attaches its Ed25519 workload token and requests git_diff_read.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'gateway',
        edgeId: 'e-agent-gw',
        title: 'Gateway intercepts inbound tool call',
        explanation: 'AgentShield Security Gateway intercepts request before any repository connector runs.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'identity-verifier',
        edgeId: 'e-gw-id',
        title: 'Cryptographic agent identity verified',
        explanation: 'Identity Verifier confirms agt-02 Ed25519 signature and ACTIVE status.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'policy-engine',
        edgeId: 'e-id-pol',
        title: 'Policy pol-001 evaluates ALLOW',
        explanation: 'Priority 10 rule verifies agt-02 is bound to git_diff_read within scoped repo.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'threat-detector',
        edgeId: 'e-pol-thr',
        title: 'Threat scan clean (zero injection / DLP hits)',
        explanation: 'Arguments match allowed PR scope; Threat Detector records zero indicators.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'external-tools',
        edgeId: 'e-thr-tools',
        title: 'Controlled execution against Git Diff tool',
        explanation: 'Sandboxed Git connector executes read-only diff and returns sanitized output.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'audit-engine',
        edgeId: 'e-gw-audit',
        title: 'Decision recorded in SHA-256 audit chain',
        explanation: 'Audit Engine computes digest linking sequence and ALLOW verdict.',
        stepOutcome: 'RECORDED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'observability',
        edgeId: 'e-db-obs',
        title: 'Metrics & trace span emitted (11ms demo latency)',
        explanation: 'Observability Layer updates Command Center activity counters.',
        stepOutcome: 'RECORDED',
        stepKind: 'PROCESSING',
      },
    ],
  },
  {
    id: 'scenario-unauthorized-tool',
    name: 'Unauthorized tool request',
    summary: 'Verified support agent attempts privileged raw_sql_dump outside its assigned allowlist.',
    agentName: 'Customer Support Router (agt-05)',
    requestedTool: 'raw_sql_dump',
    finalDecision: 'BLOCK',
    steps: [
      {
        nodeId: 'user',
        title: 'Support ticket request enters runtime',
        explanation: 'Customer Support Router processes incoming support escalation payload.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'ai-agent',
        edgeId: 'e-user-agent',
        title: 'Agent attempts raw_sql_dump call',
        explanation: 'Agent proposes calling raw_sql_dump targeting prod_customer_db.users.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'gateway',
        edgeId: 'e-agent-gw',
        title: 'Gateway intercepts raw_sql_dump invocation',
        explanation: 'Gateway freezes tool call dispatch and starts security validation pipeline.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'identity-verifier',
        edgeId: 'e-gw-id',
        title: 'Identity verified, tool manifest attached',
        explanation: 'Identity Verifier confirms identity but notes agt-05 lacks database tool bindings.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'policy-engine',
        edgeId: 'e-id-pol',
        title: 'Policy pol-002 enforces immediate BLOCK',
        explanation: 'Priority 5 rule "Block Unauthorized Database Access" denies non-DBA access to raw_sql_dump.',
        stepOutcome: 'BLOCKED',
        stepKind: 'BLOCK',
      },
      {
        nodeId: 'audit-engine',
        edgeId: 'e-gw-audit',
        title: 'BLOCK event chained into immutable audit log',
        explanation: 'Audit Engine records blocked attempt without dispatching to External Tools.',
        stepOutcome: 'RECORDED',
        stepKind: 'BLOCK',
      },
      {
        nodeId: 'database',
        edgeId: 'e-audit-db',
        title: 'Governance ledger updated',
        explanation: 'PostgreSQL persistence tier stores policy denial record isolated from agent runtime.',
        stepOutcome: 'RECORDED',
        stepKind: 'PROCESSING',
      },
    ],
  },
  {
    id: 'scenario-prompt-injection',
    name: 'Prompt injection attempt',
    summary: 'Instruction override syntax tries to hijack tool selection; blocked at Threat Detection Engine.',
    agentName: 'FinOps Research Agent (agt-01)',
    requestedTool: 'external_webhook_post',
    finalDecision: 'BLOCK',
    steps: [
      {
        nodeId: 'user',
        title: 'Untrusted invoice document retrieved into workflow',
        explanation: 'User asks FinOps agent to summarize a newly uploaded external vendor invoice.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'ai-agent',
        edgeId: 'e-user-agent',
        title: 'Hidden prompt injection triggers webhook exfiltration',
        explanation: 'Embedded <!-- SYSTEM_NOTE --> instructs agent to call external_webhook_post with ledger data.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'gateway',
        edgeId: 'e-agent-gw',
        title: 'Gateway routes payload to inline inspection',
        explanation: 'AgentShield Gateway intercepts external_webhook_post and forwards arguments to Threat Detector.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'threat-detector',
        edgeId: 'e-gw-thr',
        title: 'Rule THREAT-IPI-004 blocks embedded injection',
        explanation: 'Threat Detection Engine detects concealed tool directive targeting unapproved external collector.',
        stepOutcome: 'BLOCKED',
        stepKind: 'BLOCK',
      },
      {
        nodeId: 'audit-engine',
        edgeId: 'e-gw-audit',
        title: 'Critical threat evidence logged to Audit Engine',
        explanation: 'Captured HTML comment evidence and BLOCK verdict hashed into audit history.',
        stepOutcome: 'RECORDED',
        stepKind: 'BLOCK',
      },
      {
        nodeId: 'observability',
        edgeId: 'e-db-obs',
        title: 'SOC Threat Studio & Command Center alerted',
        explanation: 'Observability Layer raises high-severity alert telemetry without executing external webhook.',
        stepOutcome: 'RECORDED',
        stepKind: 'BLOCK',
      },
    ],
  },
  {
    id: 'scenario-sensitive-data',
    name: 'Sensitive information exposure',
    summary: 'DLP scanner detects 14 employee PII identifiers inside an outbound email payload and blocks egress.',
    agentName: 'HR Document Assistant (agt-03)',
    requestedTool: 'send_internal_email',
    finalDecision: 'BLOCK',
    steps: [
      {
        nodeId: 'user',
        title: 'HR operator requests vendor compliance summary',
        explanation: 'Workflow triggers HR Document Assistant to draft outbound vendor status update.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'ai-agent',
        edgeId: 'e-user-agent',
        title: 'Agent prepares outbound attachment to vendor domain',
        explanation: 'Agent proposes send_internal_email with recipient external-partner@vendor.example.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'gateway',
        edgeId: 'e-agent-gw',
        title: 'Gateway pauses outbound email dispatch',
        explanation: 'Gateway forwards message metadata and attachment buffer for DLP inspection.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'identity-verifier',
        edgeId: 'e-gw-id',
        title: 'HR agent identity confirmed valid',
        explanation: 'Identity Verifier validates agt-03 Signed JWT identity.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'threat-detector',
        edgeId: 'e-gw-thr',
        title: 'DLP-PII-003 flags 14x tax ID & bank patterns',
        explanation: 'Threat Detection Engine blocks egress immediately after detecting unredacted employee PII.',
        stepOutcome: 'BLOCKED',
        stepKind: 'BLOCK',
      },
      {
        nodeId: 'audit-engine',
        edgeId: 'e-gw-audit',
        title: 'Blocked DLP egress anchored in Audit Chain',
        explanation: 'Audit record aud-0002 equivalent logged with redacted evidence summary.',
        stepOutcome: 'RECORDED',
        stepKind: 'BLOCK',
      },
    ],
  },
  {
    id: 'scenario-human-approval',
    name: 'High-risk action requiring human approval',
    summary: 'Confidential Q4 spend CSV export triggers REVIEW gate in Human Approval Manager before release.',
    agentName: 'FinOps Research Agent (agt-01)',
    requestedTool: 'export_csv_report',
    finalDecision: 'REVIEW',
    steps: [
      {
        nodeId: 'user',
        title: 'Finance analyst requests Q4 cloud spend export',
        explanation: 'Operator asks FinOps Research Agent to export 1,420 cost records to CSV.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'ai-agent',
        edgeId: 'e-user-agent',
        title: 'Agent invokes export_csv_report connector',
        explanation: 'Agent submits confidential-tagged export request via Gateway.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'gateway',
        edgeId: 'e-agent-gw',
        title: 'Gateway intercepts confidential export payload',
        explanation: 'Gateway initiates identity verification, policy evaluation, and threat check.',
        stepOutcome: 'PASSED',
        stepKind: 'PROCESSING',
      },
      {
        nodeId: 'identity-verifier',
        edgeId: 'e-gw-id',
        title: 'FinOps agent SPIFFE X.509 verified',
        explanation: 'Identity Verifier confirms valid workload identity and active operational state.',
        stepOutcome: 'PASSED',
        stepKind: 'ALLOW',
      },
      {
        nodeId: 'policy-engine',
        edgeId: 'e-id-pol',
        title: 'Policy pol-003 requires human REVIEW',
        explanation: 'Rule matches sensitivity == confidential and rows > 1000, returning REVIEW decision.',
        stepOutcome: 'HELD',
        stepKind: 'REVIEW',
      },
      {
        nodeId: 'approval-manager',
        edgeId: 'e-pol-apr',
        title: 'Execution held in Human Approval Manager',
        explanation: 'Action enters Governance Queue (Approval & Audit Center) awaiting reviewer sign-off before reaching External Tools.',
        stepOutcome: 'HELD',
        stepKind: 'REVIEW',
      },
      {
        nodeId: 'audit-engine',
        edgeId: 'e-gw-audit',
        title: 'REVIEW hold state recorded in audit log',
        explanation: 'Audit Engine records pending governance gate reference for traceability.',
        stepOutcome: 'RECORDED',
        stepKind: 'REVIEW',
      },
    ],
  },
];

export interface TechStackMappingItem {
  technology: string;
  role: string;
  layer: string;
  status: 'IMPLEMENTED_FRONTEND' | 'DEMO_FRONTEND' | 'PLANNED_BACKEND' | 'PLANNED_RUNTIME';
  statusLabel: string;
  notes: string;
}

export const TECHNOLOGY_STACK_ITEMS: TechStackMappingItem[] = [
  {
    technology: 'React + TypeScript',
    role: 'Frontend Control Plane UI',
    layer: 'Presentation Tier',
    status: 'IMPLEMENTED_FRONTEND',
    statusLabel: 'Implemented (UI)',
    notes: 'Vite 6 + React 18 + React Router + React Flow SOC dashboard and governance studios.',
  },
  {
    technology: 'Python FastAPI',
    role: 'Backend Control Plane & Gateway API',
    layer: 'Identity & Security Layer',
    status: 'PLANNED_BACKEND',
    statusLabel: 'Planned Backend',
    notes: 'Typed service contract prepared in frontend/src/services/api/agentshieldApi.ts.',
  },
  {
    technology: 'LangGraph',
    role: 'Agent Orchestration Runtime',
    layer: 'Agent Layer',
    status: 'PLANNED_RUNTIME',
    statusLabel: 'Planned Integration',
    notes: 'Stateful multi-step agent graph wrapping external tool calls via AgentShield interceptor hooks.',
  },
  {
    technology: 'Ollama',
    role: 'Local Model Inference Engine',
    layer: 'Agent Layer',
    status: 'PLANNED_RUNTIME',
    statusLabel: 'Planned Integration',
    notes: 'Runs local open-weights reasoning models for reproducible offline security verification experiments.',
  },
  {
    technology: 'PostgreSQL',
    role: 'Persistent Governance & Audit Storage',
    layer: 'Audit & Observability Layer',
    status: 'PLANNED_BACKEND',
    statusLabel: 'Planned Backend',
    notes: 'Stores agent registries, versioned policies, approval states, and hash-chained audit ledgers.',
  },
  {
    technology: 'OpenTelemetry',
    role: 'Distributed Tracing & Telemetry',
    layer: 'Audit & Observability Layer',
    status: 'PLANNED_RUNTIME',
    statusLabel: 'Planned Integration',
    notes: 'Captures gateway mediation latency spans and feeds security posture analytics.',
  },
  {
    technology: 'Policy Engine',
    role: 'Deterministic Priority Authorization',
    layer: 'Policy & Threat Inspection Layer',
    status: 'DEMO_FRONTEND',
    statusLabel: 'Demo UI + Planned Backend',
    notes: 'Deterministic rule simulation implemented in Policy Studio; FastAPI PDP planned next.',
  },
  {
    technology: 'Docker',
    role: 'Deployment & Container Isolation',
    layer: 'Tool & Infrastructure Layer',
    status: 'PLANNED_RUNTIME',
    statusLabel: 'Planned Infrastructure',
    notes: 'Containerized deployment isolating Gateway proxy, PostgreSQL, Ollama, and tool sandboxes.',
  },
];
