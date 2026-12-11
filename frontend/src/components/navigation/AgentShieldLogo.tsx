import React from 'react';

export const AgentShieldLogo: React.FC<{ size?: number; animated?: boolean }> = ({
  size = 34,
  animated = true,
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={animated ? 'shield-emblem-pulse' : undefined}
      style={{
        filter: 'drop-shadow(var(--logo-glow, 0 0 8px rgba(54, 228, 211, 0.25)))',
        flexShrink: 0,
      }}
    >
      {animated && (
        <circle
          cx="32"
          cy="31"
          r="25"
          stroke="var(--accent-primary)"
          strokeWidth="1.2"
          strokeOpacity="0.45"
          className="shield-scan-ring"
        />
      )}
      <path
        d="M32 6L54 14.5V31.5C54 45.2 44.5 54.6 32 58.5C19.5 54.6 10 45.2 10 31.5V14.5L32 6Z"
        fill="var(--bg-surface)"
        stroke="var(--accent-primary)"
        strokeWidth="2.4"
      />
      <path
        d="M32 14L46 19.5V31C46 40.4 39.8 47.1 32 50C24.2 47.1 18 40.4 18 31V19.5L32 14Z"
        fill="var(--bg-surface-secondary)"
        stroke="var(--accent-secondary)"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="31" r="5.5" fill="var(--accent-primary)" />
      <path
        d="M32 20.5V25.5M32 36.5V41.5M21.5 31H26.5M37.5 31H42.5"
        stroke="var(--accent-primary)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
};
