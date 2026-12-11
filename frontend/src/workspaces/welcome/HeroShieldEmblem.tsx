import React from 'react';

const PERIMETER_NODES = [
  { id: 'identity', label: 'Identity', x: 58, y: 112, path: 'M 94 118 H 134 L 154 138' },
  { id: 'policy', label: 'Policy', x: 442, y: 112, path: 'M 406 118 H 366 L 346 138' },
  { id: 'threat', label: 'Threat', x: 58, y: 266, path: 'M 94 260 H 134 L 154 240' },
  { id: 'audit', label: 'Audit', x: 442, y: 266, path: 'M 406 260 H 366 L 346 240' },
];

/**
 * Lightweight 3D-animated AgentShield cybersecurity emblem using CSS 3D perspective layers
 * and crisp SVG geometry with a polished metallic chrome & silver finish.
 * Respects prefers-reduced-motion.
 */
export const HeroShieldEmblem: React.FC = () => {
  return (
    <div
      className="hero-shield-stage"
      aria-label="3D animated metallic silver AgentShield security emblem over rotating holographic platform"
    >
      {/* Layer 1: Surrounding Telemetry Rings, Security Nodes & Particles */}
      <svg
        viewBox="0 0 500 440"
        className="hero-backdrop-svg"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="backdropCyanAura" cx="50%" cy="44%" r="48%">
            <stop offset="0%" stopColor="#E1EFFF" stopOpacity="0.3" />
            <stop offset="48%" stopColor="#9AA6B5" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#050608" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="holoBeamCone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E1EFFF" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#D6DCE5" stopOpacity="0.18" />
          </linearGradient>
        </defs>

        {/* Soft Spotlight & Ambient Security Pulse Behind Shield */}
        <circle cx="250" cy="196" r="196" fill="url(#backdropCyanAura)" className="hero-glow-pulse" />

        {/* Vertical Holographic Projection Cone */}
        <polygon points="168,266 332,266 392,380 108,380" fill="url(#holoBeamCone)" />

        {/* Rotating Outer & Inner White/Silver Scanning Rings */}
        <g className="hero-ring-cw">
          <circle
            cx="250"
            cy="196"
            r="156"
            fill="none"
            stroke="#D6DCE5"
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
            stroke="#9AA6B5"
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
                stroke="#9AA6B5"
                strokeWidth="1.2"
                strokeOpacity="0.48"
                className="flow-path-animated"
              />
              <g transform={`translate(${isLeft ? node.x - 42 : node.x - 32}, ${node.y - 14})`}>
                <rect
                  width="74"
                  height="28"
                  rx="6"
                  fill="#10141B"
                  stroke="#394452"
                  strokeWidth="1"
                />
                <circle
                  cx="12"
                  cy="14"
                  r="3"
                  fill="#F5F7FA"
                  className="status-dot-live"
                />
                <text
                  x="21"
                  y="18"
                  fill="#F5F6F8"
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

        {/* Floating Chrome & Silver Particles */}
        <g>
          <circle cx="130" cy="76" r="2.2" fill="#F5F7FA" className="hero-particle-a" />
          <circle cx="372" cy="72" r="2.1" fill="#9AA6B5" className="hero-particle-b" />
          <circle cx="96" cy="200" r="2" fill="#9AA6B5" className="hero-particle-b" />
          <circle cx="404" cy="196" r="2.3" fill="#F5F7FA" className="hero-particle-a" />
          <circle cx="152" cy="322" r="1.9" fill="#D6DCE5" className="hero-particle-a" />
          <circle cx="348" cy="324" r="1.9" fill="#9AA6B5" className="hero-particle-b" />
          <circle cx="250" cy="36" r="2.2" fill="#F5F7FA" className="hero-particle-a" />
        </g>
      </svg>

      {/* Layer 2: Rotating 3D Polished Silver Holographic Platform Beneath Shield */}
      <div className="holo-platform-perspective" aria-hidden="true">
        <div className="holo-platform-disc">
          <svg viewBox="0 0 320 320" width="100%" height="100%">
            <defs>
              <radialGradient id="holoDiscSurface" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#F5F7FA" stopOpacity="0.34" />
                <stop offset="55%" stopColor="#9AA6B5" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#394452" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="160" cy="160" r="148" fill="url(#holoDiscSurface)" />
            <circle
              cx="160"
              cy="160"
              r="142"
              fill="none"
              stroke="#D6DCE5"
              strokeWidth="2"
              strokeOpacity="0.68"
              strokeDasharray="18 10 6 10"
            />
            <circle
              cx="160"
              cy="160"
              r="112"
              fill="none"
              stroke="#9AA6B5"
              strokeWidth="1.4"
              strokeOpacity="0.55"
              strokeDasharray="8 8"
            />
            <circle
              cx="160"
              cy="160"
              r="74"
              fill="none"
              stroke="#F5F7FA"
              strokeWidth="1.8"
              strokeOpacity="0.78"
            />
            <g stroke="#D6DCE5" strokeWidth="2" strokeOpacity="0.8">
              <line x1="160" y1="8" x2="160" y2="24" />
              <line x1="160" y1="296" x2="160" y2="312" />
              <line x1="8" y1="160" x2="24" y2="160" />
              <line x1="296" y1="160" x2="312" y2="160" />
            </g>
          </svg>
        </div>
      </div>

      {/* Layer 3: True CSS 3D Multi-Plane Metallic Chrome Shield */}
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
              fill="#090C11"
              stroke="#394452"
              strokeWidth="3"
            />
          </svg>

          {/* 3D Main Metallic Silver Armor Body + Scanning Beam (translateZ 0px) */}
          <svg
            viewBox="0 0 280 320"
            className="shield-plane shield-plane-main"
            role="img"
            aria-label="AgentShield metallic silver 3D shield"
          >
            <defs>
              <linearGradient id="shieldRim3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="32%" stopColor="#D6DCE5" />
                <stop offset="68%" stopColor="#657283" />
                <stop offset="100%" stopColor="#F5F7FA" />
              </linearGradient>
              <linearGradient id="armorLeft3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#D6DCE5" />
                <stop offset="38%" stopColor="#7C8899" />
                <stop offset="78%" stopColor="#394452" />
                <stop offset="100%" stopColor="#1D232C" />
              </linearGradient>
              <linearGradient id="armorRight3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8C97A7" />
                <stop offset="45%" stopColor="#434E5E" />
                <stop offset="100%" stopColor="#161B23" />
              </linearGradient>
              <linearGradient id="scanSweepGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="50%" stopColor="#F5F7FA" stopOpacity="0.42" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>
              <clipPath id="shieldArmorClip">
                <path d="M 140 22 L 252 65 V 155 C 252 228 205 279 140 301 C 75 279 28 228 28 155 V 65 Z" />
              </clipPath>
            </defs>

            {/* Polished Silver Outer Rim */}
            <path
              d="M 140 16 L 260 62 V 156 C 260 234 210 288 140 310 C 70 288 20 234 20 156 V 62 Z"
              fill="#10141B"
              stroke="url(#shieldRim3D)"
              strokeWidth="3.8"
              className="shield-outline-illuminate"
            />

            {/* Left & Right 3D Brushed Metallic Facets */}
            <path
              d="M 140 24 L 28 67 V 155 C 28 227 74 277 140 299 Z"
              fill="url(#armorLeft3D)"
            />
            <path
              d="M 140 24 L 252 67 V 155 C 252 227 206 277 140 299 Z"
              fill="url(#armorRight3D)"
            />

            {/* Specular Chrome Center Ridge & Top Bevel Reflection */}
            <line
              x1="140"
              y1="24"
              x2="140"
              y2="299"
              stroke="#F5F7FA"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <path
              d="M 38 71 L 140 31 L 242 71"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.62"
              strokeWidth="1.5"
            />

            {/* Subtle Etched Digital Circuit Traces on Metallic Shield */}
            <g stroke="#F5F7FA" strokeWidth="1.2" strokeOpacity="0.34" fill="none">
              <path d="M 48 102 H 80 L 94 116" />
              <path d="M 44 172 H 74 L 88 158" />
              <path d="M 232 102 H 200 L 186 116" />
              <path d="M 236 172 H 206 L 192 158" />
              <path d="M 94 234 L 114 214 V 194" />
              <path d="M 186 234 L 166 214 V 194" />
              <circle cx="46" cy="102" r="2.3" fill="#F5F7FA" />
              <circle cx="234" cy="102" r="2.3" fill="#D6DCE5" />
              <circle cx="42" cy="172" r="2.3" fill="#D6DCE5" />
              <circle cx="238" cy="172" r="2.3" fill="#9AA6B5" />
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

          {/* 3D Raised Inner Silver-White Crest & Glowing White Core (translateZ +18px) */}
          <svg
            viewBox="0 0 280 320"
            className="shield-plane shield-plane-crest"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="crestSilverBevel3D" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F5F7FA" />
                <stop offset="50%" stopColor="#D6DCE5" />
                <stop offset="100%" stopColor="#7E8A9B" />
              </linearGradient>
              <linearGradient id="crestPlate3D" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#394452" />
                <stop offset="55%" stopColor="#1D242E" />
                <stop offset="100%" stopColor="#10141B" />
              </linearGradient>
              <radialGradient id="coreOrb3D" cx="38%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="55%" stopColor="#E1EFFF" />
                <stop offset="100%" stopColor="#9AA6B5" />
              </radialGradient>
            </defs>

            {/* Inner Silver-White Outer Rim */}
            <path
              d="M 140 74 L 208 100 V 154 C 208 202 178 236 140 251 C 102 236 72 202 72 154 V 100 Z"
              fill="url(#crestPlate3D)"
              stroke="url(#crestSilverBevel3D)"
              strokeWidth="3.2"
            />
            <path
              d="M 80 105 L 140 82 L 200 105"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.72"
              strokeWidth="1.4"
            />

            {/* Core Telemetry Ring */}
            <circle
              cx="140"
              cy="154"
              r="40"
              fill="none"
              stroke="#D6DCE5"
              strokeWidth="1.2"
              strokeDasharray="6 6"
              strokeOpacity="0.65"
            />

            {/* AgentShield Brand Symbol: 4 Cardinal Traces + Soft White Glowing Core */}
            <g stroke="#F5F7FA" strokeWidth="3.4" strokeLinecap="round">
              <line x1="140" y1="108" x2="140" y2="132" />
              <line x1="140" y1="176" x2="140" y2="200" />
              <line x1="94" y1="154" x2="118" y2="154" />
              <line x1="162" y1="154" x2="186" y2="154" />
            </g>

            <circle cx="140" cy="154" r="22" fill="#E1EFFF" fillOpacity="0.24" />
            <circle
              cx="140"
              cy="154"
              r="13"
              fill="url(#coreOrb3D)"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
