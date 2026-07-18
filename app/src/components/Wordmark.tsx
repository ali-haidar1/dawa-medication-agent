import { useI18n } from "../lib/i18n";
import wordmarkLight from "../assets/wordmark-light.png";
import wordmarkDark from "../assets/wordmark-dark.png";

interface WordmarkProps {
  className?: string;
}

/**
 * The Dawa wordmark — Ali's own design (2026-07-16): script "da…a" with دَوَا
 * as the w, the Arabic word for medicine hiding inside the English name.
 * Source raster: assets/brand/wordmark-ali-original.png (210×82 after crop);
 * the two PNGs here are white→alpha cuts, the dark one with the navy remapped
 * to near-white (rebuild recipe in the git history of this file / memory).
 * Raster, so it does NOT recolor with currentColor — theme switching is done
 * with the .dark class here. dir=ltr keeps it intact in the Arabic UI.
 */
export function Wordmark({ className }: WordmarkProps) {
  const { t } = useI18n();
  return (
    <span
      role="img"
      aria-label={t("appName")}
      dir="ltr"
      className={`inline-flex items-center rounded-[0.5em] border-[0.14em] border-primary-strong bg-card px-[0.4em] py-[0.22em] leading-none shadow-sm ${className ?? ""}`}
    >
      <img
        src={wordmarkLight}
        alt=""
        draggable={false}
        className="inline h-[1.6em] w-auto align-[-0.4em] dark:hidden"
      />
      <img
        src={wordmarkDark}
        alt=""
        draggable={false}
        className="hidden h-[1.6em] w-auto align-[-0.4em] dark:inline"
      />
    </span>
  );
}
