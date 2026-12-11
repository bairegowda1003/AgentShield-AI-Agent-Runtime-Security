import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Compass,
  FileCheck2,
  Moon,
  ScrollText,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { AgentShieldLogo } from '@/components/navigation/AgentShieldLogo';
import { HeroShieldEmblem } from '@/workspaces/welcome/HeroShieldEmblem';
import { markWelcomeCompleted } from '@/utils/welcome';

const CAPABILITIES = [
  {
    icon: ShieldCheck,
    title: 'Runtime Agent Protection',
    description:
      'Verifies cryptographic agent identities and intercepts every autonomous tool invocation at the AgentShield Gateway before external execution.',
  },
  {
    icon: FileCheck2,
    title: 'Policy-Based Governance',
    description:
      'Evaluates priority-ordered ALLOW, BLOCK, and REVIEW rules and pauses high-risk actions for explicit human-in-the-loop approval.',
  },
  {
    icon: ScrollText,
    title: 'Threat Detection and Auditability',
    description:
      'Inspects payloads for prompt injection, unauthorized tool access, and PII leakage while chaining decisions into SHA-256 audit logs.',
  },
];

export const WelcomePage: React.FC = () => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const handleEnterConsole = () => {
    markWelcomeCompleted();
    navigate('/dashboard');
  };

  return (
    <div className="welcome-page">
      <header className="welcome-topbar">
        <div className="welcome-brand">
          <AgentShieldLogo size={36} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '1.08rem', letterSpacing: '-0.02em' }}>
              AgentShield
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
              AI Agent Security &amp; Governance
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleEnterConsole}>
            Console <ArrowRight size={14} />
          </button>
        </div>
      </header>

      <main className="welcome-main">
        <motion.section
          className="welcome-hero-grid"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
        >
          <div className="welcome-hero-copy">
            <span className="welcome-eyebrow">
              RUNTIME SECURITY &amp; GOVERNANCE PLATFORM
            </span>

            <h1 className="welcome-title">Secure Every Agent. Govern Every Action.</h1>

            <p className="welcome-official-title">
              AgentShield: Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents
            </p>

            <p className="welcome-lead">
              AgentShield provides an independent security control plane between autonomous AI agents and the external tools, databases, and APIs they access. Monitor identities, intercept tool requests, enforce deterministic policies, detect threats, and maintain tamper-evident audit records.
            </p>

            <div className="welcome-cta-row">
              <button
                type="button"
                className="btn btn-primary welcome-cta-primary"
                onClick={handleEnterConsole}
              >
                Enter Security Console <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="btn btn-secondary welcome-cta-secondary"
                onClick={() => navigate('/how-it-works')}
              >
                <Compass size={17} /> Explore How It Works
              </button>
            </div>
          </div>

          <HeroShieldEmblem />
        </motion.section>

        <section aria-label="Core platform capabilities">
          <div className="welcome-pillars-grid">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="welcome-pillar-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="metric-icon-box" style={{ width: 34, height: 34 }}>
                      <Icon size={17} />
                    </span>
                    <h2 style={{ fontSize: '0.98rem', fontWeight: 700 }}>{cap.title}</h2>
                  </div>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
};
