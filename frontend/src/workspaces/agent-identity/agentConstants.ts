import type { VerificationMethod } from '@/types/domain';

export const AVAILABLE_TOOLS = [
  'doc_lookup',
  'security_status',
  'sample_report',
  'sim_notify',
  'web_search',
  'kb_public_lookup',
  'hr_kb_search',
  'read_cost_ledger',
  'export_csv_report',
  'git_diff_read',
  'static_analyzer',
  'pr_comment_post',
  'siem_query',
  'read_audit_logs',
  'quarantine_session_request',
  'send_internal_email',
  'sql_readonly_query',
  'external_webhook_post',
] as const;

export const AVAILABLE_PERMISSIONS = [
  'read:docs',
  'read:telemetry',
  'write:reports',
  'notify:alerts',
  'search:public_web',
  'kb:public_read',
  'kb:hr_read',
  'finance:ledger_read',
  'egress:csv_review_gated',
  'repo:diff_read',
  'lint:execute',
  'pr:comment_write',
  'siem:telemetry_read',
  'audit:read_only',
  'session:quarantine_approval',
  'mail:internal_only',
  'db:readonly_query',
  'egress:external_webhook',
] as const;

export const MODEL_PROVIDERS = [
  'Ollama',
  'OpenAI',
  'Anthropic',
  'Google Gemini',
  'Local Custom',
] as const;

export const IDENTITY_TYPES: { value: VerificationMethod; label: string }[] = [
  { value: 'ED25519_KEY', label: 'Ed25519 Asymmetric Key (Supported)' },
  { value: 'SPIFFE_X509', label: 'SPIFFE X.509 SVID (Planned)' },
  { value: 'SIGNED_JWT', label: 'Signed Service JWT (Planned)' },
];
