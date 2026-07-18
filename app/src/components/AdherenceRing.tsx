import { useEffect, useState } from "react";

interface AdherenceRingProps {
  taken: number;
  total: number;
  ariaLabel: string;
  /** Optional caption inside the ring. Omit on compact rings — there's no room. */
  caption?: string;
  /** Diameter in px (default 112 = the original h-28). */
  size?: number;
}

/** Circular progress ring showing % of a day's doses taken. */
export function AdherenceRing({
  taken,
  total,
  ariaLabel,
  caption,
  size = 112,
}: AdherenceRingProps) {
  const pct = total > 0 ? Math.round((taken / total) * 100) : 0;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;

  // First paint renders the ring empty, then the existing stroke transition sweeps it to
  // the real value — the same animation a later "Took it" tap gets.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const offset = mounted ? circumference * (1 - pct / 100) : circumference;

  const compact = size < 80;

  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--primary-soft)"
          strokeWidth={compact ? 12 : 10}
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={compact ? 12 : 10}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={compact ? "text-sm font-extrabold" : "text-2xl font-extrabold"}>
          {pct}%
        </span>
        {caption && !compact && (
          <span className="text-xs font-semibold text-muted-foreground">{caption}</span>
        )}
      </div>
    </div>
  );
}
