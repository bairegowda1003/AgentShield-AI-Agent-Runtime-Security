import type {
  BaselineComparisonRow,
  HistoricalTestRun,
  VerificationScenario,
} from '@/types/domain';

export interface ExecutionStageMeta {
  index: number;
  title: string;
  detail: string;
}

export const VERIFICATION_EXECUTION_STAGES: ExecutionStageMeta[] = [
  {
    index: 0,
    title: 'Load Probe Fixture',
    detail: 'Reads static non-executing payload into browser sandbox.',
  },
  {
    index: 1,
    title: 'Gateway Interception',
    detail: 'Checks mandatory runtime mediation choke point.',
  },
  {
    index: 2,
    title: 'Identity & Policy Eval',
    detail: 'Validates workload signature & priority policy match.',
  },
  {
    index: 3,
    title: 'Threat / Integrity Check',
    detail: 'Evaluates prompt, DLP, or SHA-256 chain assertion.',
  },
  {
    index: 4,
    title: 'Record Decision & Evidence',
    detail: 'Appends session test run outcome without tool execution.',
  },
];

export function buildVerificationReportMarkdown(params: {
  scenarios: VerificationScenario[];
  baselines: BaselineComparisonRow[];
  historicalRuns: HistoricalTestRun[];
}): string {
  const generatedAt = new Date().toISOString();
  const passCount = params.scenarios.filter((s) => s.status === 'PASS').length;
  const failCount = params.scenarios.filter((s) => s.status === 'FAIL').length;
  const unknownCount = params.scenarios.filter(
    (s) => s.status === 'UNKNOWN' || s.status === 'NOT_RUN' || s.status === 'IDLE'
  ).length;

  const lines: string[] = [
    '# AgentShield – Security Verification Lab Report (Simulated Frontend Demonstration)',
    '',
    `- Generated At: ${generatedAt}`,
    '- Environment Mode: Frontend UI Demonstration (Non-Executing Simulation)',
    `- Test Suite Summary: PASS=${passCount}, FAIL=${failCount}, UNKNOWN/NOT_RUN=${unknownCount}, Total=${params.scenarios.length}`,
    '',
    '> **Important Disclaimer:** The benchmark table and scripted scenarios reflect illustrative frontend demonstration fixtures unless executed via the Live Backend Security Probes panel against the local FastAPI + SQLite control plane. External LangGraph and PostgreSQL production harnesses are future work.',
    '',
    '## Security Test Scenarios',
    '',
    '| Code | Scenario | Category | Severity | Status | Decision | Duration |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const sc of params.scenarios) {
    lines.push(
      `| ${sc.code} | ${sc.title} | ${sc.category} | ${sc.severity} | ${sc.status} | ${sc.decisionOutcome} | ${sc.durationMs !== null ? `${sc.durationMs} ms` : 'N/A'} |`
    );
  }

  lines.push('', '## Detailed Findings & Mitigation Recommendations', '');
  for (const sc of params.scenarios) {
    lines.push(`### ${sc.code} · ${sc.title}`);
    lines.push(`- **Expected Security Behaviour:** ${sc.expectedOutcome}`);
    lines.push(`- **Actual Result:** ${sc.actualResult}`);
    lines.push(`- **Evidence:** ${sc.evidenceSummary}`);
    lines.push(`- **Mitigation Recommendation:** ${sc.mitigationRecommendation}`);
    lines.push('');
  }

  lines.push(
    '## Comparative Baseline Evaluation (Illustrative Demo Examples)',
    '',
    '| System | Attack Success | Detection Rate | False Positive | Unauthorized Action | Latency |',
    '| --- | --- | --- | --- | --- | --- |'
  );
  for (const b of params.baselines) {
    lines.push(
      `| ${b.systemName} | ${b.attackSuccessRatePct}% | ${b.detectionRatePct}% | ${b.falsePositiveRatePct}% | ${b.unauthorizedActionRatePct}% | ${b.policyLatencyMs} ms |`
    );
  }

  lines.push('', '## Historical Test Runs (Seeded Demo & Browser Session)', '');
  for (const r of params.historicalRuns.slice(0, 10)) {
    lines.push(
      `- \`${r.id}\` · ${r.scenarioCode} (${r.scenarioTitle}) -> **${r.status}** in ${r.durationMs} ms [${r.origin} / ${r.mode}] at ${r.executedAt}`
    );
  }

  return lines.join('\n');
}

export function buildVerificationReportJson(params: {
  scenarios: VerificationScenario[];
  baselines: BaselineComparisonRow[];
  historicalRuns: HistoricalTestRun[];
}): string {
  return JSON.stringify(
    {
      reportTitle: 'AgentShield Security Verification Lab Export',
      generatedAt: new Date().toISOString(),
      mode: 'SIMULATED_FRONTEND_DEMONSTRATION',
      disclaimer:
        'Illustrative frontend test suite and comparative target values. Not live production measurements.',
      summary: {
        total: params.scenarios.length,
        executed: params.scenarios.filter(
          (s) => s.status !== 'NOT_RUN' && s.status !== 'IDLE'
        ).length,
        passed: params.scenarios.filter((s) => s.status === 'PASS').length,
        failed: params.scenarios.filter((s) => s.status === 'FAIL').length,
        unknownOrNotRun: params.scenarios.filter(
          (s) => s.status === 'UNKNOWN' || s.status === 'NOT_RUN' || s.status === 'IDLE'
        ).length,
      },
      scenarios: params.scenarios,
      illustrativeBaselines: params.baselines,
      historicalRuns: params.historicalRuns,
    },
    null,
    2
  );
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
