import { BadgeCheck, HelpCircle, AlertTriangle, Building2 } from "lucide-react";
import type { Medication } from "../lib/types";
import { useI18n, type TKey } from "../lib/i18n";

export type CardVariant = "verified" | "confirm" | "unreadable" | "clinic";

export function cardVariant(med: Medication): CardVariant {
  if (med.setting === "clinic") return "clinic";
  if (med.confidence === "low") return "unreadable";
  if (med.confidence === "medium") return "confirm";
  return "verified";
}

const STYLES: Record<CardVariant, { border: string; badgeBg: string; badgeText: string }> = {
  verified: {
    border: "border-s-primary",
    badgeBg: "bg-primary-soft",
    badgeText: "text-primary-strong",
  },
  confirm: {
    border: "border-s-amber",
    badgeBg: "bg-amber-soft",
    badgeText: "text-amber-strong",
  },
  unreadable: {
    border: "border-s-destructive",
    badgeBg: "bg-destructive-soft",
    badgeText: "text-destructive",
  },
  clinic: {
    border: "border-s-clinic",
    badgeBg: "bg-clinic-soft",
    badgeText: "text-clinic",
  },
};

const BADGE_ICONS: Record<CardVariant, typeof BadgeCheck> = {
  verified: BadgeCheck,
  confirm: HelpCircle,
  unreadable: AlertTriangle,
  clinic: Building2,
};

const BADGE_KEYS: Record<CardVariant, TKey> = {
  verified: "badge.verified",
  confirm: "badge.confirm",
  unreadable: "badge.unreadable",
  clinic: "badge.clinic",
};

export function variantStyles(variant: CardVariant) {
  return STYLES[variant];
}

export function ConfidenceBadge({ variant }: { variant: CardVariant }) {
  const { t } = useI18n();
  const s = STYLES[variant];
  const Icon = BADGE_ICONS[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${s.badgeBg} ${s.badgeText}`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {t(BADGE_KEYS[variant])}
    </span>
  );
}
