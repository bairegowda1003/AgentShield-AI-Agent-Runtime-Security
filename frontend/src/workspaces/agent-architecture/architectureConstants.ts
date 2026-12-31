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
    subtitle: 'Operators & autonomous reasoning',
    position: { x: 12, y: 14 },
    width: 236,
    height: 388,
  },
  {
    key: 'identity_security',
    label: 'Identity & Security Layer',
    subtitle: 'AuthN gate & runtime gateway',
    position: { x: 292, y: 14 },
    width: 236,
    height: 388,
  },
  {
    key: 'policy_threat',
    label: 'Policy & Threat Inspection Layer',
    subtitle: 'Deterministic rules & DLP scan',
    position: { x: 572, y: 14 },
    width: 236,
    height: 388,
  },
  {
    key: 'governance',
    label: 'Governance Layer',
    subtitle: 'Human-in-the-loop review gate',
    position: { x: 852, y: 14 },
    width: 236,
    height: 184,
  },
  {
    key: 'tool_infra',
    label: 'Tool & Infrastructure Layer',
    subtitle: 'Sandboxed connectors & APIs',
    position: { x: 852, y: 218 },
    width: 236,
    height: 184,
  },
  {
    key: 'audit_observability',
    label: 'Audit & Observability Layer',
    subtitle: 'Hash-chained audit, persistence & telemetry',
    position: { x: 12, y: 438 },
    width: 1076,
    height: 156,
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
    position: { x: 24, y: 76 },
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
    position: { x: 24, y: 274 },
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
    technologies: ['Ed25519 SPKI Verification (Implemented)', 'SPIFFE / JWT (Future Extension)'],
    demoStatus: 'Backend Ed25519 Challenge/Verify Active; Simulated in Demo Mode',
    demoStatusVariant: 'cyan',
    position: { x: 304, y: 76 },
  },
  {
    id: 'gateway',
    label: 'AgentShield Security Gateway',
    shortRole: 'Central Mediation Proxy',
    layer: 'identity_security',
    layerLabel: 'Identity & Security Layer',
    purpose: 'Serves as the Policy Enforcement Point (PEP) for tool requests routed through AgentShield, orchestrating identity, grant, threat, DLP, policy, and audit stages.',
    responsibilities: [
      'Enforce single control-plane mediation for registered tool invocations routed via /api/v1/gateway/*',
      'Route payloads through Identity, Tool Grant, Threat, DLP, and Policy checks',
      'Dispatch allowlisted safe tool calls or enforce BLOCK / REVIEW hold decisions',
    ],
    input: 'Authenticated PEP or operator-proxied tool invocation envelope',
    output: 'Mediated ALLOW / BLOCK / REVIEW decision and SHA-256 audit event',
    securityRole: 'Policy Enforcement Point (PEP) & Runtime Security Boundary',
    technologies: ['Python FastAPI Gateway (Implemented)', 'PEP Token + Operator JWT Proxy'],
    demoStatus: 'Backend Runtime Gateway Active (API Mode); Flow Simulator in Browser',
    demoStatusVariant: 'cyan',
    isGateway: true,
    position: { x: 304, y: 274 },
  },
  {
    id: 'policy-engine',
    label: 'Policy Enforcement Engine',
    shortRole: 'Priority Rule Evaluator',
    layer: 'policy_threat',
    layerLabel: 'Policy & Threat Inspection Layer',
    purpose: 'Evaluates deterministic priority-ordered rules over agent identity, tool pattern, canonicalized resource paths, and context conditions.',
    responsibilities: [
      'Sort enabled policies deterministically by priority (DENY > REQUIRE_APPROVAL > ALLOW)',
      'Evaluate target agent assignments, canonical resource paths, and condition operators',
      'Fail closed on unverified agents, missing policies, or unexpected evaluation errors',
    ],
    input: 'Verified agent identity, requested tool, resource, and bound context',
    output: 'Deterministic ALLOW / DENY / REQUIRE_APPROVAL decision with rationale',
    securityRole: 'Deterministic Authorization Decision Point (PDP)',
    technologies: ['Python Deterministic PDP (Implemented)', 'Policy Studio Simulator'],
    demoStatus: 'Backend PDP & UI Playground Active; Simulators Use Demo Fixtures in Demo Mode',
    demoStatusVariant: 'cyan',
    position: { x: 584, y: 76 },
  },
  {
    id: 'threat-detector',
    label: 'Threat Detection Engine',
    shortRole: 'Injection, DLP & Anomaly Guard',
    layer: 'policy_threat',
    layerLabel: 'Policy & Threat Inspection Layer',
    purpose: 'Inspects tool requests and arguments for prompt injection, dangerous patterns, and PII/secret exposure.',
    responsibilities: [
      'Detect direct/indirect prompt injection and path traversal patterns deterministically',
      'Scan payloads for structured PII and secret tokens via DLP inspector',
      'Optionally invoke local Ollama as non-authoritative advisory risk triage when enabled',
    ],
    input: 'Prompt/request text, tool name, and structured tool arguments',
    output: 'Threat classification, DLP redaction/block result, and escalation verdict',
    securityRole: 'Inline Threat Prevention & Payload Inspection Control',
    technologies: ['Deterministic Heuristic + DLP Scanner (Implemented)', 'Ollama Advisory (Optional)'],
    demoStatus: 'Backend Threat/DLP Active (Ollama Disabled by Default); Pattern Demo in Demo Mode',
    demoStatusVariant: 'cyan',
    position: { x: 584, y: 274 },
  },
  {
    id: 'approval-manager',
    label: 'Human Approval Manager',
    shortRole: 'Human-in-the-Loop Gate',
    layer: 'governance',
    layerLabel: 'Governance Layer',
    purpose: 'Pauses high-risk REQUIRE_APPROVAL actions with TTL expiry until an authorized admin approves or denies.',
    responsibilities: [
      'Hold gated tool requests with cryptographic request-hash binding and bounded expiry',
      'Prevent self-approval, non-admin approval, and single-use approval replay',
      'Require mandatory rationale before releasing or denying held tool calls',
    ],
    input: 'REQUIRE_APPROVAL escalation bound to agent, tool, action, and payload hash',
    output: 'Single-use APPROVED release or DENIED/EXPIRED fail-closed block',
    securityRole: 'Supervisory Human Governance & Replay-Safe Control',
    technologies: ['FastAPI Approval Queue (Implemented)', 'Approval & Audit Center UI'],
    demoStatus: 'Backend Approval Queue Active (API Mode); In-Memory Demo Queue in Demo Mode',
    demoStatusVariant: 'cyan',
    position: { x: 864, y: 76 },
  },
  {
    id: 'external-tools',
    label: 'External Tools and APIs',
    shortRole: 'Allowlisted Safe Connectors',
    layer: 'tool_infra',
    layerLabel: 'Tool & Infrastructure Layer',
    purpose: 'Executes bounded, allowlisted demonstration tools only after Gateway authorization succeeds.',
    responsibilities: [
      'Restrict execution strictly to SAFE_TOOL_HANDLERS registered in tool_registry.py',
      'Enforce per-tool argument validation and execution timeouts (no arbitrary shell/eval)',
      'Return structured execution outputs for telemetry and audit logging',
    ],
    input: 'Authorized tool invocation envelope with validated arguments',
    output: 'Bounded execution result recorded in tool_execution_records',
    securityRole: 'Protected Downstream Resource Boundary',
    technologies: ['Allowlisted Python Tool Handlers (Implemented)', 'Container Sandboxes (Future Option)'],
    demoStatus: 'Bounded Demo Tool Handlers Implemented; Arbitrary External Connectors Planned',
    demoStatusVariant: 'info',
    position: { x: 864, y: 280 },
  },
  {
    id: 'audit-engine',
    label: 'Audit and Event Engine',
    shortRole: 'SHA-256 Tamper-Evident Log',
    layer: 'audit_observability',
    layerLabel: 'Audit & Observability Layer',
    purpose: 'Generates append-only SHA-256 hash-chained audit records for every mediation decision, auth event, and human approval.',
    responsibilities: [
      'Link sequence, timestamp, event type, actor, outcome, and previous SHA-256 hash',
      'Enforce ORM update/delete guards and verify full chain integrity via /audit/verify',
      'Redact sensitive fields prior to persistence and logging',
    ],
    input: 'Authorization verdict, actor metadata, sanitized details, and prior hash',
    output: 'Append-only hash-chained AuditEvent persisted in SQLite',
    securityRole: 'Non-Repudiation & Tamper-Evident Forensic Control',
    technologies: ['FastAPI SHA-256 Audit Service (Implemented)', 'Web Crypto Demo Verifier'],
    demoStatus: 'Backend SHA-256 Chain & Verify Active (API Mode); Demo Chain in Demo Mode',
    demoStatusVariant: 'cyan',
    position: { x: 304, y: 468 },
  },
  {
    id: 'database',
    label: 'SQLite Database (SQLAlchemy)',
    shortRole: 'SQLAlchemy ORM + Alembic Store',
    layer: 'audit_observability',
    layerLabel: 'Audit & Observability Layer',
    purpose: 'Persists agent identities, policies, approvals, gateway events, and audit logs locally in SQLite (designed via SQLAlchemy ORM for future PostgreSQL deployment).',
    responsibilities: [
      'Store 18 relational governance tables in local SQLite (backend/data/agentshield.db)',
      'Manage schema evolution through 6 versioned Alembic migrations (0001-0006)',
      'Provide portable SQLAlchemy 2.0 models ready for future PostgreSQL migration',
    ],
    input: 'Transactional ORM writes from FastAPI services and CLI commands',
    output: 'Indexed governance state, token revocation checks, and audit chains',
    securityRole: 'Local Persistence Tier (Foreign Keys Enforced via SQLite PRAGMA)',
    technologies: ['SQLite (Implemented Local DB)', 'SQLAlchemy 2.0 ORM', 'Alembic Migrations', 'PostgreSQL (Future Option)'],
    demoStatus: 'Implemented Local SQLite Persistence (API Mode); Mocked in Demo Mode',
    demoStatusVariant: 'cyan',
    position: { x: 584, y: 468 },
  },
  {
    id: 'observability',
    label: 'Observability Layer',
    shortRole: 'Monitoring API & Console Charts',
    layer: 'audit_observability',
    layerLabel: 'Audit & Observability Layer',
    purpose: 'Exposes sanitized runtime gateway metrics, threat summaries, and integration probes to the React SOC dashboard.',
    responsibilities: [
      'Aggregate decision counts, latency averages, and threat counts via /monitoring/*',
      'Probe database, gateway, tool registry, and optional Ollama availability',
      'Support future OpenTelemetry exporter integration without changing API contracts',
    ],
    input: 'Runtime gateway events, health probes, and sanitized threat records',
    output: 'Non-secret metrics, integration readiness, and SOC analytics charts',
    securityRole: 'Continuous Security Visibility & Honest Posture Reporting',
    technologies: ['FastAPI Monitoring API + Recharts (Implemented)', 'OpenTelemetry (Future Option)'],
    demoStatus: 'Live Metrics API + UI Charts Active; External OpenTelemetry Planned',
    demoStatusVariant: 'info',
    position: { x: 864, y: 468 },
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
    label: 'Prompt',
    kind: 'PROCESSING',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-agent-gw',
    source: 'ai-agent',
    target: 'gateway',
    label: 'Tool Call',
    kind: 'PROCESSING',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-gw-id',
    source: 'gateway',
    target: 'identity-verifier',
    label: 'Verify ID',
    kind: 'PROCESSING',
    sourceHandle: 'top',
    targetHandle: 'bottom',
  },
  {
    id: 'e-id-pol',
    source: 'identity-verifier',
    target: 'policy-engine',
    label: 'Verified',
    kind: 'ALLOW',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-gw-thr',
    source: 'gateway',
    target: 'threat-detector',
    label: 'Threat Scan',
    kind: 'BLOCK',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-pol-thr',
    source: 'policy-engine',
    target: 'threat-detector',
    label: 'Inspect',
    kind: 'PROCESSING',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-pol-apr',
    source: 'policy-engine',
    target: 'approval-manager',
    label: 'REVIEW',
    kind: 'REVIEW',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-thr-tools',
    source: 'threat-detector',
    target: 'external-tools',
    label: 'ALLOW',
    kind: 'ALLOW',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-apr-tools',
    source: 'approval-manager',
    target: 'external-tools',
    label: 'Approved',
    kind: 'REVIEW',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-gw-audit',
    source: 'gateway',
    target: 'audit-engine',
    label: 'Audit Log',
    kind: 'PROCESSING',
    sourceHandle: 'bottom',
    targetHandle: 'top',
  },
  {
    id: 'e-audit-db',
    source: 'audit-engine',
    target: 'database',
    label: 'SHA-256',
    kind: 'PROCESSING',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  {
    id: 'e-db-obs',
    source: 'database',
    target: 'observability',
    label: 'Telemetry',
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
        explanation: 'SQLite (SQLAlchemy ORM) persistence tier stores policy denial record isolated from agent runtime.',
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
  status:
    | 'IMPLEMENTED_FRONTEND'
    | 'IMPLEMENTED_BACKEND'
    | 'DEMO_FRONTEND'
    | 'PLANNED_BACKEND'
    | 'PLANNED_RUNTIME';
  statusLabel: string;
  notes: string;
}

export const TECHNOLOGY_STACK_ITEMS: TechStackMappingItem[] = [
  {
    technology: 'React + TypeScript',
    role: 'Frontend Operator & Governance UI',
    layer: 'Presentation Tier',
    status: 'IMPLEMENTED_FRONTEND',
    statusLabel: 'Implemented (UI)',
    notes: 'Vite 6 + React 18 + React Router + React Flow + Recharts console supporting live API mode and offline demo mode.',
  },
  {
    technology: 'Python FastAPI',
    role: 'Backend Control Plane & Gateway API',
    layer: 'Identity & Security Layer',
    status: 'IMPLEMENTED_BACKEND',
    statusLabel: 'Implemented (API)',
    notes: 'JWT/RBAC operator auth, Ed25519 identity verification, PEP auth, deterministic PDP, approvals, and runtime gateway.',
  },
  {
    technology: 'SQLite + SQLAlchemy ORM',
    role: 'Local Governance & Audit Persistence',
    layer: 'Audit & Observability Layer',
    status: 'IMPLEMENTED_BACKEND',
    statusLabel: 'Implemented (Local DB)',
    notes: '18 SQLAlchemy 2.0 tables and 6 Alembic migrations stored in backend/data/agentshield.db; structured for future PostgreSQL deployment.',
  },
  {
    technology: 'Policy & Threat Engine',
    role: 'Deterministic PDP, DLP & Pattern Guard',
    layer: 'Policy & Threat Inspection Layer',
    status: 'IMPLEMENTED_BACKEND',
    statusLabel: 'Implemented (Backend + UI)',
    notes: 'Fail-closed priority rule engine, path canonicalization, DLP masking, and deterministic threat detection with UI simulator.',
  },
  {
    technology: 'SHA-256 Audit Chain',
    role: 'Tamper-Evident Security Event Log',
    layer: 'Audit & Observability Layer',
    status: 'IMPLEMENTED_BACKEND',
    statusLabel: 'Implemented (Backend + UI)',
    notes: 'Append-only hash-chained audit_events table verified via /api/v1/audit/verify alongside Web Crypto browser demo verification.',
  },
  {
    technology: 'Ollama (Local LLM)',
    role: 'Optional Advisory Risk Triage',
    layer: 'Policy & Threat Inspection Layer',
    status: 'DEMO_FRONTEND',
    statusLabel: 'Optional Advisory (Disabled by Default)',
    notes: 'Disabled by default (OLLAMA_ENABLED=false); when enabled, provides advisory triage only and never authorizes tool calls.',
  },
  {
    technology: 'LangGraph',
    role: 'External Agent Orchestration Runtime',
    layer: 'Agent Layer',
    status: 'PLANNED_RUNTIME',
    statusLabel: 'Planned Integration',
    notes: 'External agent framework integration planned to invoke AgentShield Gateway over POST /api/v1/gateway/execute.',
  },
  {
    technology: 'PostgreSQL / Docker / OTel',
    role: 'Future Multi-User Production Stack',
    layer: 'Tool & Infrastructure Layer',
    status: 'PLANNED_RUNTIME',
    statusLabel: 'Future Deployment Option',
    notes: 'Future migration path from local SQLite to PostgreSQL, isolated container tool runners, and OpenTelemetry tracing.',
  },
];
