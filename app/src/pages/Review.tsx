import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  FileText,
  Loader2,
  MessageSquareText,
  X,
} from "lucide-react";
import type { Medication, Prescription } from "../lib/types";
import {
  confirmPrescription,
  getMedications,
  getPhotoUrl,
  getPrescription,
  getWarnings,
  updateMedication,
} from "../lib/api";
import { MedicationCard } from "../components/MedicationCard";
import { Logo } from "../components/Logo";
import { cardVariant } from "../components/ConfidenceBadge";
import { useToast } from "../components/Toast";
import { useI18n } from "../lib/i18n";
import type { ProcessingState } from "./Scan";

/**
 * Layout per Ali's sketch (2026-07-16): logo in the top corner, the prescription
 * photo BIG in the body, and the doctor's own written instructions as a
 * "Comments" section.
 *
 * Two states share this screen (2026-07-17):
 *  - pending_review (fresh scan): pipeline warnings banner + sticky
 *    "Confirm & build my schedule" footer. Confirming is what creates doses —
 *    the agent never schedules anything the patient hasn't approved.
 *  - confirmed/archived (from the Meds list): read-only, no banner, no footer.
 */
/** No dosing at all — typically a scanned medicine box; needs the cabinet-or-taking ask. */
function isUnscheduled(m: Medication): boolean {
  return (
    m.setting === "home" &&
    m.frequency_per_day == null &&
    m.timing == null &&
    m.duration_days == null
  );
}

export function Review() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const { t } = useI18n();
  // Router state (fresh scans) is unused — warnings are re-read from the DB so
  // deep links behave identically — but keep the navigation contract for Processing.
  void (location.state as ProcessingState | null);

  const [meds, setMeds] = useState<Medication[] | null>(null);
  const [prescription, setPrescription] = useState<Prescription | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState(false);
  const [settledOpen, setSettledOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    Promise.all([getMedications(id), getPrescription(id), getWarnings(id)])
      .then(([m, p, w]) => {
        if (cancelled) return;
        setMeds(m);
        setPrescription(p);
        setWarnings(w);
        // green (verified) and clinic cards are pre-approved — EXCEPT a verified med
        // with no dosing at all (a scanned medicine box): it still needs the
        // taking-now-or-cabinet decision, so it must not fold away as settled.
        setReviewedIds(
          new Set(
            m
              .filter((med) => {
                const v = cardVariant(med);
                return (v === "verified" && !isUnscheduled(med)) || v === "clinic";
              })
              .map((med) => med.id),
          ),
        );
        return getPhotoUrl(p?.photo_url ?? null).then((url) => {
          if (!cancelled) setPhotoUrl(url);
        });
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  /**
   * Split the list into "the agent needs you" vs "already settled".
   *
   * A 24-med prescription previously rendered 24 identical expanded cards, so the two the
   * agent was UNSURE about looked exactly like the twenty it had verified — the patient had
   * to find the risk themselves. Surfacing only the uncertain ones puts attention where the
   * agent is actually asking for help, which is both far less work and safer.
   */
  const { needsYou, settled } = useMemo(() => {
    const needsYou: Medication[] = [];
    const settled: Medication[] = [];
    for (const m of meds ?? []) {
      const v = cardVariant(m);
      const needs =
        v === "confirm" || v === "unreadable" || (v === "verified" && isUnscheduled(m));
      (needs ? needsYou : settled).push(m);
    }
    return { needsYou, settled };
  }, [meds]);

  // The doctor's own written instructions, as the vision stage read them.
  const comments = useMemo(
    () => (meds ?? []).filter((m) => m.note),
    [meds],
  );

  function handleReviewed(medId: string) {
    setReviewedIds((prev) => {
      if (prev.has(medId)) return prev;
      const next = new Set(prev);
      next.add(medId);
      return next;
    });
  }

  function handlePatch(medId: string, patch: Partial<Medication>) {
    setMeds((prev) =>
      prev ? prev.map((m) => (m.id === medId ? { ...m, ...patch } : m)) : prev,
    );
    updateMedication(medId, patch).catch(() => {
      showToast(t("review.saveError"), "error");
    });
  }

  // Fresh scans get the warnings banner + confirm footer; anything already
  // confirmed renders read-only (the Meds-list "see the prescription" path).
  const pendingReview = prescription?.status === "pending_review";
  const toReview = needsYou.filter((m) => !reviewedIds.has(m.id)).length;

  async function handleConfirm() {
    if (!id || confirming) return;
    setConfirming(true);
    try {
      // Server-side RPC: doses only for home meds with a frequency, never
      // back-dated. An unresolved red simply gets no schedule — it is added
      // as written, marked unverified, and waits for the pharmacist.
      const { dosesCreated } = await confirmPrescription(id);
      // "0 doses added" read as a failure when it is the SAFETY FEATURE working
      // (clinic drugs get appointments, cabinet meds get no alarms) — say which.
      showToast(
        dosesCreated > 0
          ? t("review.successToast", { n: dosesCreated })
          : (meds ?? []).some((m) => m.setting === "clinic")
            ? t("review.clinicToast")
            : t("review.cabinetToast"),
      );
      navigate("/");
    } catch {
      showToast(t("review.confirmError"), "error");
      setConfirming(false);
    }
  }

  if (loadError) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6">
        <div className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" aria-hidden />
          <p className="mt-3 text-lg font-bold">{t("review.loadError")}</p>
          <button
            type="button"
            onClick={() => navigate("/scan")}
            className="mt-5 min-h-[52px] w-full rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground"
          >
            {t("common.tryAgain")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-demo-review className="mx-auto flex min-h-dvh max-w-md flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-background px-4 pb-3 pt-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            data-demo="review-back"
            onClick={() => navigate("/")}
            aria-label={t("review.back")}
            className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft rtl:rotate-180"
          >
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold leading-tight">{t("review.title")}</h1>
            {prescription?.doctor_specialty && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {prescription.doctor_specialty}
                {prescription.prescription_date ? ` · ${prescription.prescription_date}` : ""}
              </p>
            )}
          </div>
          <Logo size={44} className="shrink-0" />
        </div>
      </header>

      <main className="flex-1 space-y-4 px-4 pb-10 pt-4">
        {meds === null ? (
          <div className="space-y-3" role="status" aria-label={t("title.meds")}>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="animate-pulse-soft h-44 rounded-2xl bg-primary-soft" />
            ))}
          </div>
        ) : (
          <>
            {pendingReview && warnings.length > 0 && (
              <section
                data-demo-warnings
                aria-label={t("review.warningsTitle")}
                className="rounded-2xl border border-amber bg-amber-soft p-4 shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-strong" aria-hidden />
                  <h2 className="text-base font-extrabold text-amber-strong">
                    {t("review.warningsTitle")}
                  </h2>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {warnings.map((w) => (
                    <li key={w} className="text-sm font-semibold leading-snug">
                      {w}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {needsYou.length > 0 && (
              <>
                <h2 className="pt-1 text-lg font-extrabold">
                  {t("review.needsYou", { n: needsYou.length })}
                </h2>
                {needsYou.map((m) => (
                  <MedicationCard
                    key={m.id}
                    med={m}
                    reviewed={reviewedIds.has(m.id)}
                    onReviewed={handleReviewed}
                    onPatch={handlePatch}
                  />
                ))}
              </>
            )}

            {settled.length > 0 && (
              <>
                <button
                  type="button"
                  data-demo="settled-toggle"
                  onClick={() => setSettledOpen((v) => !v)}
                  aria-expanded={settledOpen}
                  className="flex min-h-[60px] w-full items-center gap-3 rounded-xl bg-primary-soft px-4 text-start"
                >
                  <CheckCircle2 className="h-7 w-7 shrink-0 text-primary-strong" aria-hidden />
                  <span className="flex-1 text-base font-extrabold text-primary-strong">
                    {t("review.settledCount", { n: settled.length })}
                  </span>
                  <ChevronDown
                    className={`h-6 w-6 shrink-0 text-primary-strong transition-transform ${
                      settledOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden
                  />
                </button>
                {settledOpen &&
                  settled.map((m) => (
                    <MedicationCard
                      key={m.id}
                      med={m}
                      reviewed={reviewedIds.has(m.id)}
                      onReviewed={handleReviewed}
                      onPatch={handlePatch}
                    />
                  ))}
              </>
            )}

            {/* The prescription itself, big — tap to zoom */}
            {photoUrl ? (
              <button
                type="button"
                onClick={() => setPhotoOpen(true)}
                aria-label={t("review.photoView")}
                className="block w-full overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
              >
                <img
                  src={photoUrl}
                  alt={t("review.photoAlt")}
                  className="max-h-[420px] w-full object-contain"
                />
              </button>
            ) : (
              <div className="flex min-h-[120px] w-full items-center justify-center rounded-2xl border border-border bg-primary-soft">
                <FileText className="h-8 w-8 text-primary-strong" aria-hidden />
              </div>
            )}

            {comments.length > 0 && (
              <section
                aria-label={t("review.comments")}
                className="rounded-2xl border border-border bg-card p-4 shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <MessageSquareText className="h-5 w-5 shrink-0 text-primary-strong" aria-hidden />
                  <h2 className="text-lg font-extrabold">{t("review.comments")}</h2>
                </div>
                <ul className="mt-2 space-y-2">
                  {comments.map((m) => (
                    <li key={m.id} className="text-base">
                      <span className="font-bold">{m.name ?? m.name_raw}</span>
                      <span className="text-muted-foreground"> — {m.note}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>

      {pendingReview && meds !== null && (
        <footer className="sticky bottom-0 z-30 border-t border-border bg-background px-4 pb-5 pt-3">
          <p className="mb-2 text-xs leading-snug text-muted-foreground">
            {t("review.safety")}
          </p>
          <button
            type="button"
            data-demo="confirm-schedule"
            onClick={handleConfirm}
            disabled={confirming}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground shadow-md active:scale-[0.99] disabled:opacity-70"
          >
            {confirming ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                {t("review.building")}
              </>
            ) : (
              <>
                {t("review.confirmBuild")}
                {toReview > 0 ? t("review.toReviewSuffix", { n: toReview }) : ""}
              </>
            )}
          </button>
        </footer>
      )}

      {photoOpen && photoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("review.photoAlt")}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPhotoOpen(false)}
        >
          <button
            type="button"
            aria-label={t("review.photoClose")}
            onClick={() => setPhotoOpen(false)}
            className="absolute end-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-white"
          >
            <X className="h-6 w-6" aria-hidden />
          </button>
          <img
            src={photoUrl}
            alt={t("review.photoAlt")}
            className="max-h-full max-w-full rounded-2xl"
          />
        </div>
      )}
    </div>
  );
}
