import { useEffect, useState } from "react";
import { Archive, Check, CircleHelp, FileText, History, Hospital, Pill } from "lucide-react";
import { Link } from "react-router-dom";
import type { Medication } from "../lib/types";
import {
  getActiveMedications,
  getMedicationHistory,
  type HistoryMedication,
} from "../lib/api";
import { cardVariant } from "../components/ConfidenceBadge";
import { dosingSummary } from "../lib/format";
import { useI18n } from "../lib/i18n";

/**
 * "My medicines" — one quiet row per medicine.
 *
 * Each row links to the prescription it came from (Ali, 2026-07-16) — that's where the
 * photo, the doctor and the verification detail live. The separate "Past prescriptions"
 * list was dropped for the same reason: the prescription is reachable from the medicine,
 * which is how a patient actually thinks ("where did this pill come from?").
 */
// Kept across mounts (tab switches remount pages): paint the last list instantly,
// refresh in the background — no skeleton flash every time the tab opens.
let medsCache: Medication[] | null = null;
let historyCache: HistoryMedication[] = [];

export function Meds() {
  const [meds, setMeds] = useState<Medication[] | null>(medsCache);
  const [history, setHistory] = useState<HistoryMedication[]>(historyCache);
  const [error, setError] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;
    Promise.all([getActiveMedications(), getMedicationHistory()])
      .then(([m, h]) => {
        medsCache = m;
        historyCache = h;
        if (!cancelled) {
          setMeds(m);
          setHistory(h);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-lg font-bold">{t("meds.loadError")}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 min-h-[48px] rounded-2xl bg-primary px-6 text-base font-extrabold text-primary-foreground"
        >
          {t("common.tryAgain")}
        </button>
      </div>
    );
  }

  if (meds === null) {
    return (
      <div className="space-y-3" role="status" aria-label={t("title.meds")}>
        {[1, 2, 3].map((i) => (
          <div key={i} className="animate-pulse-soft h-24 rounded-2xl bg-primary-soft" />
        ))}
      </div>
    );
  }

  if (meds.length === 0 && history.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 pt-16 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-primary-soft">
          <Pill className="h-12 w-12 text-primary-strong" aria-hidden />
        </div>
        <h2 className="mt-6 text-xl font-extrabold">{t("meds.emptyTitle")}</h2>
        <p className="mt-2 max-w-xs text-base text-muted-foreground">{t("meds.emptyBody")}</p>
      </div>
    );
  }

  // A confirmed home med with no schedule at all lives in the CABINET (scanned boxes
  // saved "for later") — it must not sit among scheduled meds looking half-configured.
  const inCabinet = (m: Medication) =>
    m.setting === "home" && m.frequency_per_day == null && m.timing == null;
  const scheduled = meds.filter((m) => !inCabinet(m));
  const cabinet = meds.filter(inCabinet);

  return (
    <div className="space-y-5">
    {scheduled.length > 0 && (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {scheduled.map((m) => {
        const variant = cardVariant(m);
        return (
          <li key={m.id} className="flex min-h-[56px] items-center gap-2 px-3 py-2.5">
            <span
              aria-label={t(`badge.${variant}`)}
              title={t(`badge.${variant}`)}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                variant === "clinic"
                  ? "bg-clinic-soft text-clinic"
                  : variant === "verified"
                    ? "bg-primary-soft text-primary-strong"
                    : "bg-amber-soft text-amber-strong"
              }`}
            >
              {variant === "clinic" ? (
                <Hospital className="h-4 w-4" aria-hidden />
              ) : variant === "verified" ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <CircleHelp className="h-4 w-4" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-extrabold">
                {m.name ?? m.name_raw ?? t("review.unknownMed")}
                {m.strength && (
                  <span className="ms-1.5 text-sm font-semibold text-muted-foreground">
                    {m.strength}
                  </span>
                )}
              </p>
              <p className="truncate text-sm text-muted-foreground">{dosingSummary(t, m)}</p>
            </div>
            <Link
              to={`/review/${m.prescription_id}`}
              aria-label={t("meds.viewPrescription")}
              title={t("meds.viewPrescription")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
            >
              <FileText className="h-5 w-5" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
    )}

    {/* The medicine cabinet: verified, owned, deliberately unscheduled. One tap into the
        review (or a sentence to the advisor) turns a cabinet med into a schedule. */}
    {cabinet.length > 0 && (
      <section aria-label={t("meds.cabinetTitle")}>
        <h2 className="mb-2 flex items-center gap-1.5 px-1 text-base font-extrabold text-muted-foreground">
          <Archive className="h-4 w-4" aria-hidden />
          {t("meds.cabinetTitle")}
        </h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {cabinet.map((m) => (
            <li key={m.id} className="flex min-h-[52px] items-center gap-2 px-3 py-2">
              <span
                aria-hidden
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-strong"
              >
                <Archive className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-extrabold">
                  {m.name ?? m.name_raw ?? t("review.unknownMed")}
                  {m.strength && (
                    <span className="ms-1.5 text-sm font-semibold text-muted-foreground">
                      {m.strength}
                    </span>
                  )}
                </p>
                <p className="truncate text-sm text-muted-foreground">{t("meds.inCabinet")}</p>
              </div>
              <Link
                to={`/review/${m.prescription_id}`}
                aria-label={t("meds.viewPrescription")}
                title={t("meds.viewPrescription")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
              >
                <FileText className="h-5 w-5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    )}

    {/* Finished courses stay — the patient's medication record, with the original
        prescription one tap away. Rows without a real prescription behind them
        (no photo, no doctor) simply have nothing to open, so no link is offered. */}
    {history.length > 0 && (
      <section aria-label={t("meds.historyTitle")}>
        <h2 className="mb-2 flex items-center gap-1.5 px-1 text-base font-extrabold text-muted-foreground">
          <History className="h-4 w-4" aria-hidden />
          {t("meds.historyTitle")}
        </h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {history.map((m) => (
            <li key={m.id} className="flex min-h-[52px] items-center gap-2 px-3 py-2">
              <span
                aria-hidden
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-muted-foreground"
              >
                <Check className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold text-muted-foreground">
                  {m.name ?? m.name_raw ?? t("review.unknownMed")}
                  {m.strength && (
                    <span className="ms-1.5 text-sm font-semibold">{m.strength}</span>
                  )}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {t("meds.courseDone")}
                </p>
              </div>
              {m.has_prescription_details && (
                <Link
                  to={`/review/${m.prescription_id}`}
                  data-demo="history-rx"
                  aria-label={t("meds.viewPrescription")}
                  title={t("meds.viewPrescription")}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
                >
                  <FileText className="h-5 w-5" aria-hidden />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
    )}
    </div>
  );
}
