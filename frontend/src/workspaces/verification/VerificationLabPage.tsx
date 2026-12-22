import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FlaskConical,
  Play,
  PlayCircle,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import type {
  HistoricalTestRun,
  SeverityLevel,
  TestRunStatus,
  VerificationScenario,
} from '@/types/domain';
import { formatShortTime, formatUtcTimestamp } from '@/utils/hash';
import { DemoBanner } from '@/components/feedback/DemoBanner';
import {
  SeverityBadge,
  StatusBadge,
  TestStatusBadge,
} from '@/components/badges/StatusBadge';
import { EmptyState } from '@/components/feedback/StateViews';
import { DataTable, type DataColumn } from '@/components/tables/DataTable';
import {
  buildVerificationReportJson,
  buildVerificationReportMarkdown,
  downloadTextFile,
} from './verificationConstants';
import { VerificationEvaluationDashboard } from './VerificationEvaluationDashboard';
import { TestExecutionRunner } from './TestExecutionRunner';
import { ComparativeEvaluationSection } from './ComparativeEvaluationSection';
import { TestDetailDrawer } from './TestDetailDrawer';

const SEVERITY_ORDER: Record<SeverityLevel, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export const VerificationLabPage: React.FC = () => {
  const {
    scenarios,
    historicalRuns,
    baselines,
    runVerificationScenario,
    runAllVerificationScenarios,
    resetVerificationSuite,
  } = useAppState();
  const { pushToast } = useToast();

  const [runnerSelectedId, setRunnerSelectedId] = useState<string>(scenarios[0]?.id ?? 'ver-01');
  const [detailScenarioId, setDetailScenarioId] = useState<string | null>(null);
  const [suiteRunning, setSuiteRunning] = useState(false);
  const [showLiveEmptyState, setShowLiveEmptyState] = useState(false);

  // Test Suite Filters
  const [suiteSearch, setSuiteSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TestRunStatus>('ALL');

  // History Filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyOriginFilter, setHistoryOriginFilter] = useState<
    'ALL' | 'SEEDED_DEMO' | 'BROWSER_SESSION'
  >('ALL');

  const categories = useMemo(
    () => Array.from(new Set(scenarios.map((s) => s.category))),
    [scenarios]
  );

  const proposedBaseline = useMemo(
    () => baselines.find((b) => b.systemId === 'proposed_agentshield'),
    [baselines]
  );

  const detailScenario = useMemo(
    () => (detailScenarioId ? scenarios.find((s) => s.id === detailScenarioId) ?? null : null),
    [scenarios, detailScenarioId]
  );

  const filteredScenarios = useMemo(() => {
    const q = suiteSearch.trim().toLowerCase();
    return scenarios.filter((sc) => {
      if (categoryFilter !== 'ALL' && sc.category !== categoryFilter) return false;
      if (severityFilter !== 'ALL' && sc.severity !== severityFilter) return false;
      if (statusFilter !== 'ALL' && sc.status !== statusFilter) return false;
      if (!q) return true;
      return (
        sc.code.toLowerCase().includes(q) ||
        sc.title.toLowerCase().includes(q) ||
        sc.category.toLowerCase().includes(q) ||
        sc.description.toLowerCase().includes(q) ||
        sc.targetTool.toLowerCase().includes(q) ||
        sc.evidenceSummary.toLowerCase().includes(q)
      );
    });
  }, [scenarios, suiteSearch, categoryFilter, severityFilter, statusFilter]);

  const historyOriginCounts = useMemo(
    () => ({
      seeded: historicalRuns.filter((r) => r.origin === 'SEEDED_DEMO').length,
      session: historicalRuns.filter((r) => r.origin === 'BROWSER_SESSION').length,
    }),
    [historicalRuns]
  );

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return historicalRuns.filter((r) => {
      if (historyOriginFilter !== 'ALL' && r.origin !== historyOriginFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.scenarioCode.toLowerCase().includes(q) ||
        r.scenarioTitle.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [historicalRuns, historySearch, historyOriginFilter]);

  const hasSuiteFilters =
    suiteSearch.trim().length > 0 ||
    categoryFilter !== 'ALL' ||
    severityFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const resetSuiteFilters = () => {
    setSuiteSearch('');
    setCategoryFilter('ALL');
    setSeverityFilter('ALL');
    setStatusFilter('ALL');
  };

  const handleRunScenarioWithToast = async (
    scenario: VerificationScenario,
    profile: 'PROTECTED_AGENTSHIELD' | 'UNPROTECTED_BASELINE' = 'PROTECTED_AGENTSHIELD'
  ) => {
    await runVerificationScenario(scenario.id, profile);
    pushToast({
      title: `${scenario.code} finished (${profile === 'UNPROTECTED_BASELINE' ? 'FAIL Probe' : 'PASS'})`,
      description: `${scenario.title} demonstration run logged to Execution History.`,
      tone: profile === 'UNPROTECTED_BASELINE' ? 'warning' : 'success',
    });
  };

  const handleRunSuite = async () => {
    if (suiteRunning) return;
    setSuiteRunning(true);
    await runAllVerificationScenarios();
    setSuiteRunning(false);
    pushToast({
      title: 'Verification Suite Complete',
      description: `All ${scenarios.length} demonstration scenarios completed in-browser.`,
      tone: 'success',
    });
  };

  const handleResetSuiteStatuses = () => {
    resetVerificationSuite();
    pushToast({
      title: 'Suite statuses reset to NOT RUN',
      description: 'Re-run individual scenarios or Run All Scenarios to regenerate evidence.',
      tone: 'info',
    });
  };

  const handleExportMarkdown = () => {
    const md = buildVerificationReportMarkdown({ scenarios, baselines, historicalRuns });
    downloadTextFile('agentshield-verification-report-demo.md', md, 'text/markdown;charset=utf-8');
    pushToast({
      title: 'Exported Markdown Test Report',
      description: 'Downloaded clearly labelled demonstration verification report.',
      tone: 'info',
    });
  };

  const handleExportJson = () => {
    const json = buildVerificationReportJson({ scenarios, baselines, historicalRuns });
    downloadTextFile(
      'agentshield-verification-report-demo.json',
      json,
      'application/json;charset=utf-8'
    );
    pushToast({
      title: 'Exported JSON Test Report',
      description: 'Downloaded structured JSON demonstration test bundle.',
      tone: 'info',
    });
  };

  const suiteColumns: DataColumn<VerificationScenario>[] = [
    {
      key: 'code',
      header: 'Test ID',
      sortable: true,
      sortAccessor: (row) => row.code,
      render: (row) => (
        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
          {row.code}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Test Name & Description',
      sortable: true,
      sortAccessor: (row) => row.title,
      render: (row) => (
        <div style={{ maxWidth: 320 }}>
          <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{row.title}</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            {row.description}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Attack Category',
      sortable: true,
      sortAccessor: (row) => row.category,
      render: (row) => <StatusBadge variant="neutral">{row.category}</StatusBadge>,
    },
    {
      key: 'severity',
      header: 'Severity',
      sortable: true,
      sortAccessor: (row) => SEVERITY_ORDER[row.severity],
      render: (row) => <SeverityBadge severity={row.severity} />,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortAccessor: (row) => row.status,
      render: (row) => <TestStatusBadge status={row.status} />,
    },
    {
      key: 'expectedActual',
      header: 'Expected / Actual & Evidence',
      hideOnMobile: true,
      render: (row) => (
        <div style={{ maxWidth: 320, fontSize: '0.75rem' }}>
          <div style={{ color: 'var(--text-secondary)' }}>
            <strong>Expected:</strong> {row.expectedOutcome}
          </div>
          <div style={{ color: 'var(--text-primary)', marginTop: 2 }}>
            <strong>Actual:</strong> {row.actualResult}
          </div>
          <div className="mono" style={{ color: 'var(--text-muted)', marginTop: 2, fontSize: '0.71rem' }}>
            {row.evidenceSummary}
          </div>
        </div>
      ),
    },
    {
      key: 'lastRunAt',
      header: 'Executed',
      sortable: true,
      sortAccessor: (row) => row.lastRunAt ?? '',
      render: (row) => (
        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          {row.lastRunAt ? formatShortTime(row.lastRunAt) : 'Not run'}
          {row.durationMs !== null && (
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              {row.durationMs} ms
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setDetailScenarioId(row.id)}
          >
            <Eye size={13} /> Details
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={row.status === 'RUNNING'}
            onClick={() => {
              setRunnerSelectedId(row.id);
              void handleRunScenarioWithToast(row, 'PROTECTED_AGENTSHIELD');
            }}
          >
            <Play size={13} /> Run
          </button>
        </div>
      ),
    },
  ];

  const runColumns: DataColumn<HistoricalTestRun>[] = [
    {
      key: 'id',
      header: 'Run ID',
      sortable: true,
      sortAccessor: (r) => r.id,
      render: (run) => <span className="mono">{run.id}</span>,
    },
    {
      key: 'scenario',
      header: 'Scenario',
      sortable: true,
      sortAccessor: (r) => r.scenarioCode,
      render: (run) => (
        <span>
          <span className="mono" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
            {run.scenarioCode}
          </span>{' '}
          · {run.scenarioTitle}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Result',
      sortable: true,
      sortAccessor: (r) => r.status,
      render: (run) => <TestStatusBadge status={run.status} />,
    },
    {
      key: 'duration',
      header: 'Duration',
      sortable: true,
      sortAccessor: (r) => r.durationMs,
      render: (run) => <span className="mono">{run.durationMs} ms</span>,
    },
    {
      key: 'origin',
      header: 'Record Source',
      sortable: true,
      sortAccessor: (r) => r.origin,
      render: (run) =>
        run.origin === 'BROWSER_SESSION' ? (
          <StatusBadge variant="cyan">Current Browser Session</StatusBadge>
        ) : (
          <StatusBadge variant="info">Seeded Demo Fixture</StatusBadge>
        ),
    },
    {
      key: 'mode',
      header: 'Execution Mode',
      sortable: true,
      sortAccessor: (r) => r.profileLabel ?? r.mode,
      render: (run) => (
        <StatusBadge variant="neutral">{run.profileLabel ?? run.mode}</StatusBadge>
      ),
    },
    {
      key: 'executedAt',
      header: 'Executed At',
      sortable: true,
      sortAccessor: (r) => r.executedAt,
      render: (run) => (
        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          {formatUtcTimestamp(run.executedAt)}
        </span>
      ),
    },
  ];

  return (
    <div>
      {/* Header */}
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">Security Verification Lab</h1>
          <p className="workspace-subtitle">
            Controlled evaluation suite across 8 attack &amp; governance scenarios and baseline comparisons (Baseline A, Baseline B, AgentShield).
          </p>
        </div>

        <div className="workspace-actions">
          <StatusBadge variant="warning">DEMO BENCHMARKS / SIMULATED</StatusBadge>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowLiveEmptyState((v) => !v)}
          >
            {showLiveEmptyState ? 'Show Demo Lab' : 'Preview Live Empty State'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleExportMarkdown}
            disabled={showLiveEmptyState}
          >
            <Download size={14} /> Export MD
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleExportJson}
            disabled={showLiveEmptyState}
          >
            <Download size={14} /> Export JSON
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleResetSuiteStatuses}
            disabled={showLiveEmptyState || suiteRunning}
          >
            <RotateCcw size={14} /> Reset Statuses
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleRunSuite()}
            disabled={suiteRunning || showLiveEmptyState}
          >
            <PlayCircle size={15} />
            {suiteRunning ? 'Running Suite...' : 'Run All Scenarios'}
          </button>
        </div>
      </div>

      <DemoBanner
        tag="ILLUSTRATIVE EVALUATION ENVIRONMENT"
        message="Test runs, execution latencies, and Baseline A / B / AgentShield comparisons are frontend demonstration simulations. Real empirical results will populate once the backend LangGraph + Ollama + FastAPI verification harness runs."
      />

      {showLiveEmptyState ? (
        <div className="card">
          <div className="card-body">
            <EmptyState
              title="No Live Backend Experimental Results Available Yet"
              description="The Python FastAPI evaluation runner and local Ollama / LangGraph harness are not connected in this frontend milestone. Toggle back to Demo Lab to explore simulated security scenarios, evidence inspection, and illustrative baseline targets."
              action={
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowLiveEmptyState(false)}
                >
                  Return to Simulated Verification Lab
                </button>
              }
            />
          </div>
        </div>
      ) : (
        <>
          {/* Section 5: Security Evaluation Dashboard */}
          <VerificationEvaluationDashboard
            scenarios={scenarios}
            historicalRuns={historicalRuns}
            proposedBaseline={proposedBaseline}
          />

          {/* Section 4: Controlled Test Execution Runner */}
          <TestExecutionRunner
            scenarios={scenarios}
            selectedId={runnerSelectedId}
            onSelectId={setRunnerSelectedId}
            onRunScenario={handleRunScenarioWithToast}
          />

          {/* Section 3: Security Test Suite Registry */}
          <section className="card" aria-label="Security Test Suite" style={{ marginBottom: 18 }}>
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">
                  <FlaskConical size={17} style={{ color: 'var(--accent-primary)' }} />
                  Security Test Suite ({filteredScenarios.length} / {scenarios.length})
                </div>
                <div className="card-subtitle">
                  Click any scenario row to open expected vs actual comparison, probe evidence, and mitigations
                </div>
              </div>
              {hasSuiteFilters && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={resetSuiteFilters}
                >
                  <RotateCcw size={13} /> Reset Filters
                </button>
              )}
            </div>

            <div className="card-body">
              <div className="filter-bar">
                <div className="search-input-wrap">
                  <Search size={15} className="search-input-icon" />
                  <input
                    type="text"
                    className="input"
                    value={suiteSearch}
                    onChange={(e) => setSuiteSearch(e.target.value)}
                    placeholder="Search TEST ID, name, category, tool, or evidence..."
                    aria-label="Search security test suite"
                  />
                </div>

                <select
                  className="select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter tests by category"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  className="select"
                  value={severityFilter}
                  onChange={(e) =>
                    setSeverityFilter(e.target.value as 'ALL' | SeverityLevel)
                  }
                  aria-label="Filter tests by severity"
                >
                  <option value="ALL">All Severities</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>

                <select
                  className="select"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'ALL' | TestRunStatus)
                  }
                  aria-label="Filter tests by status"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PASS">PASS</option>
                  <option value="FAIL">FAIL</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                  <option value="NOT_RUN">NOT RUN</option>
                </select>
              </div>

              <DataTable
                columns={suiteColumns}
                rows={filteredScenarios}
                rowKey={(row) => row.id}
                pageSize={5}
                onRowClick={(row) => setDetailScenarioId(row.id)}
                emptyTitle="No matching test scenarios"
                emptyDescription="Adjust your search query or filters to view all 8 verification tests."
                emptyAction={
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetSuiteFilters}
                  >
                    Reset Filters
                  </button>
                }
                renderMobileCard={(row) => (
                  <div className="mobile-data-card">
                    <div className="mobile-data-card-header">
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                          {row.code}
                        </span>
                        <SeverityBadge severity={row.severity} />
                        <TestStatusBadge status={row.status} />
                      </div>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {row.durationMs !== null ? `${row.durationMs} ms` : 'Not run'}
                      </span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{row.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {row.description}
                    </div>
                    <div className="mobile-data-card-grid">
                      <div>
                        <div className="mobile-data-field-label">Category</div>
                        <div>{row.category}</div>
                      </div>
                      <div>
                        <div className="mobile-data-field-label">Actual Result</div>
                        <div>{row.actualResult}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setDetailScenarioId(row.id)}
                      >
                        <Eye size={13} /> Details
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={row.status === 'RUNNING'}
                        onClick={() => {
                          setRunnerSelectedId(row.id);
                          void handleRunScenarioWithToast(row, 'PROTECTED_AGENTSHIELD');
                        }}
                      >
                        <Play size={13} /> Run
                      </button>
                    </div>
                  </div>
                )}
              />
            </div>
          </section>

          {/* Section 6: Comparative Security Evaluation */}
          <ComparativeEvaluationSection baselines={baselines} />

          {/* Section 7: Historical Test Runs */}
          <section className="card" aria-label="Historical Test Runs">
            <div className="card-header">
              <div className="card-title-wrap">
                <div className="card-title">
                  Historical Test Runs ({filteredHistory.length})
                  <StatusBadge variant="warning">NON-LIVE / EXAMPLE HISTORY</StatusBadge>
                </div>
                <div className="card-subtitle">
                  Seeded demonstration history showing example verification runs.
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <StatusBadge variant="info">Seeded Demo: {historyOriginCounts.seeded}</StatusBadge>
                <StatusBadge variant="cyan">Browser Session: {historyOriginCounts.session}</StatusBadge>
                <select
                  className="select"
                  value={historyOriginFilter}
                  onChange={(e) =>
                    setHistoryOriginFilter(
                      e.target.value as 'ALL' | 'SEEDED_DEMO' | 'BROWSER_SESSION'
                    )
                  }
                  aria-label="Filter history runs by record source"
                >
                  <option value="ALL">All Sources</option>
                  <option value="SEEDED_DEMO">Seeded Demo Fixtures</option>
                  <option value="BROWSER_SESSION">Current Browser Session</option>
                </select>
                <div className="search-input-wrap" style={{ minWidth: 200, flex: '0 1 240px' }}>
                  <Search size={14} className="search-input-icon" />
                  <input
                    type="text"
                    className="input"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Filter history runs..."
                    aria-label="Filter test execution history"
                  />
                </div>
              </div>
            </div>

            <div className="card-body">
              <DataTable
                columns={runColumns}
                rows={filteredHistory}
                rowKey={(r) => r.id}
                pageSize={6}
                emptyTitle="No matching test runs"
                emptyDescription="Clear the history search or source filter, or run a simulated scenario above."
              />
            </div>
          </section>
        </>
      )}

      {/* Individual Test Detail Drawer */}
      <TestDetailDrawer
        scenario={detailScenario}
        onClose={() => setDetailScenarioId(null)}
        onRunScenario={handleRunScenarioWithToast}
      />
    </div>
  );
};
