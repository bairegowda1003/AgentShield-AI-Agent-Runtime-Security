import React from 'react';
import { AlertCircle, Inbox } from 'lucide-react';

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="empty-state">
    <div className="empty-state-icon" aria-hidden="true">
      <Inbox size={20} />
    </div>
    <h3 style={{ fontSize: '0.98rem', color: 'var(--text-primary)' }}>{title}</h3>
    <p style={{ fontSize: '0.84rem', maxWidth: '46ch' }}>{description}</p>
    {action}
  </div>
);

export const ErrorState: React.FC<{
  title: string;
  description: string;
  onRetry?: () => void;
}> = ({ title, description, onRetry }) => (
  <div className="error-state" role="alert">
    <div
      className="empty-state-icon"
      style={{ color: 'var(--status-critical)', borderColor: 'var(--status-critical-border)' }}
      aria-hidden="true"
    >
      <AlertCircle size={20} />
    </div>
    <h3 style={{ fontSize: '0.98rem', color: 'var(--text-primary)' }}>{title}</h3>
    <p style={{ fontSize: '0.84rem', maxWidth: '46ch' }}>{description}</p>
    {onRetry && (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
        Retry
      </button>
    )}
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="skeleton-block" style={{ height: 34, width: '100%' }} />
    ))}
  </div>
);
