interface LogoProps {
  size?: number;
  className?: string;
}

/**
 * The Dawa mark (redrawn 2026-07-16): a calendar tile — two binding rings on top, a header
 * band — with a two-tone capsule lying diagonally across the date area and forming a subtle
 * ✓ with its shine line: "your medication days, checked off". The little spark is the agent
 * reading the prescription; it glints every few seconds via .spark-glint (index.css).
 * Inline SVG so it works offline, scales crisply, and inherits nothing.
 */
export function Logo({ size = 36, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Dawa logo"
      className={className}
    >
      <defs>
        <linearGradient id="dawa-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2dd4a0" />
          <stop offset="0.55" stopColor="#0ea77c" />
          <stop offset="1" stopColor="#067a5c" />
        </linearGradient>
        <linearGradient id="dawa-band" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      {/* calendar tile */}
      <rect x="2" y="6" width="60" height="56" rx="15" fill="url(#dawa-tile)" />
      {/* header band */}
      <path d="M17 6 h30 a15 15 0 0 1 15 15 H2 A15 15 0 0 1 17 6 z" fill="url(#dawa-band)" />
      {/* binding rings */}
      <rect x="17" y="1" width="6" height="12" rx="3" fill="#ffffff" opacity="0.95" />
      <rect x="41" y="1" width="6" height="12" rx="3" fill="#ffffff" opacity="0.95" />

      {/* capsule across the date area, tilted like a check stroke */}
      <g transform="rotate(-38 32 40)">
        <rect x="13" y="32.5" width="38" height="15" rx="7.5" fill="#ffffff" />
        <path d="M32 32.5 h11.5 a7.5 7.5 0 0 1 0 15 H32 z" fill="#a7f3d6" />
        <line x1="32" y1="32.5" x2="32" y2="47.5" stroke="#067a5c" strokeWidth="1.6" />
      </g>

      {/* the agent's spark */}
      <g className="spark-glint">
        <path
          d="M49 24.5 l1.6 3.4 3.4 1.6 -3.4 1.6 -1.6 3.4 -1.6 -3.4 -3.4 -1.6 3.4 -1.6 z"
          fill="#ffffff"
          opacity="0.95"
        />
        <circle cx="55" cy="33.5" r="1.5" fill="#ffffff" opacity="0.7" />
      </g>
    </svg>
  );
}
