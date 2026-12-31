import React from 'react';
import { Cpu, Layers } from 'lucide-react';
import { StatusBadge } from '@/components/badges/StatusBadge';
import { ARCHITECTURE_LAYERS, TECHNOLOGY_STACK_ITEMS } from './architectureConstants';

export const TechnologyStackSection: React.FC = () => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 18 }}>
      {/* Architecture Layers Overview */}
      <section className="card" aria-label="Architecture Layers Separation">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <Layers size={16} style={{ color: 'var(--accent-primary)' }} />
              Security Architecture Layers
            </div>
            <div className="card-subtitle">
              Six isolated runtime trust and governance boundaries across AgentShield
            </div>
          </div>
        </div>
        <div className="card-body">
          <div className="arch-layers-grid">
            {ARCHITECTURE_LAYERS.map((layer, index) => (
              <div key={layer.key} className="kv-item">
                <span className="mono" style={{ fontSize: '0.69rem', color: 'var(--accent-primary)' }}>
                  Layer 0{index + 1}
                </span>
                <span style={{ fontWeight: 700, fontSize: '0.86rem', marginTop: 2 }}>
                  {layer.label}
                </span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {layer.subtitle}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Technology Stack Mapping */}
      <section className="card" aria-label="Technology Stack Mapping">
        <div className="card-header">
          <div className="card-title-wrap">
            <div className="card-title">
              <Cpu size={16} style={{ color: 'var(--accent-primary)' }} />
              Technology Stack &amp; Integration Roadmap
            </div>
            <div className="card-subtitle">
              Explicit distinction between implemented platform components, simulated flows, and future deployment options
            </div>
          </div>
          <StatusBadge variant="info">ARCHITECTURE MATRIX</StatusBadge>
        </div>
        <div className="card-body">
          <div className="arch-tech-grid">
            {TECHNOLOGY_STACK_ITEMS.map((item) => {
              const badgeVariant =
                item.status === 'IMPLEMENTED_FRONTEND' || item.status === 'IMPLEMENTED_BACKEND'
                  ? 'success'
                  : item.status === 'DEMO_FRONTEND'
                    ? 'cyan'
                    : item.status === 'PLANNED_BACKEND'
                      ? 'warning'
                      : 'neutral';

              return (
                <div
                  key={item.technology}
                  style={{
                    padding: 13,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-default)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 7,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>{item.technology}</span>
                    <StatusBadge variant={badgeVariant}>{item.statusLabel}</StatusBadge>
                  </div>
                  <div style={{ fontSize: '0.81rem', fontWeight: 600, color: 'var(--accent-primary)' }}>
                    {item.role}
                  </div>
                  <div className="mono" style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                    {item.layer}
                  </div>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {item.notes}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
