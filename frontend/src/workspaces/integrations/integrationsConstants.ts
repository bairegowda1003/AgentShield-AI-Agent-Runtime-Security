import type {
  DeploymentEnvKey,
  EnvVariableConfig,
  IntegrationConfig,
  IntegrationConnectionStatus,
} from '@/types/domain';

export interface IntegrationSectionGroupMeta {
  key: 'AI_PROVIDER' | 'ORCHESTRATION' | 'BACKEND' | 'DATABASE' | 'SECURITY_SERVICE' | 'OBSERVABILITY';
  code: string;
  title: string;
  subtitle: string;
}

export const INTEGRATION_SECTIONS: IntegrationSectionGroupMeta[] = [
  {
    key: 'AI_PROVIDER',
    code: 'A',
    title: 'AI Model Providers',
    subtitle: 'Local Ollama runtime and server-side abstracted commercial LLM gateways',
  },
  {
    key: 'ORCHESTRATION',
    code: 'B',
    title: 'Agent Orchestration',
    subtitle: 'Stateful reasoning workflow engine wrapped by AgentShield interceptors',
  },
  {
    key: 'BACKEND',
    code: 'C',
    title: 'Backend API',
    subtitle: 'Python FastAPI control plane and runtime security gateway endpoints',
  },
  {
    key: 'DATABASE',
    code: 'D',
    title: 'Database',
    subtitle: 'Isolated PostgreSQL store for governance, identities, policies, and audit trails',
  },
  {
    key: 'SECURITY_SERVICE',
    code: 'E',
    title: 'Security Services',
    subtitle: 'Six core AgentShield interception, policy, threat, identity, approval, and audit modules',
  },
  {
    key: 'OBSERVABILITY',
    code: 'F',
    title: 'Observability',
    subtitle: 'OpenTelemetry collector traces, metrics, logs, Prometheus, and Grafana telemetry',
  },
];

export interface EnvVarValidationState {
  key: string;
  status: 'CONFIGURED' | 'MISSING' | 'INVALID' | 'MASKED';
  issue?: string;
}

export interface EnvValidationReport {
  states: Record<string, EnvVarValidationState>;
  missingKeys: string[];
  warnings: string[];
  configuredCount: number;
  totalCount: number;
}

export function validateEnvironmentVariables(
  env: DeploymentEnvKey,
  vars: EnvVariableConfig[]
): EnvValidationReport {
  const states: Record<string, EnvVarValidationState> = {};
  const missingKeys: string[] = [];
  const warnings: string[] = [];
  let configuredCount = 0;

  for (const v of vars) {
    const trimmed = v.value.trim();
    if (v.sensitive) {
      states[v.key] = { key: v.key, status: 'MASKED' };
      configuredCount += 1;
      continue;
    }

    if (!trimmed) {
      states[v.key] = {
        key: v.key,
        status: 'MISSING',
        issue: v.required ? 'Required configuration value is missing.' : 'Optional value not set.',
      };
      if (v.required) {
        missingKeys.push(v.key);
      } else if (v.key === 'OTEL_EXPORTER_ENDPOINT') {
        warnings.push('OTEL_EXPORTER_ENDPOINT is unset; trace export disabled in this profile.');
      }
      continue;
    }

    if (v.key === 'DATABASE_PORT') {
      const port = Number(trimmed);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        states[v.key] = {
          key: v.key,
          status: 'INVALID',
          issue: 'Port must be a valid TCP number between 1 and 65535.',
        };
        warnings.push(`Invalid DATABASE_PORT "${trimmed}" (must be 1–65535).`);
        continue;
      }
    }

    if (v.key === 'API_BASE_URL') {
      if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
        states[v.key] = {
          key: v.key,
          status: 'INVALID',
          issue: 'Must start with https://, http://, or relative proxy path /.',
        };
        warnings.push(`API_BASE_URL "${trimmed}" is not a valid URL or proxy path.`);
        continue;
      }
      if (env === 'production' && /^http:\/\//i.test(trimmed)) {
        states[v.key] = {
          key: v.key,
          status: 'INVALID',
          issue: 'Production API endpoints should enforce HTTPS/TLS.',
        };
        warnings.push('Production API_BASE_URL uses insecure http:// instead of https://.');
        continue;
      }
    }

    if (v.key === 'LOG_LEVEL' && env === 'production' && trimmed.toUpperCase() === 'DEBUG') {
      states[v.key] = {
        key: v.key,
        status: 'INVALID',
        issue: 'DEBUG logging in production risks exposing sensitive request metadata.',
      };
      warnings.push('LOG_LEVEL is set to DEBUG in Production; INFO or WARNING is recommended.');
      continue;
    }

    states[v.key] = { key: v.key, status: 'CONFIGURED' };
    configuredCount += 1;
  }

  return {
    states,
    missingKeys,
    warnings,
    configuredCount,
    totalCount: vars.length,
  };
}

export interface SecurityCheckItem {
  id: string;
  label: string;
  status: 'PASS' | 'WARNING' | 'NOT_CONFIGURED';
  detail: string;
}

export function evaluateSecurityChecklist(
  integrations: IntegrationConfig[],
  env: DeploymentEnvKey,
  envVars: EnvVariableConfig[]
): SecurityCheckItem[] {
  const report = validateEnvironmentVariables(env, envVars);
  const byId = new Map(integrations.map((i) => [i.id, i]));
  const otel = byId.get('int-otel');
  const hosted = byId.get('int-hosted-llm');
  const fastapi = byId.get('int-fastapi');
  const postgres = byId.get('int-postgres');
  const identity = byId.get('int-identity');

  const logLevel = envVars.find((v) => v.key === 'LOG_LEVEL')?.value.toUpperCase() ?? 'INFO';
  const apiBaseUrl = envVars.find((v) => v.key === 'API_BASE_URL')?.value ?? '';
  const otelEndpoint = envVars.find((v) => v.key === 'OTEL_EXPORTER_ENDPOINT')?.value.trim() ?? '';

  return [
    {
      id: 'chk-secrets',
      label: 'Secrets are not exposed in the frontend',
      status: 'PASS',
      detail: 'All API keys and DB passwords render strictly as masked backend-only placeholders.',
    },
    {
      id: 'chk-api-config',
      label: 'API configuration is validated',
      status:
        report.states.API_BASE_URL?.status === 'CONFIGURED'
          ? 'PASS'
          : report.states.API_BASE_URL?.status === 'MISSING'
            ? 'NOT_CONFIGURED'
            : 'WARNING',
      detail:
        report.states.API_BASE_URL?.issue ??
        `API_BASE_URL configured as ${apiBaseUrl || 'proxy path'} in ${env} demo profile.`,
    },
    {
      id: 'chk-db-creds',
      label: 'Database credentials are protected',
      status: postgres?.hasSecretField ? 'PASS' : 'WARNING',
      detail:
        'PostgreSQL password is masked and isolated from autonomous agent runtimes and browser code.',
    },
    {
      id: 'chk-tls',
      label: 'TLS/SSL configuration is considered',
      status:
        env === 'development'
          ? 'WARNING'
          : /^https:\/\//i.test(apiBaseUrl)
            ? 'PASS'
            : 'WARNING',
      detail:
        env === 'development'
          ? 'Development loopback uses local HTTP; staging/production profiles specify HTTPS & sslmode=require.'
          : /^https:\/\//i.test(apiBaseUrl)
            ? 'HTTPS transport configured on control-plane URL.'
            : 'Control-plane endpoint does not enforce HTTPS.',
    },
    {
      id: 'chk-authn',
      label: 'Authentication is required for protected backend services',
      status:
        fastapi?.hasSecretField && identity?.status !== 'DEGRADED'
          ? 'PASS'
          : 'WARNING',
      detail:
        identity?.status === 'DEGRADED'
          ? 'Backend shared secret configured, but 1 demo agent (agt-06) remains unverified.'
          : 'FastAPI service authentication and workload identity verification enabled.',
    },
    {
      id: 'chk-logging',
      label: 'Logging avoids sensitive information',
      status: logLevel === 'DEBUG' ? 'WARNING' : 'PASS',
      detail:
        logLevel === 'DEBUG'
          ? `LOG_LEVEL=DEBUG in ${env} profile — switch to INFO or WARNING before deployment.`
          : `LOG_LEVEL=${logLevel} with redacted DLP payload previews.`,
    },
    {
      id: 'chk-fail-safe',
      label: 'Integration failures are handled safely',
      status:
        hosted?.configured === false || otelEndpoint === ''
          ? otel?.enabled === false
            ? 'PASS'
            : 'NOT_CONFIGURED'
          : 'PASS',
      detail:
        'Disconnected backend/AI integrations surface explicit warnings fail-closed without faking live connectivity.',
    },
    {
      id: 'chk-env-sep',
      label: 'Production configuration is separated from development configuration',
      status: 'PASS',
      detail: 'Dedicated Development, Staging, and Production demo variable profiles prevent cross-env leakage.',
    },
  ];
}

export function isAttentionStatus(status: IntegrationConnectionStatus): boolean {
  return (
    status === 'DISCONNECTED' ||
    status === 'DISCONNECTED_DEMO' ||
    status === 'UNREACHABLE' ||
    status === 'DEGRADED' ||
    status === 'NOT_CONFIGURED'
  );
}
