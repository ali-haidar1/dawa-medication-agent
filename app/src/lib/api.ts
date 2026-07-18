// Dawa data API — the ONLY module the UI imports for data.
//
// Wired to Ali's Supabase project (2026-07-15). The UI still makes NO direct network
// calls: everything goes through this module and the signatures are unchanged from the
// mock era, so no screen needed edits.
//
// Pipeline: photo -> storage -> `extract-prescription` edge function (Gemini vision ->
// match_drug_brand/match_drug_molecule RPCs -> safety gates -> duplicate therapy) ->
// medications rows -> ExtractionResult.

import { PHOTO_BUCKET, supabase } from "./supabase";
import type { Dose, ExtractionResult, Medication, Prescription } from "./types";

// ---- helpers ---------------------------------------------------------------

/** Columns of `medications` that the UI is allowed to write back. */
const MED_WRITABLE = [
  "name", "name_raw", "strength", "form", "route", "setting", "frequency_per_day",
  "timing", "duration_days", "confidence", "dictionary_matched", "atc", "ingredient",
  "molecule", "status", "note", "clinic_appointment_at",
] as const;

function pickWritable(patch: Partial<Medication>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if ((MED_WRITABLE as readonly string[]).includes(k)) out[k] = v;
  }
  return out;
}

function fail(context: string, error: { message: string } | null): void {
  if (error) throw new Error(`${context}: ${error.message}`);
}

// ---- API ------------------------------------------------------------------

/** Upload a prescription photo and run AI extraction + drug matching. */
export async function uploadAndExtract(file: File): Promise<ExtractionResult> {
  const ext = file.name.toLowerCase().endsWith(".png") ? "png" : "jpg";
  const imagePath = `scans/${crypto.randomUUID()}.${ext}`;

  const up = await supabase.storage.from(PHOTO_BUCKET).upload(imagePath, file, {
    contentType: file.type || (ext === "png" ? "image/png" : "image/jpeg"),
    upsert: false,
  });
  fail("Uploading the photo failed", up.error);

  const ins = await supabase
    .from("prescriptions")
    .insert({ photo_url: imagePath, status: "pending_review" })
    .select("id")
    .single();
  fail("Creating the prescription failed", ins.error);

  const prescriptionId = (ins.data as { id: string }).id;

  const { data, error } = await supabase.functions.invoke("extract-prescription", {
    body: { prescription_id: prescriptionId, image_path: imagePath },
  });
  if (error) {
    // The function surfaces a JSON {error} body; supabase-js hides it behind a generic
    // FunctionsHttpError, so dig it out — "Gemini 503: high demand" is far more
    // actionable to the user (and to us) than "Edge Function returned a non-2xx".
    let detail = error.message;
    const res = (error as { context?: Response }).context;
    if (res && typeof res.json === "function") {
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) detail = body.error;
      } catch { /* keep the generic message */ }
    }
    throw new Error(detail);
  }

  return data as ExtractionResult;
}

/** A displayable URL for a stored prescription photo. */
export async function getPhotoUrl(photoPath: string | null): Promise<string | null> {
  if (!photoPath) return null;
  const { data, error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(photoPath, 60 * 60);
  if (error) return null;   // a missing photo must never break the screen
  return data.signedUrl;
}

export async function getPrescription(id: string): Promise<Prescription | null> {
  const { data, error } = await supabase
    .from("prescriptions")
    .select("id, created_at, photo_url, doctor_name, doctor_specialty, prescription_date, status")
    .eq("id", id)
    .maybeSingle();
  fail("Loading the prescription failed", error);
  return (data as Prescription | null) ?? null;
}

export async function getMedications(prescriptionId: string): Promise<Medication[]> {
  const { data, error } = await supabase
    .from("medications")
    .select("*")
    .eq("prescription_id", prescriptionId)
    .order("created_at", { ascending: true });
  fail("Loading medications failed", error);
  return (data ?? []) as Medication[];
}

/** Search the drug dictionary by brand name (for the manual-entry combobox on red cards). */
export async function searchDrugs(
  query: string,
): Promise<{ brand_name: string; strengths: string | null }[]> {
  const q = query.trim();
  if (!q) return [];
  const { data, error } = await supabase
    .from("drug_dictionary")
    .select("brand_name, strengths")
    .ilike("match_name", `%${q.toUpperCase()}%`)
    .order("brand_name")
    .limit(10);
  fail("Drug search failed", error);
  return (data ?? []) as { brand_name: string; strengths: string | null }[];
}

/** Persist edits + confirmations for a medication (dosing chips, manual name pick, etc.). */
export async function updateMedication(id: string, patch: Partial<Medication>): Promise<void> {
  const { error } = await supabase.from("medications").update(pickWritable(patch)).eq("id", id);
  fail("Saving the medication failed", error);

  // A dosing change on a confirmed med must reshape the FUTURE schedule, or the advisor's
  // "moved to the evening" would be words only. Server-side RPC; no-op for pending/clinic
  // meds; past doses are never touched.
  if (patch.timing !== undefined || patch.frequency_per_day !== undefined) {
    const { error: rebuildErr } = await supabase.rpc("rebuild_medication_doses", { p_med_id: id });
    fail("Updating the schedule failed", rebuildErr);
  }
}

/**
 * Confirm the whole prescription: mark meds confirmed and build the dose schedule.
 * Runs server-side (`confirm_prescription` RPC) so it's atomic and so the SAFETY
 * INVARIANT holds in one place: clinic meds never get daily doses.
 */
export async function confirmPrescription(prescriptionId: string): Promise<{ dosesCreated: number }> {
  const { data, error } = await supabase.rpc("confirm_prescription", { p_id: prescriptionId });
  fail("Confirming the prescription failed", error);
  return { dosesCreated: (data as number) ?? 0 };
}

interface DoseRow {
  id: string;
  medication_id: string;
  scheduled_at: string;
  status: Dose["status"];
  taken_at: string | null;
  medications: { name: string | null; name_raw: string | null; strength: string | null } | null;
}

/** Doses in [from, to) — one week-sized fetch powers the calendar strip dots + day list. */
export async function getDosesRange(fromISO: string, toISO: string): Promise<Dose[]> {
  const { data, error } = await supabase
    .from("doses")
    .select("id, medication_id, scheduled_at, status, taken_at, medications(name, name_raw, strength)")
    .gte("scheduled_at", fromISO)
    .lt("scheduled_at", toISO)
    .order("scheduled_at", { ascending: true });
  fail("Loading doses failed", error);

  return ((data ?? []) as unknown as DoseRow[]).map((d) => ({
    id: d.id,
    medication_id: d.medication_id,
    scheduled_at: d.scheduled_at,
    status: d.status,
    taken_at: d.taken_at,
    med_name: d.medications?.name ?? d.medications?.name_raw ?? undefined,
    strength: d.medications?.strength ?? null,
  }));
}

/** Today's doses (kept for callers that only care about today). */
export async function getTodayDoses(): Promise<Dose[]> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return getDosesRange(start.toISOString(), end.toISOString());
}

export async function markDose(doseId: string, status: "taken" | "skipped"): Promise<void> {
  const { error } = await supabase
    .from("doses")
    .update({ status, taken_at: status === "taken" ? new Date().toISOString() : null })
    .eq("id", doseId);
  fail("Saving the dose failed", error);
}

/** Active medications list (Meds screen). Archived prescriptions are history, not active. */
export async function getActiveMedications(): Promise<Medication[]> {
  const { data, error } = await supabase
    .from("medications")
    .select("*, prescriptions!inner(status)")
    .eq("status", "confirmed")
    .neq("prescriptions.status", "archived")
    .order("created_at", { ascending: false });
  fail("Loading medications failed", error);
  return ((data ?? []) as (Medication & { prescriptions: unknown })[]).map(
    ({ prescriptions: _p, ...m }) => m as Medication,
  );
}

/** A finished course in the History section. */
export interface HistoryMedication extends Medication {
  /** True when the original prescription still carries something to show (photo or
   *  doctor) — only those rows are tappable in the History list. */
  has_prescription_details: boolean;
}

/**
 * Finished courses = confirmed meds of ARCHIVED prescriptions. Dawa keeps them so the
 * patient's medication history — and the original prescriptions — stay reachable.
 */
export async function getMedicationHistory(): Promise<HistoryMedication[]> {
  const { data, error } = await supabase
    .from("medications")
    .select("*, prescriptions!inner(status, photo_url, doctor_specialty)")
    .eq("status", "confirmed")
    .eq("prescriptions.status", "archived")
    .order("created_at", { ascending: false });
  fail("Loading medication history failed", error);
  type Row = Medication & {
    prescriptions: { photo_url: string | null; doctor_specialty: string | null };
  };
  return ((data ?? []) as Row[]).map(({ prescriptions: p, ...m }) => ({
    ...(m as Medication),
    has_prescription_details: Boolean(p?.photo_url || p?.doctor_specialty),
  }));
}

/** Prescription history (History screen). */
export async function getHistory(): Promise<Prescription[]> {
  const { data, error } = await supabase
    .from("prescriptions")
    .select("id, created_at, photo_url, doctor_name, doctor_specialty, prescription_date, status, medications(count)")
    .order("created_at", { ascending: false });
  fail("Loading history failed", error);

  type HistoryRow = Omit<Prescription, "medication_count"> & { medications: { count: number }[] };
  return ((data ?? []) as unknown as HistoryRow[]).map(({ medications, ...rx }) => ({
    ...rx,
    medication_count: medications?.[0]?.count ?? 0,
  }));
}

/** Warnings stored by the extraction (duplicate therapy, strength mismatch). */
export async function getWarnings(prescriptionId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("prescriptions")
    .select("warnings")
    .eq("id", prescriptionId)
    .maybeSingle();
  fail("Loading warnings failed", error);
  return ((data as { warnings: string[] } | null)?.warnings ?? []);
}

/**
 * Clinic appointments in [from, to) — the calendar's OTHER kind of entry.
 *
 * Clinic meds deliberately get no daily doses (safety invariant), but the appointment the
 * patient sets is still a reminder they must see. It was written to
 * `medications.clinic_appointment_at` and read back by nothing, so an infusion date
 * vanished the moment it was saved (found 2026-07-18).
 */
export interface ClinicAppointment {
  id: string;
  medication_id: string;
  scheduled_at: string;
  med_name: string | null;
  strength: string | null;
  note: string | null;
}

export async function getAppointmentsRange(
  fromISO: string,
  toISO: string,
): Promise<ClinicAppointment[]> {
  const { data, error } = await supabase
    .from("medications")
    .select("id, name, name_raw, strength, note, clinic_appointment_at")
    .eq("setting", "clinic")
    .eq("status", "confirmed")
    .not("clinic_appointment_at", "is", null)
    .gte("clinic_appointment_at", fromISO)
    .lt("clinic_appointment_at", toISO)
    .order("clinic_appointment_at", { ascending: true });
  fail("Loading appointments failed", error);

  type Row = {
    id: string; name: string | null; name_raw: string | null;
    strength: string | null; note: string | null; clinic_appointment_at: string;
  };
  return ((data ?? []) as Row[]).map((m) => ({
    id: m.id,
    medication_id: m.id,
    scheduled_at: m.clinic_appointment_at,
    med_name: m.name ?? m.name_raw,
    strength: m.strength,
    note: m.note,
  }));
}

/** Persist the appointment reminder for a clinic-administered medication. */
export async function setClinicAppointment(
  medicationId: string,
  appointmentAt: string,
): Promise<void> {
  const { error } = await supabase
    .from("medications")
    .update({ clinic_appointment_at: appointmentAt })
    .eq("id", medicationId);
  fail("Saving the appointment failed", error);
}

// ---- Notification preferences ----------------------------------------------

export interface NotificationSettings {
  channel: "app" | "whatsapp";
  whatsappNumber: string | null;
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  const { data, error } = await supabase
    .from("notification_settings")
    .select("channel, whatsapp_number")
    .eq("id", 1)
    .maybeSingle();
  fail("Loading reminder settings failed", error);
  const row = data as { channel: "app" | "whatsapp"; whatsapp_number: string | null } | null;
  return { channel: row?.channel ?? "app", whatsappNumber: row?.whatsapp_number ?? null };
}

/**
 * Persist reminder preferences. Actual WhatsApp delivery runs server-side (scheduled job
 * -> WhatsApp Business API when a dose is due); the UI only stores channel + number.
 */
export async function saveNotificationSettings(settings: NotificationSettings): Promise<void> {
  const { error } = await supabase
    .from("notification_settings")
    .update({
      channel: settings.channel,
      whatsapp_number: settings.whatsappNumber,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  fail("Saving reminder settings failed", error);
}

// ---- AI assistant -----------------------------------------------------------

/** Change an existing medication (e.g. "move PLAVIX to the evening"). */
export interface AssistantUpdateAction {
  kind: "update";
  medicationId: string;
  medName: string;
  patch: Partial<Medication>;
  summary: { en: string; ar: string };
}

/** Add a NEW medication the doctor prescribed verbally ("I will take Augmentin
 *  8 am and 8 pm for 7 days"). Only ever proposed after the name has been
 *  verified against the registry via match_drug_brand — same bar as a scan. */
export interface AssistantAddAction {
  kind: "add";
  nameRaw: string;                    // what the patient typed
  brand: {
    brand_name: string;
    confidence: string;
    atc: string | null;
    ingredient: string | null;
    molecule: string | null;
  };
  strength: string | null;
  frequency_per_day: number;
  timing: string | null;
  duration_days: number | null;
  summary: { en: string; ar: string };
}

export type AssistantAction = AssistantUpdateAction | AssistantAddAction;

export interface AssistantReply {
  text: { en: string; ar: string };
  action?: AssistantAction;
}

/**
 * Persist a confirmed chat-add: entry prescription + pending medication, then the
 * SAME `confirm_prescription` RPC every scan goes through — so duration limits,
 * the clinic filter and the never-back-date rule hold here by construction.
 */
export async function addMedicationFromAssistant(
  action: AssistantAddAction,
): Promise<{ dosesCreated: number }> {
  const ins = await supabase
    .from("prescriptions")
    .insert({ status: "pending_review", doctor_specialty: "AI Advisor — patient request" })
    .select("id")
    .single();
  fail("Creating the entry failed", ins.error);
  const prescriptionId = (ins.data as { id: string }).id;

  const medIns = await supabase.from("medications").insert({
    prescription_id: prescriptionId,
    name: action.brand.brand_name,
    name_raw: action.nameRaw,
    strength: action.strength,
    setting: "home",
    frequency_per_day: action.frequency_per_day,
    timing: action.timing,
    duration_days: action.duration_days,
    confidence: action.brand.confidence,
    dictionary_matched: true,
    atc: action.brand.atc,
    ingredient: action.brand.ingredient,
    molecule: action.brand.molecule,
    status: "pending",
  });
  fail("Saving the medication failed", medIns.error);

  return confirmPrescription(prescriptionId);
}

/** Display-only mirror of the SQL `dose_slots` function, for proposal summaries.
 *  The real slots are computed server-side; this only previews them in the card. */
function slotPreview(timing: string | null, freq: number): number[] {
  const byTiming: Record<string, number[]> = {
    morning: [8],
    evening: [20],
    morning_evening: [8, 20],
    with_meals: [8, 13, 19],
    before_meals: [7, 12, 18],
    after_meals: [9, 14, 20],
  };
  const t = timing ? byTiming[timing] : undefined;
  if (t && t.length === freq) return t;
  if (freq === 1) return [8];
  if (freq === 2) return [8, 20];
  if (freq === 3) return [8, 14, 20];
  return [8, 12, 16, 20];
}

// Arabic display names for the brands in the demo prescriptions, so the assistant reads
// naturally in Arabic. Unknown brands fall back to the Latin name (correct — Lebanese
// doctors write brand names in Latin script anyway).
const AR_BRAND_NAMES: Record<string, string> = {
  PLAVIX: "بلافيكس",
  "GALVUS MET": "غالفوس مت",
  COVERSYL: "كوفرسيل",
  RIXATHON: "ريكساثون",
  NEXIUM: "نكسيوم",
  VENTOLIN: "فنتولين",
  EUTHYROX: "يوثيروكس",
  AUGMENTIN: "أوغمنتين",
  DOXYCYCLIN: "دوكسيسيكلين",
  PACLITAXEL: "باكليتاكسيل",
  PANADOL: "بانادول",
};

const TIMING_WORDS = {
  en: {
    morning: "the morning",
    evening: "the evening",
    morning_evening: "morning and evening",
    with_meals: "meal times",
  } as Record<string, string>,
  ar: {
    morning: "الصباح",
    evening: "المساء",
    morning_evening: "الصباح والمساء",
    with_meals: "أوقات الوجبات",
  } as Record<string, string>,
};

const arName = (m: Medication): string => {
  const brand = (m.name ?? "").toUpperCase();
  return AR_BRAND_NAMES[brand] ?? m.name ?? m.name_raw ?? "";
};

/**
 * Bilingual assistant over the patient's REAL medications.
 *
 * Deliberately rule-based rather than an LLM call: the reply is grounded only in rows
 * from the database, so it cannot invent a drug or a dose — the same safety bar the
 * extraction pipeline is held to. It proposes changes but NEVER writes: the UI renders
 * `action` as a confirm card and only an explicit tap calls updateMedication().
 * KEEP THIS INVARIANT if this is ever swapped for a real LLM.
 */
// The patient's name, for greetings ("Good morning, Ali"). Cached per session.
let cachedName: string | null | undefined;
async function patientName(): Promise<string | null> {
  if (cachedName !== undefined) return cachedName;
  const { data } = await supabase
    .from("notification_settings")
    .select("display_name")
    .eq("id", 1)
    .maybeSingle();
  cachedName = (data as { display_name: string | null } | null)?.display_name ?? null;
  return cachedName;
}

export async function askAssistant(message: string): Promise<AssistantReply> {
  const q = message.toLowerCase();

  // Small talk first — a companion greets back, grounded in the day's real schedule,
  // then steers to its actual job. Still rule-based: every fact in the reply is a row.
  if (
    /^(hi|hello|hey|good (morning|afternoon|evening)|مرحبا|مرحباً|اهلا|أهلاً|أهلا|سلام|صباح الخير|مساء الخير)\b/.test(q.trim()) ||
    /how are you|كيف حالك|كيفك/.test(q)
  ) {
    const name = await patientName();
    const todays = await getTodayDoses();
    const remaining = todays.filter((d) => d.status === "upcoming" && new Date(d.scheduled_at) > new Date()).length;
    const h = new Date().getHours();
    const partEn = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    const partAr = h < 12 ? "صباح الخير" : "مساء الخير";
    const nEn = name ? `, ${name}` : "";
    const nAr = name ? ` يا ${name}` : "";
    const statusEn =
      remaining > 0
        ? `You have ${remaining === 1 ? "one dose" : `${remaining} doses`} still to come today — I'll be here when it's time.`
        : todays.length > 0
          ? "You're all caught up for today — well done."
          : "Nothing is scheduled for today.";
    const statusAr =
      remaining > 0
        ? `لديك ${remaining === 1 ? "جرعة واحدة" : `${remaining} جرعات`} متبقية اليوم — سأكون هنا عندما يحين الوقت.`
        : todays.length > 0
          ? "أنجزت كل جرعات اليوم — أحسنت."
          : "لا يوجد شيء مجدول اليوم.";
    return {
      text: {
        en: `${partEn}${nEn}! I hope you're feeling well today. ${statusEn} How can I help — a question about a medicine, a schedule change, or adding something your doctor prescribed?`,
        ar: `${partAr}${nAr}! أتمنى أن تكون بخير اليوم. ${statusAr} كيف أساعدك — سؤال عن دواء، تعديل جدول، أم إضافة دواء وصفه طبيبك؟`,
      },
    };
  }

  if (/\b(thank|thanks|thx)\b|شكرا|شكراً/.test(q)) {
    return {
      text: {
        en: "You're most welcome — staying on time with your medicines is the real win. Anything else I can do?",
        ar: "على الرحب والسعة — التزامك بمواعيد دوائك هو الأهم. هل من شيء آخر أستطيع فعله؟",
      },
    };
  }

  const meds = await getActiveMedications();

  const med = meds.find((m) => {
    const latin = [m.name, m.name_raw]
      .filter((n): n is string => Boolean(n))
      .map((n) => n.toLowerCase().split(" ")[0] as string);
    const arabic = arName(m);
    return latin.some((n) => n.length > 2 && q.includes(n)) || (arabic ? q.includes(arabic) : false);
  });

  const wantsEvening = /evening|night|مساء|ليل/.test(q);
  const wantsMorning = /morning|صباح/.test(q);
  const wantsMeals = /meal|food|وجب|طعام/.test(q);
  const timing = wantsMeals
    ? "with_meals"
    : wantsEvening && wantsMorning
      ? "morning_evening"
      : wantsEvening
        ? "evening"
        : wantsMorning
          ? "morning"
          : null;

  const frequency = /twice|2 times|مرتين/.test(q)
    ? 2
    : /3 times|three times|ثلاث مرات/.test(q)
      ? 3
      : /4 times|four times|أربع مرات/.test(q)
        ? 4
        : /once|1 time|مرة واحدة/.test(q)
          ? 1
          : null;

  // "every 4 hours" — an interval, not a count. Over the 08:00–20:00 waking window
  // (the same span dose_slots spreads across) that is 4 doses: 8·12·16·20. Parsed here,
  // above the branches, so it works for CHANGING a medication as well as adding one.
  const everyHours = q.match(/(?:every|each)\s+(\d{1,2})\s*(?:hours?|hrs?)|كل\s+(\d{1,2})\s*ساعات?/);
  const intervalH = everyHours ? Number(everyHours[1] ?? everyHours[2]) : null;
  const freq =
    (intervalH && intervalH >= 3 && intervalH <= 12
      ? Math.min(Math.floor(12 / intervalH) + 1, 4)
      : null) ?? frequency;

  // "What is X?" → answer from the med's own registry fields (ingredient, ATC), never
  // from free knowledge — the advisor must stay grounded in verified data.
  if (med && /what is|what's|what.*for|ما هو|ما هذا|شو هو|لماذا/.test(q)) {
    const name = med.name ?? med.name_raw ?? "";
    const ar = arName(med);
    if (med.ingredient) {
      const atcEn = med.atc ? ` (ATC ${med.atc})` : "";
      return {
        text: {
          en: `${name} contains ${med.ingredient}${atcEn}. It's verified against the official Lebanese drug registry. For what it treats, your doctor or pharmacist is the right person to ask — I only organize what they prescribed.`,
          ar: `${ar} يحتوي على ${med.ingredient}${med.atc ? ` (ATC ${med.atc})` : ""}. تم التحقق منه في سجل الأدوية اللبناني الرسمي. أمّا دواعي الاستعمال فاسأل طبيبك أو الصيدلي — أنا أنظّم ما وصفوه فقط.`,
        },
      };
    }
    return {
      text: {
        en: `${name} is on your list, but I couldn't verify its details in the drug registry — please check with your pharmacist.`,
        ar: `${ar} موجود في قائمتك، لكن لم أتمكن من التحقق من تفاصيله في سجل الأدوية — يرجى مراجعة الصيدلي.`,
      },
    };
  }

  // Change request → propose an action for the patient to confirm. Also catches
  // "I'll take X every 4 hours" for a medication ALREADY on the list: the patient is
  // restating the schedule, so propose the change rather than describing what they have.
  if (med && med.setting === "home" && (timing || freq)) {
    const patch: Partial<Medication> = {};
    if (timing) patch.timing = timing;
    if (freq) patch.frequency_per_day = freq;
    const name = med.name ?? med.name_raw ?? "this medication";
    const ar = arName(med);
    const enParts: string[] = [];
    const arParts: string[] = [];
    if (timing) {
      enParts.push(`move ${name} to ${TIMING_WORDS.en[timing]}`);
      arParts.push(`نقل ${ar} إلى ${TIMING_WORDS.ar[timing]}`);
    }
    if (frequency) {
      enParts.push(`set it to ${frequency}× per day`);
      arParts.push(`ضبطه على ${frequency} مرات يوميًا`);
    }
    return {
      text: {
        en: "I can do that. Please confirm the change below.",
        ar: "يمكنني ذلك. يرجى تأكيد التغيير أدناه.",
      },
      action: {
        kind: "update",
        medicationId: med.id,
        medName: name,
        patch,
        summary: {
          en: enParts.join(" and ").replace(/^\w/, (c) => c.toUpperCase()),
          ar: arParts.join(" و"),
        },
      },
    };
  }

  // Question about one medication → describe it.
  if (med) {
    const name = med.name ?? med.name_raw ?? "";
    const ar = arName(med);
    const strength = med.strength ? ` ${med.strength}` : "";
    if (med.setting === "clinic") {
      return {
        text: {
          en: `${name}${strength} is a clinic treatment — it's administered by professionals at your appointment, so there's no daily schedule for it.`,
          ar: `${ar}${strength} علاج في العيادة — يُعطى بواسطة مختصين في موعدك، لذلك لا يوجد له جدول يومي.`,
        },
      };
    }
    if (med.frequency_per_day) {
      // Only mention the timing word when it AGREES with the frequency: a 4×/day course
      // described as "in morning and evening" is incoherent (the schedule actually
      // spreads 8·12·16·20). Same rule as dosingSummary in lib/format.ts.
      const slotCount: Record<string, number> = {
        morning: 1, evening: 1, morning_evening: 2,
        with_meals: 3, before_meals: 3, after_meals: 3,
      };
      const timingFits =
        med.timing != null && slotCount[med.timing] === med.frequency_per_day;
      const timingEn = timingFits ? ` in ${TIMING_WORDS.en[med.timing!] ?? med.timing}` : "";
      const timingAr = timingFits ? ` في ${TIMING_WORDS.ar[med.timing!] ?? med.timing}` : "";
      return {
        text: {
          en: `You take ${name}${strength} ${med.frequency_per_day}× daily${timingEn}. Ask me if you want to change it.`,
          ar: `تأخذ ${ar}${strength} ${med.frequency_per_day} مرات يوميًا${timingAr}. اطلب مني إن أردت تغيير ذلك.`,
        },
      };
    }
    return {
      text: {
        en: `${name}${strength} doesn't have its dosing set yet — you can set it on the review screen, or tell me e.g. “${name} twice a day with meals”.`,
        ar: `${ar}${strength} لم تُحدد جرعاته بعد — يمكنك تحديدها في شاشة المراجعة، أو قل لي مثلًا «${ar} مرتين يوميًا مع الوجبات».`,
      },
    };
  }

  // "I will take Augmentin 8 am and 8 pm for 7 days — add reminders" → a medication the
  // doctor prescribed VERBALLY. Verify the name against the official registry (the same
  // match_drug_brand RPC and gates every scan goes through); if it verifies, PROPOSE the
  // schedule — nothing is written until the patient taps confirm. If it doesn't verify,
  // refuse: the advisor never adds what the registry can't confirm.
  const wantsAdd = /\b(take|taking|start|add|remind)\b|سآخذ|أضف|ذكرني|أريد/.test(q);
  if (!med && wantsAdd) {
    const stop = new Set(["me", "my", "a", "an", "the", "it", "some", "please", "reminder", "reminders"]);
    const trailing = new Set(["at", "every", "daily", "once", "twice", "in", "for", "with", "and", "morning", "evening", "am", "pm"]);
    let candidate: string | null = null;
    for (const hit of q.matchAll(/(?:take|taking|start|add(?:ing)?)\s+([a-z][a-z\-]*(?:\s+[a-z][a-z\-]*)?)/g)) {
      const words = (hit[1] ?? "").split(/\s+/).filter((w) => !trailing.has(w));
      if (words.length && !stop.has(words[0] as string)) {
        candidate = words.join(" ");
        break;
      }
    }

    if (candidate) {
      const { data: rows, error } = await supabase.rpc("match_drug_brand", { query: candidate });
      const b = !error && rows?.length
        ? (rows[0] as {
            brand_name: string; confidence: string; setting_default: string | null;
            atc: string | null; ingredient: string | null; molecule: string | null;
          })
        : null;

      if (!b) {
        return {
          text: {
            en: `I couldn't verify “${candidate}” in the official Lebanese drug registry, so I won't add it — I never add what I can't verify. Please check the spelling, or ask your pharmacist.`,
            ar: `لم أتمكن من التحقق من «${candidate}» في سجل الأدوية اللبناني الرسمي، لذلك لن أضيفه — لا أضيف ما لا أستطيع التحقق منه. تأكد من التهجئة أو اسأل الصيدلي.`,
          },
        };
      }

      const arBrand = AR_BRAND_NAMES[b.brand_name] ?? b.brand_name;

      // SAFETY INVARIANT: clinic-administered drugs never get home reminders.
      if (b.setting_default === "clinic") {
        return {
          text: {
            en: `${b.brand_name} is a clinic-administered treatment — it's given by professionals at your appointment, so I won't schedule home doses for it. Your clinic sets those dates.`,
            ar: `${arBrand} علاج يُعطى في العيادة — يُعطى بواسطة مختصين في موعدك، لذلك لن أجدول له جرعات منزلية. العيادة تحدد تلك المواعيد.`,
          },
        };
      }

      // Schedule: the interval ("every 4 hours", parsed above) defines the day's rhythm;
      // otherwise explicit clock times ("8 am and 8 pm"), then timing words. Plus duration.
      const clockTimes = [...q.matchAll(/(\d{1,2})(?::\d{2})?\s*(am|pm)/g)];
      const hasAm = wantsMorning || clockTimes.some((c) => c[2] === "am");
      const hasPm = wantsEvening || clockTimes.some((c) => c[2] === "pm");
      const addTiming =
        timing ?? (hasAm && hasPm ? "morning_evening" : hasAm ? "morning" : hasPm ? "evening" : null);
      const addFreq =
        freq ??
        (clockTimes.length
          ? Math.min(new Set(clockTimes.map((c) => `${c[1]}${c[2]}`)).size, 4)
          : addTiming === "morning_evening" ? 2 : addTiming ? 1 : 0);

      if (!addFreq) {
        return {
          text: {
            en: `${b.brand_name} is verified in the official registry. How should I schedule it? Try “I'll take ${candidate} morning and evening for 7 days”.`,
            ar: `${arBrand} موثّق في السجل الرسمي. كيف أجدوله؟ جرّب «سآخذ ${candidate} صباحًا ومساءً لمدة ٧ أيام».`,
          },
        };
      }

      const durationHit = q.match(/for\s+(\d+)\s*days?/) ?? q.match(/لمدة\s+(\d+)/);
      const durationDays = durationHit ? Number(durationHit[1]) : null;
      const strengthHit = q.match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g)\b/);
      const strength = strengthHit ? `${strengthHit[1]}${strengthHit[2]}` : null;

      const slots = slotPreview(addTiming, addFreq).map((h) => `${h}:00`).join(" & ");
      const wrote = b.brand_name.toLowerCase() !== candidate ? ` (you wrote “${candidate}”)` : "";
      return {
        text: {
          en: `${b.brand_name} is verified in the official Lebanese drug registry${wrote}. Please confirm below — nothing is added until you do.`,
          ar: `${arBrand} موثّق في سجل الأدوية اللبناني الرسمي. يرجى التأكيد أدناه — لن يُضاف شيء قبل موافقتك.`,
        },
        action: {
          kind: "add",
          nameRaw: candidate,
          brand: {
            brand_name: b.brand_name,
            confidence: b.confidence,
            atc: b.atc,
            ingredient: b.ingredient,
            molecule: b.molecule,
          },
          strength,
          frequency_per_day: addFreq,
          timing: addTiming,
          duration_days: durationDays,
          summary: {
            en: `Add ${b.brand_name}${strength ? ` ${strength}` : ""} — ${addFreq}×/day at ${slots}${durationDays ? `, for ${durationDays} days` : ""}`,
            ar: `إضافة ${arBrand}${strength ? ` ${strength}` : ""} — ${addFreq} مرات يوميًا عند ${slots}${durationDays ? `، لمدة ${durationDays} أيام` : ""}`,
          },
        },
      };
    }
  }

  // List request → enumerate home meds.
  if (/my meds|medications|list|what do i take|أدويتي|قائمة|ماذا آخذ/.test(q)) {
    const homeMeds = meds.filter((m) => m.setting === "home");
    if (!homeMeds.length) {
      return {
        text: {
          en: "You don't have any confirmed medications yet — scan a prescription and I'll set them up.",
          ar: "لا توجد لديك أدوية مؤكدة بعد — امسح وصفة وسأقوم بإعدادها.",
        },
      };
    }
    const enList = homeMeds
      .map((m) => `• ${m.name ?? m.name_raw}${m.strength ? ` ${m.strength}` : ""}`)
      .join("\n");
    const arList = homeMeds
      .map((m) => `• ${arName(m)}${m.strength ? ` ${m.strength}` : ""}`)
      .join("\n");
    return {
      text: {
        en: `Here are your current medications:\n${enList}\nAsk me about any of them.`,
        ar: `هذه أدويتك الحالية:\n${arList}\nاسألني عن أي منها.`,
      },
    };
  }

  // Fallback.
  return {
    text: {
      en: "I can tell you about your medications, change your schedule, or add one your doctor prescribed verbally — try “I'll take Augmentin 8 am and 8 pm for 7 days” or “what do I take?”.",
      ar: "أستطيع إخبارك عن أدويتك، أو تعديل جدولك، أو إضافة دواء وصفه طبيبك شفهيًا — جرّب «سآخذ أوغمنتين صباحًا ومساءً لمدة ٧ أيام» أو «ماذا آخذ؟».",
    },
  };
}
