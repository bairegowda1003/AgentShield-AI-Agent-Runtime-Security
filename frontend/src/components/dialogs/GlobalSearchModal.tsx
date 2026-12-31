import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Bot, FileCheck2, Search, ShieldAlert, X } from 'lucide-react';
import { useAppState } from '@/contexts/AppStateContext';

interface SearchResultItem {
  id: string;
  kind: 'Workspace' | 'Agent' | 'Policy' | 'Threat';
  title: string;
  subtitle: string;
  route: string;
}

const WORKSPACE_LINKS: SearchResultItem[] = [
  { id: 'ws-1', kind: 'Workspace', title: 'Command Center', subtitle: '/dashboard — Overview, topology & posture', route: '/dashboard' },
  { id: 'ws-2', kind: 'Workspace', title: 'Agent Identity Studio', subtitle: '/agents — Agent registry & permissions', route: '/agents' },
  { id: 'ws-3', kind: 'Workspace', title: 'Policy Enforcement Studio', subtitle: '/policies — Rules & policy evaluator', route: '/policies' },
  { id: 'ws-4', kind: 'Workspace', title: 'Threat Detection Studio', subtitle: '/threats — Prompt injection & DLP alerts', route: '/threats' },
  { id: 'ws-5', kind: 'Workspace', title: 'Agent Architecture', subtitle: '/architecture — Interactive security graph', route: '/architecture' },
  { id: 'ws-6', kind: 'Workspace', title: 'Approval & Audit Center', subtitle: '/governance — HITL approvals & SHA-256 log', route: '/governance' },
  { id: 'ws-7', kind: 'Workspace', title: 'Security Verification Lab', subtitle: '/verification — Test suite & baselines', route: '/verification' },
  { id: 'ws-8', kind: 'Workspace', title: 'Integrations & Environment', subtitle: '/integrations — FastAPI, SQLite, Ollama & connectors', route: '/integrations' },
];

export const GlobalSearchModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { agents, policies, threats } = useAppState();

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const all: SearchResultItem[] = [
      ...WORKSPACE_LINKS,
      ...agents.map((a) => ({
        id: a.id,
        kind: 'Agent' as const,
        title: a.name,
        subtitle: `${a.slug} · ${a.model} · ${a.status}`,
        route: '/agents',
      })),
      ...policies.map((p) => ({
        id: p.id,
        kind: 'Policy' as const,
        title: p.name,
        subtitle: `${p.id} · ${p.decision} · Priority ${p.priority}`,
        route: '/policies',
      })),
      ...threats.map((t) => ({
        id: t.id,
        kind: 'Threat' as const,
        title: t.title,
        subtitle: `${t.severity} · ${t.agentName}`,
        route: '/threats',
      })),
    ];

    if (!q) return WORKSPACE_LINKS;
    return all
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.kind.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [query, agents, policies, threats]);

  const iconFor = (kind: SearchResultItem['kind']) => {
    switch (kind) {
      case 'Agent':
        return <Bot size={15} />;
      case 'Policy':
        return <FileCheck2 size={15} />;
      case 'Threat':
        return <ShieldAlert size={15} />;
      default:
        return <ArrowRight size={15} />;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Global workspace search"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.16 }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-default)',
              }}
            >
              <Search size={17} style={{ color: 'var(--text-muted)' }} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search workspaces, agents, policies, threats..."
                style={{
                  flex: 1,
                  border: 0,
                  background: 'transparent',
                  outline: 'none',
                  fontSize: '0.94rem',
                }}
              />
              <button
                type="button"
                className="topbar-icon-btn"
                onClick={onClose}
                aria-label="Close search"
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ maxHeight: 380, overflowY: 'auto', padding: 8 }}>
              {results.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
                  No matching records found for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                results.map((item) => (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    onClick={() => {
                      navigate(
                        item.route,
                        item.kind === 'Workspace' ? undefined : { state: { focusId: item.id } }
                      );
                      onClose();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 11,
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-sm)',
                      border: 0,
                      background: 'transparent',
                      textAlign: 'left',
                    }}
                    className="btn-ghost"
                  >
                    <span style={{ color: 'var(--accent-primary)', flexShrink: 0 }}>
                      {iconFor(item.kind)}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{item.title}</div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                    <span className="badge badge-neutral">{item.kind}</span>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
