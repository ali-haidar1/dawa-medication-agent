import { useMemo } from "react";

// Restrained palette (2026-07-17, "medical and professional" pass): brand greens with one
// warm accent — a quiet "well done", not a party. Red/purple carry clinical meaning
// elsewhere in the app (missed doses, clinic drugs) and must not appear as decoration.
const COLORS = [
  "var(--primary)",
  "var(--primary-strong)",
  "var(--amber)",
];

interface Piece {
  left: number;
  delay: number;
  duration: number;
  color: string;
  size: number;
  rotate: number;
}

/** Lightweight CSS confetti burst (no dependencies). Render while celebrating. */
export function Confetti() {
  const pieces = useMemo<Piece[]>(
    () =>
      // 32 pieces, not 60: fewer concurrently-animating elements keeps the celebration
      // smooth on mid-range phones, and reads calmer.
      Array.from({ length: 32 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        duration: 2.0 + Math.random() * 1.2,
        color: COLORS[i % COLORS.length] as string,
        size: 5 + Math.random() * 5,
        rotate: Math.random() * 360,
      })),
    [],
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="animate-confetti absolute top-0 block rounded-sm"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.6,
            backgroundColor: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            transform: `rotate(${p.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}
