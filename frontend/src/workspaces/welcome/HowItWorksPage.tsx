import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  FileSearch,
  Gavel,
  KeyRound,
  Moon,
  Scale,
  ScrollText,
  Shield,
  Sun,
  Wrench,
} from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { AgentShieldLogo } from '@/components/navigation/AgentShieldLogo';
import { DecisionBadge } from '@/components/badges/StatusBadge';
import { markWelcomeCompleted } from '@/utils/welcome';

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: Bot,
    title: 'Agent Requests a Tool',
    description:
      'An autonomous AI agent proposes an action—such as reading a database, posting a webhook, or exporting a file—and attaches its cryptographic identity token.',
  },
  {
    step: '02',
    icon: Shield,
    title: 'AgentShield Gateway Intercepts',
    description:
      'Agents never hold direct credentials to sensitive systems. Every request routes through the AgentShield Gateway mediation boundary.',
  },
  {
    step: '03',
    icon: KeyRound,
    title: 'Cryptographic Identity Verification',
    description:
      'The Identity Verifier validates SPIFFE X.509, Ed25519, or Signed JWT credentials and enforces fail-closed rejection for unverified agents.',
  },
  {
    step: '04',
    icon: Gavel,
    title: 'Priority Policy Evaluation',
    description:
      'Deterministic policies evaluate target agent, tool pattern, and sensitivity conditions in ascending priority order.',
  },
  {
    step: '05',
    icon: FileSearch,
    title: 'Threat & DLP Inspection',
    description:
      'Arguments and context are inspected for direct/indirect prompt injection, anomalous call bursts, privilege escalation, and PII exposure.',
  },
  {
    step: '06',
    icon: ScrollText,
    title: 'Decision, Execution & Hash Audit',
    description:
      'Authorized calls run inside sandboxed connectors, high-risk calls await human sign-off, and every verdict is SHA-256 hash-chained.',
  },
];

export const HowItWorksPage: React.FC = () => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const enterConsole = () => {
    markWelcomeCompleted();
    navigate('/dashboard');
  };

  return (
    <div className="welcome-page">
      <header className="welcome-topbar">
        <Link
          to="/welcome"
          className="welcome-brand"
          aria-label="Go to AgentShield home"
        >
          <AgentShieldLogo size={34} />
          <div>
            <div className="welcome-brand-name">AgentShield</div>
            <div className="welcome-brand-sub">Runtime Security Workflow</div>
          </div>
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate('/welcome')}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className="btn btn-sm how-it-works-console-btn"
            onClick={enterConsole}
          >
            Enter Security Console <ArrowRight size={14} />
          </button>
        </div>
      </header>

      <main className="welcome-main" style={{ gap: 28 }}>
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
        >
          <span className="welcome-eyebrow">ARCHITECTURE WALKTHROUGH</span>
          <h1 className="welcome-title" style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.3rem)' }}>
            How AgentShield Secures Autonomous Tool Execution
          </h1>
          <p className="welcome-lead" style={{ marginTop: 10 }}>
            Instead of relying solely on system prompts inside an LLM, AgentShield enforces security at the runtime boundary between agent reasoning and external tool execution.
          </p>
        </motion.div>

        <section className="workflow-steps-grid" aria-label="Six-step mediation workflow">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="workflow-step-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="metric-icon-box" style={{ width: 32, height: 32 }}>
                    <Icon size={16} />
                  </span>
                  <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-primary)', fontWeight: 700 }}>
                    STEP {item.step}
                  </span>
                </div>
                <h2 style={{ fontSize: '0.96rem', fontWeight: 700, marginTop: 2 }}>{item.title}</h2>
                <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {item.description}
                </p>
              </div>
            );
          })}
        </section>

        <section aria-label="Tri-state authorization decisions">
          <div style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>Tri-State Authorization Outcomes</h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Every intercepted tool invocation resolves deterministically into one of three governance paths:
            </p>
          </div>
          <div className="decision-matrix-grid">
            <div className="welcome-pillar-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <DecisionBadge decision="ALLOW" />
                <Wrench size={16} style={{ color: 'var(--status-success)' }} />
              </div>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                Verified agent calling a permitted, low-risk tool proceeds directly into sandboxed execution and audit logging.
              </p>
            </div>
            <div className="welcome-pillar-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <DecisionBadge decision="REVIEW" />
                <Scale size={16} style={{ color: 'var(--status-warning)' }} />
              </div>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                Confidential egress or high-impact operations pause safely until a human reviewer confirms or rejects with rationale.
              </p>
            </div>
            <div className="welcome-pillar-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <DecisionBadge decision="BLOCK" />
                <Shield size={16} style={{ color: 'var(--status-critical)' }} />
              </div>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                Prompt injection, unverified identities, or unauthorized database/IAM mutations are halted before touching tools.
              </p>
            </div>
          </div>
        </section>

        <div
          className="card"
          style={{
            padding: '18px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem' }}>
              Ready to inspect the live frontend demonstration?
            </div>
            <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
              Explore all 8 workspaces using clearly labeled demonstration telemetry and interactive simulators.
            </div>
          </div>
          <button type="button" className="btn btn-primary welcome-cta-primary" onClick={enterConsole}>
            Enter Security Console <ArrowRight size={16} />
          </button>
        </div>
      </main>
    </div>
  );
};
