import React from 'react';

const PERIMETER_NODES = [
  { id: 'identity', label: 'Identity', x: 58, y: 112, path: 'M 94 118 H 134 L 154 138' },
  { id: 'policy', label: 'Policy', x: 442, y: 112, path: 'M 406 118 H 366 L 346 138' },
  { id: 'threat', label: 'Threat', x: 58, y: 266, path: 'M 94 260 H 134 L 154 240' },
  { id: 'audit', label: 'Audit', x: 442, y: 266, path: 'M 406 260 H 366 L 346 240' },
];

/**
 * Lightweight 3D-animated AgentShield cybersecurity emblem using CSS 3D perspective layers
 * and crisp SVG geometry. Respects prefers-reduced-motion.
 */
export const HeroShieldEmblem: React.FC = () => {
  return (
    <div
      className="hero-shield-stage"
      aria-label="3D animated AgentShield security emblem over rotating holographic platform"
    >
      {/* Layer 1: Surrounding Telemetry Rings, Security Nodes & Particles */}
      <svg
        viewBox="0 0 500 440"
        className="hero-backdrop-svg"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="backdropCyanAura" cx="50%" cy="45%" r="48%">
            <stop offset="0%" stopColor="#35D6D0" stopOpacity="0.3" />
            <stop offset="50%" stopColor="#2687B8" stopOpacity="0.11" />
            <stop offset="100%" stopColor="#35D6D0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="holoBeamCone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#35D6D0" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#35D6D0" stopOpacity="0.22" />
          </linearGradient>
        </defs>

        {/* Ambient Security Pulse Glow */}
        <circle cx="250" cy="196" r="196" fill="url(#backdropCyanAura)" className="hero-glow-pulse" />

        {/* Vertical Holographic Projection Cone */}
        <polygon points="168,266 332,266 392,380 108,380" fill="url(#holoBeamCone)" />

        {/* Rotating Outer & Inner Scanning Rings */}
        <g className="hero-ring-cw">
          <circle
            cx="250"
            cy="196"
            r="156"
            fill="none"
            stroke="#35D6D0"
            strokeWidth="1.1"
            strokeDasharray="10 8 3 8"
            strokeOpacity="0.42"
          />
        </g>
        <g className="hero-ring-ccw">
          <circle
            cx="250"
            cy="196"
            r="132"
            fill="none"
            stroke="#75A9FF"
            strokeWidth="1.1"
            strokeDasharray="24 12 4 12"
            strokeOpacity="0.38"
          />
        </g>

        {/* Connected Perimeter Security Nodes */}
        {PERIMETER_NODES.map((node) => {
          const isLeft = node.x < 250;
          return (
            <g key={node.id}>
              <path
                d={node.path}
                fill="none"
                stroke="#35D6D0"
                strokeWidth="1.2"
                strokeOpacity="0.45"
                className="flow-path-animated"
              />
              <g transform={`translate(${isLeft ? node.x - 42 : node.x - 32}, ${node.y - 14})`}>
                <rect
                  width="74"
                  height="28"
                  rx="6"
                  fill="var(--bg-surface)"
                  stroke="var(--accent-primary-border)"
                  strokeWidth="1"
                />
                <circle
                  cx="12"
                  cy="14"
                  r="3.2"
                  fill="#35D6D0"
                  className="status-dot-live"
                />
                <text
                  x="21"
                  y="18"
                  fill="var(--text-primary)"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {node.label}
                </text>
              </g>
            </g>
          );
        })}

        {/* Floating Security Particles */}
        <g>
          <circle cx="130" cy="76" r="2.2" fill="#35D6D0" className="hero-particle-a" />
          <circle cx="372" cy="72" r="2.2" fill="#75A9FF" className="hero-particle-b" />
          <circle cx="96" cy="200" r="2" fill="#75A9FF" className="hero-particle-b" />
          <circle cx="404" cy="196" r="2.4" fill="#35D6D0" className="hero-particle-a" />
          <circle cx="152" cy="322" r="1.9" fill="#35D6D0" className="hero-particle-a" />
          <circle cx="348" cy="324" r="1.9" fill="#75A9FF" className="hero-particle-b" />
          <circle cx="250" cy="36" r="2.2" fill="#35D6D0" className="hero-particle-a" />
        </g>
      </svg>

      {/* Layer 2: Rotating 3D Holographic Circular Platform Beneath Shield */}
      <div className="holo-platform-perspective" aria-hidden="true">
        <div className="holo-platform-disc">
          <svg viewBox="0 0 320 320" width="100%" height="100%">
            <defs>
              <radialGradient id="holoDiscSurface" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#35D6D0" stopOpacity="0.38" />
                <stop offset="60%" stopColor="#1D6A8A" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#35D6D0" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="160" cy="160" r="148" fill="url(#holoDiscSurface)" />
            <circle
              cx="160"
              cy="160"
              r="142"
              fill="none"
              stroke="#35D6D0"
              strokeWidth="2"
              strokeOpacity="0.68"
              strokeDasharray="18 10 6 10"
            />
            <circle
              cx="160"
              cy="160"
              r="112"
              fill="none"
              stroke="#75A9FF"
              strokeWidth="1.4"
              strokeOpacity="0.55"
              strokeDasharray="8 8"
            />
            <circle
              cx="160"
              cy="160"
              r="74"
              fill="none"
              stroke="#35D6D0"
              strokeWidth="1.8"
              strokeOpacity="0.78"
            />
            <g stroke="#35D6D0" strokeWidth="2" strokeOpacity="0.8">
              <line x1="160" y1="8" x2="160" y2="24" />
              <line x1="160" y1="296" x2="160" y2="312" />
              <line x1="8" y1="160" x2="24" y2="160" />
              <line x1="296" y1="160" x2="312" y2="160" />
            </g>
          </svg>
        </div>
      </div>

      {/* Layer 3: True CSS 3D Multi-Plane Metallic Shield */}
      <div className="shield-3d-viewport">
        <div className="shield-3d-rig">
          {/* 3D Back Depth Plate (translateZ -16px) */}
          <svg
            viewBox="0 0 280 320"
            className="shield-plane shield-plane-back"
            aria-hidden="true"
          >
            <path
              d="M 140 16 L 260 62 V 156 C 260 234 210 288 140 310 C 70 288 20 234 20 156 V 62 Z"
              fill="#070D16"
              stroke="#195A73"
              strokeWidth="3"
            />
          </svg>

          {/* 3D Main Metallic Armor Body + Scanning Beam (translateZ 0px) */}
          <svg
            viewBox="0 0 280 320"
            className="shield-plane shield-plane-main"
            role="img"
            aria-label="AgentShield metallic 3D shield"
          >
            <defs>
              <linearGradient id="shieldRim3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#94FAF3" />
                <stop offset="40%" stopColor="#35D6D0" />
                <stop offset="75%" stopColor="#1B6684" />
                <stop offset="100%" stopColor="#75A9FF" />
              </linearGradient>
              <linearGradient id="armorLeft3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#2A4263" />
                <stop offset="55%" stopColor="#182940" />
                <stop offset="100%" stopColor="#0E1929" />
              </linearGradient>
              <linearGradient id="armorRight3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1B2E48" />
                <stop offset="55%" stopColor="#101D30" />
                <stop offset="100%" stopColor="#09121F" />
              </linearGradient>
              <linearGradient id="scanSweepGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#35D6D0" stopOpacity="0" />
                <stop offset="50%" stopColor="#A6FFF8" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#35D6D0" stopOpacity="0" />
              </linearGradient>
              <clipPath id="shieldArmorClip">
                <path d="M 140 22 L 252 65 V 155 C 252 228 205 279 140 301 C 75 279 28 228 28 155 V 65 Z" />
              </clipPath>
            </defs>

            {/* Outer Illuminated Rim */}
            <path
              d="M 140 16 L 260 62 V 156 C 260 234 210 288 140 310 C 70 288 20 234 20 156 V 62 Z"
              fill="#0B1320"
              stroke="url(#shieldRim3D)"
              strokeWidth="3.4"
              className="shield-outline-illuminate"
            />

            {/* Left & Right 3D Metallic Facets */}
            <path
              d="M 140 24 L 28 67 V 155 C 28 227 74 277 140 299 Z"
              fill="url(#armorLeft3D)"
            />
            <path
              d="M 140 24 L 252 67 V 155 C 252 227 206 277 140 299 Z"
              fill="url(#armorRight3D)"
            />

            {/* Specular Center Ridge & Edge Highlight */}
            <line
              x1="140"
              y1="24"
              x2="140"
              y2="299"
              stroke="#75A9FF"
              strokeOpacity="0.32"
              strokeWidth="1.5"
            />
            <path
              d="M 38 71 L 140 31 L 242 71"
              fill="none"
              stroke="#B8FFF9"
              strokeOpacity="0.35"
              strokeWidth="1.4"
            />

            {/* Etched Digital Circuit Traces on Shield Body */}
            <g stroke="#35D6D0" strokeWidth="1.3" strokeOpacity="0.45" fill="none">
              <path d="M 48 102 H 80 L 94 116" />
              <path d="M 44 172 H 74 L 88 158" />
              <path d="M 232 102 H 200 L 186 116" />
              <path d="M 236 172 H 206 L 192 158" />
              <path d="M 94 234 L 114 214 V 194" />
              <path d="M 186 234 L 166 214 V 194" />
              <circle cx="46" cy="102" r="2.4" fill="#35D6D0" />
              <circle cx="234" cy="102" r="2.4" fill="#35D6D0" />
              <circle cx="42" cy="172" r="2.4" fill="#75A9FF" />
              <circle cx="238" cy="172" r="2.4" fill="#75A9FF" />
            </g>

            {/* Clipped Light Scanning Beam Passing Across Shield */}
            <g clipPath="url(#shieldArmorClip)">
              <rect
                x="-120"
                y="0"
                width="95"
                height="320"
                fill="url(#scanSweepGrad)"
                transform="skewX(-18)"
                className="shield-light-beam"
              />
            </g>
          </svg>

          {/* 3D Raised Inner Brand Crest & Cyan Core (translateZ +18px) */}
          <svg
            viewBox="0 0 280 320"
            className="shield-plane shield-plane-crest"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="crestPlate3D" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1F3756" />
                <stop offset="100%" stopColor="#0C1726" />
              </linearGradient>
              <radialGradient id="coreOrb3D" cx="38%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#CAFFFA" />
                <stop offset="45%" stopColor="#35D6D0" />
                <stop offset="100%" stopColor="#087F9D" />
              </radialGradient>
            </defs>

            <path
              d="M 140 74 L 208 100 V 154 C 208 202 178 236 140 251 C 102 236 72 202 72 154 V 100 Z"
              fill="url(#crestPlate3D)"
              stroke="#35D6D0"
              strokeWidth="2.4"
            />
            <path
              d="M 80 105 L 140 82 L 200 105"
              fill="none"
              stroke="#B8FFF9"
              strokeOpacity="0.48"
              strokeWidth="1.3"
            />

            {/* Core Telemetry Ring */}
            <circle
              cx="140"
              cy="154"
              r="40"
              fill="none"
              stroke="#35D6D0"
              strokeWidth="1.2"
              strokeDasharray="6 6"
              strokeOpacity="0.6"
            />

            {/* AgentShield Brand Symbol: 4 Cardinal Traces + Glowing Cyan Core */}
            <g stroke="#35D6D0" strokeWidth="3.4" strokeLinecap="round">
              <line x1="140" y1="108" x2="140" y2="132" />
              <line x1="140" y1="176" x2="140" y2="200" />
              <line x1="94" y1="154" x2="118" y2="154" />
              <line x1="162" y1="154" x2="186" y2="154" />
            </g>

            <circle cx="140" cy="154" r="20" fill="#35D6D0" fillOpacity="0.18" />
            <circle
              cx="140"
              cy="154"
              r="13"
              fill="url(#coreOrb3D)"
              stroke="#C4FFFA"
              strokeWidth="1.6"
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
