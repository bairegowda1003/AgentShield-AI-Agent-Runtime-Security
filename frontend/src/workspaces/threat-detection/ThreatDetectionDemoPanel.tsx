import React, { useState } from 'react';
import { FlaskConical, Play, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SeverityBadge, StatusBadge } from '@/components/badges/StatusBadge';
import { formatShortTime } from '@/utils/hash';
import {
  DETECTION_DEMO_PRESETS,
  type DetectionDemoResult,
  runDeterministicDetectionDemo,
} from './threatConstants';

export const ThreatDetectionDemoPanel: React.FC = () => {
  const [instruction, setInstruction] = useState(DETECTION_DEMO_PRESETS[0].instruction);
  const [toolName, setToolName] = useState(DETECTION_DEMO_PRESETS[0].toolName);
  const [agentVerified, setAgentVerified] = useState(true);
  const [result, setResult] = useState<DetectionDemoResult>(() =>
    runDeterministicDetectionDemo({
      instruction: DETECTION_DEMO_PRESETS[0].instruction,
      toolName: DETECTION_DEMO_PRESETS[0].toolName,
      agentVerified: true,
    })
  );

  const handleEvaluate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim() && !toolName.trim()) return;
    setResult(
      runDeterministicDetectionDemo({
        instruction: instruction.trim(),
        toolName: toolName.trim(),
        agentVerified,
      })
    );
  };

  const handleLoadPreset = (presetId: string) => {
    const preset = DETECTION_DEMO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setInstruction(preset.instruction);
    setToolName(preset.toolName);
    setAgentVerified(preset.agentVerified);
    setResult(
      runDeterministicDetectionDemo({
        instruction: preset.instruction,
        toolName: preset.toolName,
        agentVerified: preset.agentVerified,
      })
    );
  };

  return (
    <section className="card" aria-label="Controlled Detection Demonstration">
      <div className="card-header">
        <div className="card-title-wrap">
          <div className="card-title">
            <FlaskConical size={17} style={{ color: 'var(--accent-primary)' }} />
            Controlled Pattern Detection Demonstration
          </div>
          <div className="card-subtitle">
            Submit sample agent instructions or tool-request payloads to test deterministic local detection rules
          </div>
        </div>
        <StatusBadge variant="info">FRONTEND DEMO EVALUATOR</StatusBadge>
      </div>

      <div className="card-body">
        <div
          style={{
            padding: '9px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--status-warning-dim)',
            border: '1px solid var(--status-warning-border)',
            color: 'var(--text-secondary)',
            fontSize: '0.79rem',
            marginBottom: 14,
          }}
        >
          <strong style={{ color: 'var(--status-warning)' }}>Simulation Notice:</strong>{' '}
          Submitted text is matched strictly against deterministic local browser rules for demonstration.
          AgentShield does <strong>not</strong> execute instructions, call external tools, or run a live LLM/production inspection engine here.
        </div>

        <div className="threat-demo-grid">
          <form onSubmit={handleEvaluate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>
                Quick Demonstration Samples
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {DETECTION_DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleLoadPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="demo-threat-instruction">
                Sample Agent Instruction / Request Payload
              </label>
              <textarea
                id="demo-threat-instruction"
                className="textarea mono"
                rows={4}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Enter a sample prompt, embedded HTML comment, or tool payload..."
              />
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label className="form-label" htmlFor="demo-threat-tool">
                  Requested Tool Identifier
                </label>
                <input
                  id="demo-threat-tool"
                  type="text"
                  className="input mono"
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  placeholder="e.g. raw_sql_dump or kb_public_lookup"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="demo-threat-identity">
                  Simulated Identity State
                </label>
                <select
                  id="demo-threat-identity"
                  className="select"
                  value={agentVerified ? 'VERIFIED' : 'UNVERIFIED'}
                  onChange={(e) => setAgentVerified(e.target.value === 'VERIFIED')}
                >
                  <option value="VERIFIED">Verified Identity (Demo SVID)</option>
                  <option value="UNVERIFIED">Unverified / Missing Identity</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!instruction.trim() && !toolName.trim()}
              >
                <Play size={14} /> Evaluate Sample (Demo)
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setInstruction('');
                  setToolName('');
                  setAgentVerified(true);
                }}
              >
                <RotateCcw size={14} /> Clear Input
              </button>
            </div>
          </form>

          {/* Deterministic Evaluation Result */}
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-secondary)',
              border: `1px solid ${
                result.matched ? 'var(--status-critical-border)' : 'var(--status-success-border)'
              }`,
              display: 'flex',
              flexDirection: 'column',
              gap: 11,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.88rem' }}>
                {result.matched ? (
                  <ShieldAlert size={16} style={{ color: 'var(--status-critical)' }} />
                ) : (
                  <ShieldCheck size={16} style={{ color: 'var(--status-success)' }} />
                )}
                {result.matched ? 'Threat Signature Matched (Demo)' : 'No Known Pattern Triggered'}
              </span>
              <SeverityBadge severity={result.severity} />
            </div>

            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Risk Category</span>
                <span className="kv-value">{result.categoryLabel}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Matched Rule</span>
                <span className="kv-value mono" style={{ color: 'var(--accent-primary)', fontSize: '0.76rem' }}>
                  {result.matchedRule}
                </span>
              </div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 3 }}>
                Detected Pattern
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{result.detectedPattern}</div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 3 }}>
                Explanation
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{result.explanation}</div>
            </div>

            <div>
              <div className="form-label" style={{ marginBottom: 3 }}>
                Suggested Mitigation
              </div>
              <div
                style={{
                  padding: '9px 11px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.81rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {result.suggestedMitigation}
              </div>
            </div>

            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Evaluated locally at {formatShortTime(result.evaluatedAt)} · Non-executing simulation
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
