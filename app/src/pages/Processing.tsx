import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { FileText, Pill, Database, Check, Loader2, AlertTriangle } from "lucide-react";
import { useI18n, type TKey } from "../lib/i18n";
import { Logo } from "../components/Logo";
import { Wordmark } from "../components/Wordmark";
import type { ProcessingState } from "./Scan";

const STEPS: { key: TKey; icon: typeof FileText }[] = [
  { key: "processing.step1", icon: FileText },
  { key: "processing.step2", icon: Pill },
  { key: "processing.step3", icon: Database },
];

const STEP_MS = 1300;

export function Processing() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useI18n();
  const state = (location.state ?? {}) as ProcessingState;
  const failed = Boolean(state.error) || !state.extraction;
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (failed) return;
    if (step < STEPS.length) {
      const timer = setTimeout(() => setStep((s) => s + 1), STEP_MS);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      navigate(`/review/${id}`, { replace: true, state });
    }, 500);
    return () => clearTimeout(timer);
  }, [step, failed, id, navigate, state]);

  if (failed) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <div className="w-full rounded-3xl border border-border bg-card p-8 shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive-soft">
            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
          </div>
          <h1 className="mt-4 text-xl font-extrabold">{t("processing.errorTitle")}</h1>
          <p className="mt-2 text-base text-muted-foreground">
            {state.error ?? t("processing.errorFallback")}
          </p>
          <button
            type="button"
            onClick={() => navigate("/scan", { replace: true })}
            className="mt-6 min-h-[52px] w-full rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground"
          >
            {t("common.tryAgain")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6">
      <Logo size={56} />
      <p className="mt-3 text-xl">
        <Wordmark />
      </p>
      <h1 className="mt-1 text-2xl font-extrabold">{t("processing.title")}</h1>

      <ol className="mt-10 w-full space-y-5" aria-label={t("processing.title")}>
        {STEPS.map((s, i) => {
          const done = i < step;
          const active = i === step;
          const Icon = s.icon;
          return (
            <li
              key={s.key}
              className={`flex items-center gap-4 rounded-2xl border p-4 transition-all ${
                done
                  ? "border-primary bg-primary-soft"
                  : active
                    ? "border-primary bg-card shadow-md"
                    : "border-border bg-card opacity-50"
              }`}
              aria-current={active ? "step" : undefined}
            >
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                  done
                    ? "bg-primary text-primary-foreground"
                    : "bg-primary-soft text-primary-strong"
                }`}
              >
                {done ? (
                  <Check className="h-6 w-6" aria-hidden />
                ) : active ? (
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                ) : (
                  <Icon className="h-6 w-6" aria-hidden />
                )}
              </span>
              <span className="text-lg font-bold">{t(s.key)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
