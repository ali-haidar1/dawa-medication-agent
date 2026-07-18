import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Hospital,
  X,
} from "lucide-react";
import type { Dose } from "../lib/types";
import {
  getAppointmentsRange,
  getDosesRange,
  markDose,
  type ClinicAppointment,
} from "../lib/api";
import { AdherenceRing } from "../components/AdherenceRing";
import { Confetti } from "../components/Confetti";
import { formatTime } from "../lib/format";
import { useToast } from "../components/Toast";
import { useI18n, type Translate } from "../lib/i18n";

// ---- date helpers (all local-time; the schedule is stored in the patient's timezone) ----

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

/** Monday-start week (the common convention on Lebanese calendars). */
function startOfWeek(d: Date): Date {
  const day = startOfDay(d);
  const dow = (day.getDay() + 6) % 7; // Mon=0 … Sun=6
  return addDays(day, -dow);
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/**
 * Cached Intl formatters. The month grid renders 42 cells × 3 localized strings; creating
 * an Intl.DateTimeFormat per call made expanding the calendar visibly stutter on
 * mid-range hardware. One formatter per (locale, options) makes those renders cheap.
 */
const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = dtfCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    dtfCache.set(key, f);
  }
  return f;
}

/**
 * Last fetched month of doses, kept across mounts (the tab bar remounts pages via
 * key={pathname}). Returning to the calendar paints the cached month instantly and
 * refreshes in the background — no skeleton flash on every tab switch.
 */
let dosesCache: { key: string; data: Dose[] } | null = null;
let apptCache: { key: string; data: ClinicAppointment[] } | null = null;

// ---- calendar ----------------------------------------------------------------

type DayDot = "good" | "missed" | "appointment" | "scheduled" | "none";

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function DayCell({
  day,
  selected,
  today,
  dot,
  compact,
  outsideMonth,
  onSelect,
}: {
  day: Date;
  selected: boolean;
  today: boolean;
  dot: DayDot;
  compact: boolean;
  outsideMonth: boolean;
  onSelect: (d: Date) => void;
}) {
  const { locale } = useI18n();
  return (
    <button
      type="button"
      onClick={() => onSelect(day)}
      aria-label={dtf(locale, { weekday: "long", day: "numeric", month: "long" }).format(day)}
      aria-pressed={selected}
      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors duration-200 ${
        compact ? "min-h-[44px] py-0.5" : "min-h-[58px] py-1"
      } ${
        selected
          ? "bg-primary text-primary-foreground"
          : today
            ? "bg-primary-soft text-primary-strong"
            : outsideMonth
              ? "text-muted-foreground/50"
              : "text-foreground hover:bg-primary-soft/50"
      }`}
    >
      {!compact && (
        <span
          className={`text-[11px] font-bold uppercase ${
            selected ? "text-primary-foreground/90" : "text-muted-foreground"
          }`}
        >
          {dtf(locale, { weekday: "short" }).format(day)}
        </span>
      )}
      <span className={`font-extrabold leading-none ${compact ? "text-base" : "text-lg"}`}>
        {dtf(locale, { day: "numeric" }).format(day)}
      </span>
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${compact ? "" : "mt-0.5"} ${
          dot === "good"
            ? selected
              ? "bg-primary-foreground"
              : "bg-primary"
            : dot === "missed"
              ? "bg-destructive"
              : dot === "appointment"
                ? selected
                  ? "bg-primary-foreground"
                  : "bg-clinic"
                : dot === "scheduled"
                  ? selected
                    ? "bg-primary-foreground/60"
                    : "bg-primary/40"
                  : "bg-transparent"
        }`}
      />
    </button>
  );
}

/**
 * Expandable calendar (Ali, 2026-07-16: "a calendar, not a week" + "no scrolling").
 * Collapsed = one week row, so the day's doses stay above the fold. The chevron under it
 * expands a full month grid with the same adherence dots; picking a day collapses back to
 * the day view — the pattern phone calendar apps use for exactly this tension.
 */
function CalendarStrip({
  anchor,
  selected,
  today,
  expanded,
  dots,
  onSelect,
  onShift,
  onToggle,
}: {
  anchor: Date;          // any day inside the visible week/month
  selected: Date;
  today: Date;
  expanded: boolean;
  dots: Map<string, DayDot>;
  onSelect: (d: Date) => void;
  onShift: (dir: -1 | 1) => void;
  onToggle: () => void;
}) {
  const { t, locale } = useI18n();

  const monthLabel = dtf(locale, { month: "long", year: "numeric" }).format(anchor);
  const gridStart = expanded ? startOfWeek(startOfMonth(anchor)) : startOfWeek(anchor);
  const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const weeks = expanded
    ? Math.ceil((startOfDay(lastOfMonth).getTime() + DAY_MS - gridStart.getTime()) / (7 * DAY_MS))
    : 1;
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between px-1">
        <p className="text-base font-extrabold">{monthLabel}</p>
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => onShift(-1)}
            aria-label={t(expanded ? "calendar.prevMonth" : "calendar.prevWeek")}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft rtl:rotate-180"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onShift(1)}
            aria-label={t(expanded ? "calendar.nextMonth" : "calendar.nextWeek")}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-primary-soft rtl:rotate-180"
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-7 gap-1 px-1">
          {Array.from({ length: 7 }, (_, i) => addDays(gridStart, i)).map((d) => (
            <span
              key={dayKey(d)}
              className="text-center text-[11px] font-bold uppercase text-muted-foreground"
            >
              {dtf(locale, { weekday: "short" }).format(d)}
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => (
          <DayCell
            key={dayKey(d)}
            day={d}
            selected={dayKey(d) === dayKey(selected)}
            today={dayKey(d) === dayKey(today)}
            dot={dots.get(dayKey(d)) ?? "none"}
            compact={expanded}
            outsideMonth={expanded && d.getMonth() !== anchor.getMonth()}
            onSelect={onSelect}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-label={t(expanded ? "calendar.collapse" : "calendar.expand")}
        className="mx-auto flex h-7 w-full items-center justify-center rounded-lg text-muted-foreground hover:bg-primary-soft/50"
      >
        <ChevronDown
          className={`h-5 w-5 transition-transform ${expanded ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
    </div>
  );
}

// ---- dose cards -------------------------------------------------------------

function EmptyDay({ t, isToday }: { t: Translate; isToday: boolean }) {
  return (
    <div className="flex flex-col items-center px-6 pt-12 text-center">
      <div className="flex h-24 w-24 items-center justify-center rounded-full bg-primary-soft">
        <Clock className="h-12 w-12 text-primary-strong" aria-hidden />
      </div>
      <h2 className="mt-6 text-xl font-extrabold">
        {isToday ? t("today.emptyTitle") : t("calendar.emptyDay")}
      </h2>
      {isToday && (
        <>
          <p className="mt-2 max-w-xs text-base text-muted-foreground">
            {t("today.emptyBody")}
          </p>
          <ArrowDown className="animate-gentle-bounce mt-10 h-10 w-10 text-primary" aria-hidden />
        </>
      )}
    </div>
  );
}

/**
 * One dose as a single dense row: time · name · action.
 *
 * Deliberately compact (2026-07-16): a full day of a polypharmacy patient is ~10 doses, and
 * the previous stacked cards pushed most of them below the fold — an elderly user had to
 * scroll to find out what they still owe. Text stays ≥16px and every control is a ≥44px
 * target; the density comes from dropping the card chrome, not from shrinking the type.
 */
function DoseRow({
  dose,
  time,
  readOnly,
  onMark,
}: {
  dose: Dose;
  time: string;
  readOnly: boolean;
  onMark: (id: string, status: "taken" | "skipped") => void;
}) {
  const { t } = useI18n();
  const isPast = dose.status === "upcoming" && new Date(dose.scheduled_at) < new Date();
  const missed = dose.status === "missed" || isPast;
  const taken = dose.status === "taken";
  const skipped = dose.status === "skipped";

  return (
    <li
      className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3 py-1.5 transition-colors ${
        taken
          ? "dose-taken-enter border-transparent bg-primary-soft"
          : missed && !readOnly
            ? "border-destructive-soft bg-card"
            : "border-border bg-card"
      }`}
    >
      <span
        className={`w-12 shrink-0 text-sm font-bold tabular-nums ${
          taken ? "text-primary-strong" : "text-muted-foreground"
        }`}
      >
        {time}
      </span>

      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-base font-extrabold ${
            taken ? "text-primary-strong" : skipped ? "text-muted-foreground line-through" : ""
          }`}
        >
          {dose.med_name}
          {dose.strength && (
            <span
              className={`ms-1 text-sm font-bold ${
                taken ? "" : "text-muted-foreground"
              }`}
            >
              {dose.strength}
            </span>
          )}
        </span>
        {missed && !readOnly && !taken && !skipped && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-destructive">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden /> {t("today.missed")}
          </span>
        )}
      </span>

      {taken ? (
        <span className="check-pop flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="h-5 w-5" aria-hidden />
        </span>
      ) : skipped ? (
        <span className="shrink-0 text-xs font-bold text-muted-foreground">
          {t("today.skipped")}
        </span>
      ) : readOnly ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-muted-foreground">
          <Clock className="h-3.5 w-3.5" aria-hidden /> {t("calendar.scheduled")}
        </span>
      ) : (
        <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-demo="take-dose"
            onClick={() => onMark(dose.id, "taken")}
            aria-label={`${t("today.tookIt")} — ${dose.med_name ?? ""}`}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-90"
          >
            <Check className="h-6 w-6" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onMark(dose.id, "skipped")}
            aria-label={`${t("today.skip")} — ${dose.med_name ?? ""}`}
            className="flex h-11 w-9 items-center justify-center rounded-full text-muted-foreground transition-transform active:scale-90"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </span>
      )}
    </li>
  );
}

// ---- the calendar home screen ----------------------------------------------

export function Today() {
  const today = startOfDay(new Date());
  const [selected, setSelected] = useState<Date>(today);
  const [anchor, setAnchor] = useState<Date>(today);
  const [expanded, setExpanded] = useState(false);
  const [doses, setDoses] = useState<Dose[] | null>(null);
  const [appts, setAppts] = useState<ClinicAppointment[]>([]);
  const [error, setError] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const { showToast } = useToast();
  const { t, locale } = useI18n();

  // Always fetch the padded MONTH around the anchor (~44 days ≈ 450 rows worst case), so
  // expanding the grid and hopping weeks inside one month never refetch or show blank dots.
  const fetchStart = startOfWeek(startOfMonth(anchor));
  const fetchEnd = addDays(startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)), 7);
  const fetchKey = `${dayKey(fetchStart)}:${dayKey(fetchEnd)}`;

  useEffect(() => {
    let cancelled = false;
    // Stale-while-revalidate: paint the cached month instantly (no skeleton flash on tab
    // switches), then refresh from the DB in the background.
    setDoses(dosesCache?.key === fetchKey ? dosesCache.data : null);
    setAppts(apptCache?.key === fetchKey ? apptCache.data : []);
    Promise.all([
      getDosesRange(fetchStart.toISOString(), fetchEnd.toISOString()),
      getAppointmentsRange(fetchStart.toISOString(), fetchEnd.toISOString()),
    ])
      .then(([d, a]) => {
        dosesCache = { key: fetchKey, data: d };
        apptCache = { key: fetchKey, data: a };
        if (!cancelled) {
          setDoses(d);
          setAppts(a);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
    // fetchStart/fetchEnd are derived from anchor; fetchKey collapses them to one stable dep
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey]);

  /** Adherence dot per day: any missed -> red · all past doses taken -> green · else none. */
  const dots = useMemo(() => {
    const out = new Map<string, DayDot>();
    if (!doses) return out;
    const now = new Date();
    const byDay = new Map<string, Dose[]>();
    for (const d of doses) {
      const key = dayKey(new Date(d.scheduled_at));
      (byDay.get(key) ?? byDay.set(key, []).get(key)!).push(d);
    }
    for (const [key, ds] of byDay) {
      const missed = ds.some(
        (d) =>
          d.status === "missed" ||
          (d.status === "upcoming" && new Date(d.scheduled_at) < now),
      );
      const anyPast = ds.some((d) => new Date(d.scheduled_at) < now || d.status === "taken");
      // Future days with doses get a muted "scheduled" dot — a freshly-planned course
      // must be VISIBLE on the calendar, not a blank month (2026-07-17 demo finding).
      out.set(key, missed ? "missed" : anyPast ? "good" : "scheduled");
    }
    // Clinic appointments mark their day too (purple) — a missed dose still wins the dot,
    // but an infusion date must never be an empty square (2026-07-18 finding).
    for (const a of appts) {
      const key = dayKey(new Date(a.scheduled_at));
      if (out.get(key) !== "missed") out.set(key, "appointment");
    }
    return out;
  }, [doses, appts]);

  const dayDoses = useMemo(() => {
    if (!doses) return null;
    return doses
      .filter((d) => dayKey(new Date(d.scheduled_at)) === dayKey(selected))
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime());
  }, [doses, selected]);

  /**
   * The list shows only what the patient still owes (Ali's sketch, 2026-07-16): taken and
   * skipped doses leave the list entirely — the ring and the calendar dots already say
   * what's finished, and re-listing it was the noise being complained about.
   */
  const pending = useMemo(
    () => (dayDoses ?? []).filter((d) => d.status !== "taken" && d.status !== "skipped"),
    [dayDoses],
  );

  const pendingGroups = useMemo(() => {
    const byTime = new Map<string, Dose[]>();
    for (const d of pending) {
      const key = formatTime(d.scheduled_at, locale);
      const bucket = byTime.get(key);
      if (bucket) bucket.push(d);
      else byTime.set(key, [d]);
    }
    return Array.from(byTime.entries());
  }, [pending, locale]);

  const dayAppts = useMemo(
    () => appts.filter((a) => dayKey(new Date(a.scheduled_at)) === dayKey(selected)),
    [appts, selected],
  );

  const isToday = dayKey(selected) === dayKey(today);
  const isFuture = selected.getTime() > today.getTime();
  const takenCount = dayDoses?.filter((d) => d.status === "taken").length ?? 0;
  const totalCount = dayDoses?.length ?? 0;
  // "to go" = what's actually still actionable; a skipped dose is decided, not owed.
  const remaining = pending.length;

  function selectDay(d: Date) {
    setSelected(d);
    setAnchor(d);
    // Picking a day in the month grid is an answer, not browsing — close back to the day
    // view so the doses are immediately visible (the no-scroll contract).
    if (expanded) setExpanded(false);
  }

  function shift(dir: -1 | 1) {
    if (expanded) {
      const next = new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1);
      setAnchor(next);
    } else {
      const next = addDays(startOfWeek(anchor), dir * 7);
      setAnchor(next);
      setSelected(next);
    }
  }

  function handleMark(id: string, status: "taken" | "skipped") {
    setDoses((prev) => {
      if (!prev) return prev;
      const next = prev.map((d) =>
        d.id === id
          ? { ...d, status, taken_at: status === "taken" ? new Date().toISOString() : null }
          : d,
      );
      // celebrate only when TODAY's doses are all taken
      const todays = next.filter((d) => dayKey(new Date(d.scheduled_at)) === dayKey(today));
      if (isToday && todays.length > 0 && todays.every((d) => d.status === "taken")) {
        setCelebrate(true);
        setTimeout(() => setCelebrate(false), 4000);
      }
      dosesCache = { key: fetchKey, data: next }; // keep the tab-switch cache in sync
      return next;
    });
    markDose(id, status).catch(() => {
      showToast(t("today.saveError"), "error");
    });
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-lg font-bold">{t("today.loadError")}</p>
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

  return (
    <div className="space-y-3">
      {celebrate && <Confetti />}

      {/* Progress lives at the very top (Ali's sketch, 2026-07-16): it's the one number
          the patient opens the app for, so it reads before the calendar, not after it. */}
      {doses !== null && totalCount > 0 && !isFuture && (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2 shadow-sm">
          <AdherenceRing
            size={56}
            taken={takenCount}
            total={totalCount}
            ariaLabel={t("today.ringLabel", {
              pct: totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0,
              taken: takenCount,
              total: totalCount,
            })}
          />
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold">
              {remaining === 0 ? t("today.allDoneTitle") : t("today.progress")}
            </p>
            <p className="truncate text-sm text-muted-foreground">
              {t("today.ringTaken", { taken: takenCount, total: totalCount })}
              {remaining > 0 &&
                ` · ${
                  remaining === 1 ? t("today.oneToGo") : t("today.manyToGo", { n: remaining })
                }`}
            </p>
          </div>
        </div>
      )}

      <CalendarStrip
        anchor={anchor}
        selected={selected}
        today={today}
        expanded={expanded}
        dots={dots}
        onSelect={selectDay}
        onShift={shift}
        onToggle={() => setExpanded((v) => !v)}
      />

      {!isToday && (
        <p className="text-center text-base font-bold text-muted-foreground">
          {selected.toLocaleDateString(locale, {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </p>
      )}

      {doses === null ? (
        <div className="space-y-3" aria-label={t("today.progress")} role="status">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse-soft h-28 rounded-2xl bg-primary-soft" />
          ))}
        </div>
      ) : totalCount === 0 && dayAppts.length === 0 ? (
        <EmptyDay t={t} isToday={isToday} />
      ) : (
        <>
          {/* Clinic appointments: shown as appointments, never as pill doses. This is the
              visible half of the safety rule — chemo/biologics get a date to show up, not
              alarms to swallow something at home. */}
          {dayAppts.length > 0 && (
            <ul className="space-y-1.5">
              {dayAppts.map((a) => (
                <li
                  key={a.id}
                  className="flex min-h-[52px] items-center gap-2.5 rounded-xl border border-clinic bg-clinic-soft px-3 py-2"
                >
                  <span className="w-12 shrink-0 text-sm font-bold tabular-nums text-clinic">
                    {formatTime(a.scheduled_at, locale)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-extrabold">
                      {a.med_name}
                      {a.strength && (
                        <span className="ms-1 text-sm font-bold text-muted-foreground">
                          {a.strength}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 text-xs font-bold text-clinic">
                      <Hospital className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      {t("today.appointment")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {isFuture && totalCount > 0 && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 py-2.5">
              <Clock className="h-5 w-5 text-muted-foreground" aria-hidden />
              <p className="text-base font-extrabold">
                {t("calendar.scheduledCount", { n: totalCount })}
              </p>
            </div>
          )}

          {/* Done doses simply leave the list (Ali's sketch) — the ring and the calendar
              dots already carry "what's finished"; re-listing it was noise. */}
          {pending.length > 0 && (
            <ul className="space-y-1.5">
              {pendingGroups.map(([time, ds]) =>
                ds.map((d) => (
                  // Every row carries its time (Ali, 2026-07-16) — an elderly reader
                  // shouldn't have to infer a row's time from the row above it.
                  <DoseRow
                    key={d.id}
                    dose={d}
                    time={time}
                    readOnly={isFuture}
                    onMark={handleMark}
                  />
                )),
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
