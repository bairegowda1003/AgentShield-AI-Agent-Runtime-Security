import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Compass,
  LockKeyhole,
  Moon,
  ShieldAlert,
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
    title: 'Agent Protection',
    description: 'Monitor AI agents and control the tools they can access.',
  },
  {
    icon: LockKeyhole,
    title: 'Smart Access Control',
    description: 'Allow, block or request approval for sensitive actions.',
  },
  {
    icon: ShieldAlert,
    title: 'Threat Detection',
    description: 'Detect suspicious activity and maintain secure audit records.',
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
        <Link
          to="/welcome"
          className="welcome-brand"
          aria-label="Go to AgentShield home"
        >
          <AgentShieldLogo size={36} />
          <div>
            <div className="welcome-brand-name">AgentShield</div>
            <div className="welcome-brand-sub">AI Agent Security &amp; Governance</div>
          </div>
        </Link>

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
            <span className="welcome-eyebrow">AI AGENT SECURITY PLATFORM</span>

            <h1 className="welcome-title">
              Secure AI Agents.
              <br />
              Control Every Action.
            </h1>

            <p className="welcome-lead">
              Protect AI agents from unauthorized actions, malicious instructions and data exposure.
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
                    <span className="welcome-pillar-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <h2 style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {cap.title}
                    </h2>
                  </div>
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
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
