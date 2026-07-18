import type { Medication } from "./types";
import type { Translate } from "./i18n";

// Must cover every `timing` value the extraction prompt can emit (see the schema in
// supabase/functions/extract-prescription/index.ts) — an unmapped value falls through to
// the raw enum, which is how "before_meals" reached the Meds screen.
const TIMING_KEYS = {
  morning: "chips.morning",
  evening: "chips.evening",
  morning_evening: "chips.morningEvening",
  with_meals: "chips.withMeals",
  before_meals: "chips.beforeMeals",
  after_meals: "chips.afterMeals",
} as const;

export function timingLabel(t: Translate, timing: string | null): string | null {
  if (!timing) return null;
  const key = TIMING_KEYS[timing as keyof typeof TIMING_KEYS];
  return key ? t(key) : timing;
}

export function durationLabel(t: Translate, days: number | null): string {
  if (days == null) return t("chips.ongoing");
  return t("chips.days", { n: days });
}

// How many slots each timing word implies (mirrors dose_slots in SQL). When the
// prescribed frequency disagrees, the schedule falls back to an even spread — so the
// timing word would be a lie in the summary ("4× daily · Morning + evening") and is
// dropped (2026-07-18, spotted on the PANADOL every-4-hours row).
const TIMING_SLOT_COUNT: Record<string, number> = {
  morning: 1,
  evening: 1,
  morning_evening: 2,
  with_meals: 3,
  before_meals: 3,
  after_meals: 3,
};

export function dosingSummary(t: Translate, med: Medication): string {
  if (med.setting === "clinic") return t("meds.clinic");
  const parts: string[] = [];
  if (med.frequency_per_day != null) {
    parts.push(t("meds.timesDaily", { n: med.frequency_per_day }));
  }
  const timingAgrees =
    med.frequency_per_day == null ||
    med.timing == null ||
    TIMING_SLOT_COUNT[med.timing] === med.frequency_per_day;
  const timing = timingAgrees ? timingLabel(t, med.timing) : null;
  if (timing) parts.push(timing);
  if (med.frequency_per_day != null || med.timing != null) {
    parts.push(durationLabel(t, med.duration_days));
  }
  return parts.length > 0 ? parts.join(" · ") : t("meds.notSet");
}

export function formatTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Returns null when the date can't be parsed — caller shows its own fallback. */
export function formatDate(iso: string | null, locale: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
