import { useState } from "react";
import { Pencil, Check, CalendarClock, Sparkles } from "lucide-react";
import type { Medication } from "../lib/types";
import { setClinicAppointment } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { ChipGroup } from "./ChipGroup";
import { ConfidenceBadge, cardVariant, variantStyles } from "./ConfidenceBadge";
import { DrugCombobox } from "./DrugCombobox";

interface MedicationCardProps {
  med: Medication;
  reviewed: boolean;
  onReviewed: (id: string) => void;
  onPatch: (id: string, patch: Partial<Medication>) => void;
}

export function MedicationCard({ med, reviewed, onReviewed, onPatch }: MedicationCardProps) {
  const { t } = useI18n();
  const variant = cardVariant(med);
  const styles = variantStyles(variant);
  const hasAnyDosing =
    med.frequency_per_day != null || med.timing != null || med.duration_days != null;

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(med.name ?? "");
  const [apptDate, setApptDate] = useState("");
  const [apptTime, setApptTime] = useState("");
  const [apptSaved, setApptSaved] = useState(false);
  // A verified med with NO dosing at all (typically a scanned medicine box): ask whether
  // the patient is taking it now (→ pick times) or just stocking the cabinet (→ no alarms).
  const [boxChoice, setBoxChoice] = useState<null | "taking" | "cabinet">(null);

  const needsAction = (variant === "confirm" || variant === "unreadable") && !reviewed;
  const isBoxLike = !hasAnyDosing && (variant === "verified" || variant === "confirm");

  const frequencyOptions = [1, 2, 3, 4].map((n) => ({
    value: n,
    label: t("chips.perDay", { n }),
  }));
  // Keep in sync with TIMING_KEYS in lib/format.ts and the `timing` enum the extraction
  // prompt emits: a value with no chip here would render as an unselected group, making a
  // med the agent DID read look unreviewed.
  const timingOptions = [
    { value: "morning", label: t("chips.morning") },
    { value: "evening", label: t("chips.evening") },
    { value: "morning_evening", label: t("chips.morningEvening") },
    { value: "with_meals", label: t("chips.withMeals") },
    { value: "before_meals", label: t("chips.beforeMeals") },
    { value: "after_meals", label: t("chips.afterMeals") },
  ];

  function markEdited() {
    if (variant === "confirm" || variant === "unreadable") onReviewed(med.id);
  }

  function saveName() {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== med.name) {
      onPatch(med.id, { name: trimmed });
      markEdited();
    }
  }

  function saveAppointment(date: string, time: string) {
    setApptDate(date);
    setApptTime(time);
    if (date && time) {
      const iso = new Date(`${date}T${time}`).toISOString();
      void setClinicAppointment(med.id, iso);
      setApptSaved(true);
    } else {
      setApptSaved(false);
    }
  }

  return (
    <article
      className={`animate-fade-slide-in rounded-2xl border border-border border-s-4 bg-card p-4 shadow-sm ${styles.border}`}
      aria-label={med.name ?? med.name_raw ?? t("review.unknownMed")}
    >
      <div className="flex items-start justify-between gap-2">
        <ConfidenceBadge variant={variant} />
        {reviewed && variant !== "verified" && variant !== "clinic" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-sm font-bold text-primary-strong">
            <Check className="h-4 w-4" aria-hidden /> {t("review.reviewed")}
          </span>
        )}
      </div>

      {/* Title */}
      <div className="mt-3">
        {variant === "unreadable" && !med.name ? (
          <h3 className="text-xl font-extrabold text-muted-foreground">
            {t("review.unknownMed")}
          </h3>
        ) : editingName ? (
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor={`name-${med.id}`}>
              {t("review.medNameLabel")}
            </label>
            <input
              id={`name-${med.id}`}
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => e.key === "Enter" && saveName()}
              className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-xl font-extrabold text-foreground"
            />
            <button
              type="button"
              onClick={saveName}
              aria-label={t("review.saveName")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"
            >
              <Check className="h-5 w-5" aria-hidden />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-extrabold">
              {med.name}
              {med.strength && (
                <span className="ms-2 text-lg font-bold text-muted-foreground">
                  {med.strength}
                </span>
              )}
            </h3>
            {variant !== "unreadable" && (
              <button
                type="button"
                onClick={() => {
                  setNameDraft(med.name ?? "");
                  setEditingName(true);
                }}
                aria-label={t("review.editName", { name: med.name ?? "" })}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
              >
                <Pencil className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
        )}

        {(med.ingredient || med.atc) && (
          <p className="mt-0.5 text-sm text-muted-foreground">
            {[med.ingredient, med.atc ? `ATC ${med.atc}` : null].filter(Boolean).join(" · ")}
          </p>
        )}
        {med.name_raw && (
          <p className="mt-0.5 text-sm italic text-muted-foreground">
            {t("review.youWrote", { raw: med.name_raw })}
          </p>
        )}
      </div>

      {/* Body */}
      <div className="mt-4 space-y-4">
        {variant === "clinic" ? (
          <div className="rounded-xl bg-clinic-soft p-3">
            {/* The doctor's own written instruction, in the language it was written in —
                it is the EVIDENCE for the appointment flow (e.g. «بالوريد أسبوعياً» = IV
                weekly). dir="auto" so Arabic renders RTL even while the UI is English. */}
            {med.note && (
              <p className="mb-2.5 rounded-lg bg-card px-3 py-2 text-base font-semibold leading-snug">
                <span className="block text-sm font-bold text-muted-foreground">
                  {t("review.doctorNote")}
                </span>
                {/* dir on the NOTE only — putting it on the wrapper made the English
                    label decide the direction, so an all-Arabic instruction rendered LTR. */}
                <span dir="auto" className="block">
                  {med.note}
                </span>
              </p>
            )}
            <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-clinic">
              <CalendarClock className="h-4 w-4" aria-hidden />
              {t("review.appointment")}
            </p>
            <div className="flex gap-2">
              <label className="flex-1 text-sm font-bold text-muted-foreground">
                {t("review.date")}
                <input
                  type="date"
                  value={apptDate}
                  onChange={(e) => saveAppointment(e.target.value, apptTime)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-base font-semibold text-foreground"
                />
              </label>
              <label className="flex-1 text-sm font-bold text-muted-foreground">
                {t("review.time")}
                <input
                  type="time"
                  value={apptTime}
                  onChange={(e) => saveAppointment(apptDate, e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-base font-semibold text-foreground"
                />
              </label>
            </div>
            {apptSaved && (
              <p className="mt-2 flex items-center gap-1 text-sm font-bold text-clinic">
                <Check className="h-4 w-4" aria-hidden /> {t("review.reminderSaved")}
              </p>
            )}
          </div>
        ) : (
          <>
            {variant === "unreadable" && (
              <DrugCombobox
                selected={med.name}
                onSelect={(brand) => {
                  onPatch(med.id, { name: brand, dictionary_matched: true });
                  onReviewed(med.id);
                }}
              />
            )}

            {isBoxLike && boxChoice === null ? (
              <div className="rounded-xl bg-primary-soft p-3">
                <p className="text-base font-bold">{t("review.boxQuestion")}</p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    data-demo="box-taking"
                    onClick={() => setBoxChoice("taking")}
                    className="min-h-[48px] flex-1 rounded-xl bg-primary px-3 text-base font-extrabold text-primary-foreground active:scale-[0.99]"
                  >
                    {t("review.takingNow")}
                  </button>
                  <button
                    type="button"
                    data-demo="box-cabinet"
                    onClick={() => {
                      setBoxChoice("cabinet");
                      onReviewed(med.id);
                    }}
                    className="min-h-[48px] flex-1 rounded-xl border-2 border-primary bg-card px-3 text-base font-extrabold text-primary-strong active:scale-[0.99]"
                  >
                    {t("review.toCabinet")}
                  </button>
                </div>
              </div>
            ) : isBoxLike && boxChoice === "cabinet" ? (
              <p className="flex items-center gap-1.5 rounded-xl bg-primary-soft p-3 text-sm font-bold text-primary-strong">
                <Check className="h-4 w-4 shrink-0" aria-hidden />
                {t("review.inCabinet")}
              </p>
            ) : (
              <>
                <ChipGroup
                  label={t("review.freqLabel")}
                  options={frequencyOptions}
                  selected={med.frequency_per_day}
                  onSelect={(v) => {
                    onPatch(med.id, { frequency_per_day: v });
                    markEdited();
                  }}
                />
                <ChipGroup
                  label={t("review.whenLabel")}
                  options={timingOptions}
                  selected={med.timing}
                  onSelect={(v) => {
                    onPatch(med.id, { timing: v });
                    markEdited();
                  }}
                />
                {/* Duration chips removed 2026-07-16: they were a third decision per card
                    for the least consequential field, and "how many days" is on the paper
                    the pharmacist reads anyway. Defaults to ongoing (duration_days = null);
                    the assistant or the medicine list can change it later. */}
                {!hasAnyDosing && (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
                    {t("review.pharmacistHint")}
                  </p>
                )}
              </>
            )}
          </>
        )}

        {variant === "confirm" && needsAction && (
          <button
            type="button"
            data-demo="confirm-card"
            onClick={() => {
              onPatch(med.id, { status: "confirmed" });
              onReviewed(med.id);
            }}
            className="min-h-[48px] w-full rounded-2xl bg-amber-btn text-base font-extrabold text-amber-btn-fg shadow-sm active:scale-[0.99]"
          >
            {t("review.confirmCard")}
          </button>
        )}
      </div>
    </article>
  );
}
