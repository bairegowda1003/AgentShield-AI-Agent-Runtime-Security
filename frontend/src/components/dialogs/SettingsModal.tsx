import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Compass, Moon, RotateCcw, Sun, X } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { useAppState } from '@/contexts/AppStateContext';
import { useToast } from '@/contexts/ToastContext';
import { resetWelcomeCompleted } from '@/utils/welcome';

export const SettingsModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { theme, setTheme } = useTheme();
  const { environment, setEnvironment, resetDemoSession } = useAppState();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Platform Preferences"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.16 }}
          >
            <div className="panel-header">
              <div>
                <h2 style={{ fontSize: '1.06rem', fontWeight: 700 }}>Workspace Settings</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  Appearance, environment profile, welcome experience, and session state.
                </p>
              </div>
              <button
                type="button"
                className="topbar-icon-btn"
                onClick={onClose}
                aria-label="Close settings"
              >
                <X size={16} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <div className="form-label" style={{ marginBottom: 8 }}>
                  Interface Theme
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className={`btn ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTheme('dark')}
                  >
                    <Moon size={15} /> Dark SOC Theme
                  </button>
                  <button
                    type="button"
                    className={`btn ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTheme('light')}
                  >
                    <Sun size={15} /> Light Enterprise Theme
                  </button>
                </div>
              </div>

              <div>
                <label className="form-label" htmlFor="env-select-modal" style={{ display: 'block', marginBottom: 8 }}>
                  Active Environment Profile
                </label>
                <select
                  id="env-select-modal"
                  className="select"
                  style={{ width: '100%' }}
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as typeof environment)}
                >
                  <option value="FastAPI Control Plane (Live)">
                    FastAPI Control Plane (Live)
                  </option>
                  <option value="Sandbox Demo">
                    Sandbox Demo (Simulated Frontend Fixtures)
                  </option>
                </select>
                <p className="form-hint" style={{ marginTop: 6 }}>
                  Active runtime connects to the local FastAPI control plane when VITE_DATA_MODE=api.
                </p>
              </div>

              <div
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-default)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Welcome &amp; Introduction</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Reopen the AgentShield welcome landing screen or reset first-visit state.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    resetWelcomeCompleted();
                    onClose();
                    navigate('/welcome');
                  }}
                >
                  <Compass size={14} /> Open Intro
                </button>
              </div>

              <div
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-default)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Reset Demonstration State</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Restore original seed agents, policies, approvals, and SHA-256 audit chain.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    resetDemoSession();
                    pushToast({
                      title: 'Demo session restored',
                      description: 'All demonstration fixtures have been reset.',
                      tone: 'info',
                    });
                    onClose();
                  }}
                >
                  <RotateCcw size={14} /> Reset
                </button>
              </div>
            </div>
            <div className="panel-footer">
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
