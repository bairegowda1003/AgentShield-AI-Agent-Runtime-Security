export interface WorkspaceRouteMeta {
  path: string;
  label: string;
  shortLabel: string;
  group: 'OPERATIONS' | 'GOVERNANCE & LAB';
  description: string;
}

export const WORKSPACE_ROUTES: WorkspaceRouteMeta[] = [
  {
    path: '/dashboard',
    label: 'Command Center',
    shortLabel: 'Command Center',
    group: 'OPERATIONS',
    description: 'AI Agent Security Command Center',
  },
  {
    path: '/agents',
    label: 'Agent Identity Studio',
    shortLabel: 'Agent Identity',
    group: 'OPERATIONS',
    description: 'Registered AI agent identities, owners, and tool permissions',
  },
  {
    path: '/policies',
    label: 'Policy Enforcement Studio',
    shortLabel: 'Policy Studio',
    group: 'OPERATIONS',
    description: 'Runtime authorization rules and live policy evaluation',
  },
  {
    path: '/threats',
    label: 'Threat Detection Studio',
    shortLabel: 'Threat Detection',
    group: 'OPERATIONS',
    description: 'Prompt injection, unauthorized tool access, and DLP inspection',
  },
  {
    path: '/architecture',
    label: 'Agent Architecture',
    shortLabel: 'Architecture',
    group: 'GOVERNANCE & LAB',
    description: 'Interactive security boundary and agent-to-tool graph',
  },
  {
    path: '/governance',
    label: 'Approval & Audit Center',
    shortLabel: 'Approvals & Audit',
    group: 'GOVERNANCE & LAB',
    description: 'Human-in-the-loop approvals and SHA-256 tamper-evident audit log',
  },
  {
    path: '/verification',
    label: 'Security Verification Lab',
    shortLabel: 'Verification Lab',
    group: 'GOVERNANCE & LAB',
    description: 'Security test scenarios and comparative baseline evaluation',
  },
  {
    path: '/integrations',
    label: 'Integrations & Environment',
    shortLabel: 'Integrations',
    group: 'GOVERNANCE & LAB',
    description: 'FastAPI, SQLite/SQLAlchemy, optional Ollama, and tool connectors',
  },
];
