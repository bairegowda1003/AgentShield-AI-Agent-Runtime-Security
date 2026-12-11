import React, { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: number;
  suffix?: string;
  subtitle: string;
  trend?: string;
  trendTone?: 'positive' | 'warning' | 'critical' | 'neutral';
  icon: LucideIcon;
  tone?: 'default' | 'cyan' | 'success' | 'warning' | 'critical' | 'violet';
  onClick?: () => void;
}

const TONE_COLOR: Record<NonNullable<MetricCardProps['tone']>, string> = {
  default: 'var(--accent-secondary)',
  cyan: 'var(--accent-primary)',
  violet: 'var(--accent-violet)',
  success: 'var(--status-success)',
  warning: 'var(--status-warning)',
  critical: 'var(--status-critical)',
};

const TREND_COLOR: Record<NonNullable<MetricCardProps['trendTone']>, string> = {
  positive: 'var(--status-success)',
  warning: 'var(--status-warning)',
  critical: 'var(--status-critical)',
  neutral: 'var(--text-muted)',
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  suffix = '',
  subtitle,
  trend,
  trendTone = 'neutral',
  icon: Icon,
  tone = 'default',
  onClick,
}) => {
  const [displayValue, setDisplayValue] = useState<number>(value);
  const hasAnimated = useRef(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || hasAnimated.current) {
      setDisplayValue(value);
      return;
    }

    hasAnimated.current = true;
    const duration = 500;
    const start = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(value * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  return (
    <div
      className="metric-card"
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={onClick ? { cursor: 'pointer' } : undefined}
    >
      <div className="metric-top">
        <span className="metric-label">{label}</span>
        <span className="metric-icon-box" style={{ color: TONE_COLOR[tone] }}>
          <Icon size={15} aria-hidden="true" />
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <div
          className="metric-value"
          style={{
            color: tone === 'critical' && value > 0 ? 'var(--status-critical)' : 'var(--text-primary)',
          }}
        >
          {displayValue.toLocaleString()}
          {suffix}
        </div>
        {trend && (
          <span
            className="mono"
            style={{ fontSize: '0.7rem', fontWeight: 600, color: TREND_COLOR[trendTone] }}
          >
            {trend}
          </span>
        )}
      </div>
      <div className="metric-foot">{subtitle}</div>
    </div>
  );
};
