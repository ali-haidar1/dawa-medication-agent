# Session log — 2026-07-17 → 07-18 (audit → features → DB incident → recovery)

Everything done in this session, why, and how it was verified. Newest section last.
Companion docs: `docs/OCR-TEST-LOG.md` (vision/matcher engineering), `submission/demo-script.md`
(film plan, now **v5**), `supabase/README.md` (deploy + disaster recovery).

---

## 1. Audit of the demo plan against `docs/GRADING.md`

The v3 film plan was checked beat-by-beat against the live code and the registry. Findings:

| # | Finding | Severity | Outcome |
|---|---|---|---|
| 1 | **No Confirm step existed in the UI.** The 2026-07-16 Review redesign deleted the footer; `confirmPrescription()` was unreferenced. The rubric's loop is "snap → extract → **confirm** → alarm → took-it", so a scan could never become doses. | P0 | Built (§2.1) |
| 2 | **Warnings computed, never displayed.** Strength-check + duplicate-therapy warnings were stored in `prescriptions.warnings`; `getWarnings()` existed; nothing rendered it. | P0 | Built (§2.2) |
| 3 | **Lipanthyl narration was false.** Script said "the registry says that dose doesn't exist in Lebanon". The registry **contains `LIPANTHYL 200 M`** (200mg capsule, marketed). | P1 | Reworded — claim is now about the *matched product's* registered strengths (160/145) |
| 4 | **Advisor beat would have failed on camera.** `DOXYCYCLIN`'s registry row has no ATC and no ingredient (non-marketed), so "ingredient, official classification" could not render. | P1 | Beat switched to PLAVIX, later PANADOL |
| 5 | "Fifteen verified" was unverified. | P1 | Measured live: **14 green / 5 amber / 5 red** on rx3 |
| 6 | Empty-DB start contradicted the "green days kept, red days missed" month claim (dots need past doses). | P1 | Narration reframed to "the month ahead, already planned" |
| 7 | Purple + green cards were hidden inside the collapsed "settled" accordion — the rubric's "all four card colors" moment was invisible. | P1 | Autopilot now opens the accordion |
| 8 | Red-card beat contradicted itself (celebrates refusal, then resolves the red). | P2 | Reds now stay red on camera; narration says so |

Grading estimate at the time: ~74 as-is → ~89 after fixes. Materials (narrative, film,
screenshots, resume) identified as the real remaining risk, not the product.

---

## 2. Features built

### 2.1 Confirm footer (`app/src/pages/Review.tsx`)
Sticky footer on `pending_review` prescriptions: safety line + **"Confirm & build my
schedule (n to review)"**. Calls the `confirm_prescription` RPC and toasts the real dose
count. Confirmed/archived prescriptions render read-only (the Meds-list path) — same
screen, two honest states. Strings already existed in i18n; only the JSX was missing.

### 2.2 Warnings banner (`Review.tsx`)
Amber banner above the cards, from `getWarnings()`. On rx3 it shows **two** live warnings:
the model's polypharmacy flag and `Strength check: LIPANTHYL — prescription says 200 mg,
registry lists 160mg|145mg`.

### 2.3 Chat-add: adding a medication by sentence (`api.ts`, `Chat.tsx`)
> "I will take Panadol every 4 hours from 8 am to 8 pm for 5 days, add me reminders"

- `AssistantAction` became a union: `{kind:'update'}` (existing) | `{kind:'add'}` (new).
- The advisor verifies the name with **the same `match_drug_brand` RPC every scan uses**,
  then *proposes*; nothing is written until the patient taps confirm.
- On confirm, `addMedicationFromAssistant()` inserts a prescription
  (`doctor_specialty = 'AI Advisor — patient request'`) + a pending medication, then calls
  **the same `confirm_prescription` RPC** — so duration limits, the clinic filter and the
  never-back-date rule hold by construction.
- **Refusals:** clinic-administered drugs (`add paclitaxel`) and names the registry can't
  confirm are refused with an explanation, and nothing is written.
- Interval parsing: `every N hours` over the 08:00–20:00 waking window → the matching
  frequency (4h → 4×/day at 8·12·16·20, exactly what `dose_slots` produces).

### 2.4 Medicine-box scanning (edge fn **v6**, `MedicationCard.tsx`, `Meds.tsx`)
- Vision prompt rule 6 rewritten: a **box/bottle photo is valid input** — extract that one
  product, dosing stays null unless printed instructions are visible (marketing text like
  "24 Hour" explicitly does not count).
- A verified med with **no dosing at all** no longer folds silently into "settled"
  (where it produced no schedule and no explanation). It asks:
  **"Are you taking this now, or saving it for later?"** → *set times* (dose chips → real
  alarms) or *save to my cabinet* (no alarms).
- New **Medicine cabinet** section in Meds for confirmed, deliberately unscheduled meds.

### 2.5 History (`Meds.tsx`, `api.ts`)
`getActiveMedications()` now excludes archived prescriptions; `getMedicationHistory()`
returns finished courses. Rows whose prescription still has something to show (photo or
doctor) link to it; rows with nothing behind them show no link.

### 2.6 A more human advisor (`api.ts`, `Chat.tsx`)
- Greets by name and time of day, grounded in the day's real dose count:
  *"Good morning, Ali! … You have 3 doses still to come today."*
  (`notification_settings.display_name`, seeded `Ali`.)
- Thanks/small-talk intents.
- **Typewriter reveal** for fresh replies with a cursor; proposal cards appear only after
  the text finishes. Skips the animation when the tab is hidden (throttled timers).
- "Thinking" time scales with reply length (~0.9–2.6s) instead of flashing.

### 2.7 Clinic appointments on the calendar (`api.ts`, `Today.tsx`) — 07-18
**Real bug, found by Ali:** `clinic_appointment_at` was written by `setClinicAppointment()`
and **read back by nothing**. A set infusion date vanished from the app entirely.
Added `getAppointmentsRange()`; Today now renders appointments as their own purple entry
("Clinic appointment — given by professionals") in the day list, with a **purple dot** on
their calendar day (a missed dose still outranks it). Clinic meds still get **no daily
doses** — the safety invariant is intact; the reminder is now visible.

### 2.8 Honesty / clarity fixes
- **Doctor's own note on the clinic card**, labeled "Your doctor wrote" / «كتب طبيبك»,
  with `dir="auto"` on the note text only (putting it on the wrapper let the English label
  decide direction, so all-Arabic notes rendered LTR). For the paclitaxel fixture this
  displays «150 mg بالوريد أسبوعياً لمدة عشر أسابيع متتالية» — the evidence for the
  appointment flow, in the doctor's own words.
- **Context-aware confirm toast.** "0 doses added" read as a failure when it was the safety
  feature working. Now: clinic → *"Appointment saved — clinic treatments are given at the
  clinic, never as daily doses"*; cabinet → *"Saved — no reminders until you set a
  schedule"*; otherwise the dose count.
- **Coherent dosing summaries.** A 4×/day course was described as "Morning + evening"
  (the schedule actually spreads 8·12·16·20). The timing word is now dropped whenever it
  disagrees with the frequency — fixed in `lib/format.ts` *and* the advisor's text.
- **Restated schedules are heard.** "Panadol every 4 hours" for a med already on the list
  used to return a description; the interval parser now sits above both branches, so it
  proposes the change.

---

## 3. Performance & UI pass ("laggy view / scroll", "simple, medical, professional")

| Fix | Why |
|---|---|
| Removed `backdrop-blur` from sticky header (AppLayout) and Review header/footer | Blur on a sticky surface repaints every scroll frame — the main jank source |
| Stale-while-revalidate caches for Today + Meds (module-level, survive remounts) | Tab switches remount pages; every switch refetched a month and flashed skeletons. Now paints instantly, refreshes in background |
| Cached `Intl.DateTimeFormat` instances | The month grid built ~126 formatters per render; expanding the calendar stuttered |
| Confetti 60 → 32 pieces, shorter fall, brand-green palette | Fewer concurrent animations; red/purple carry clinical meaning (missed dose / clinic) and must not appear as decoration |
| "Scheduled" dots for future days with doses | A freshly-planned course left the calendar visually empty |
| Cross-tab autopilot lock (`localStorage` heartbeat) | Two tabs on `/?demo=1` each armed a tour → every prescription scanned twice (six prescriptions from one take) |
| Autopilot skips cursor glide / types instantly when `document.hidden` | Hidden tabs throttle timers to ~1Hz; the tour appeared to hang |

---

## 4. n8n → WhatsApp reminders

`n8n/dawa-whatsapp-reminders.json` + `n8n/README.md`. Schedule trigger (5 min) → query due
doses (only when the app's own `notification_settings` say `whatsapp` + a number) →
WhatsApp Cloud API → set `doses.notified_at` (new column) so a dose is never messaged
twice. **Delivery is untested** — the README carries a hard honesty gate: no delivery claim
in any submission material until a real message is received on a real phone.

---

## 5. 🔥 Incident: Supabase pause wiped the database (2026-07-18)

**What happened.** The project was paused; on resume the database came back **empty** —
no tables, no functions, no migration history, no dictionary. Edge functions
(platform-level) survived: `extract-prescription` v6 stayed ACTIVE.

**Recovery, in order:**
1. **Migrations recovered from session transcripts.** Every `apply_migration` call is
   recorded in `~/.claude/projects/<project>/*.jsonl`. All 12 were extracted verbatim and
   replayed in chronological order as `dawa_full_rebuild_after_pause_wipe`.
2. **Dictionary reloaded** — 5,763 rows via the documented storage → signed-URL →
   `http_get` → `json_populate_recordset` path. *(A client timeout had also completed
   server-side, producing 11,526 rows; deduped back to exactly 5,763.)*
3. **Replays reseeded** — `scripts/seed_demo_extractions.py`, now **7 fixtures**
   including the new `claritin_box.jpg`.
4. **The 175-dose adherence snapshot** (which existed only inside the dead database) was
   recovered from this session's own transcript and restored to `demo_snapshot_*`, and
   saved to `supabase/seed/demo-state-snapshot.json`.
5. **Parity re-verified** — see §6.

**Permanent mitigations:**
- All 12 migrations now live in **`supabase/migrations/`** in the repo — the database is
  reproducible from files for the first time.
- `supabase/README.md` gained a disaster-recovery runbook.
- **Do not pause the Supabase project again before submission.**
- ⚠️ Not verified post-wipe: the `GEMINI_API_KEY` edge secret (replays don't exercise it).
  If a *live* scan fails with "GEMINI_API_KEY secret is not set", re-add it in the
  dashboard → Edge Functions → Secrets.

---

## 6. Verification data (all measured against the deployed pipeline)

**Matcher parity after the rebuild** — identical to the pre-wipe documented values:

| Query | Result | Score |
|---|---|---|
| `Doxycline 100` | DOXYCYCLIN, medium (amber) | 0.8421 |
| `Magni B6` | MAGNE B6, medium | 0.8571 |
| `Rixathon 500mg IV` | RIXATHON, high, clinic | 1.0000 |
| `claritin` | CLARITINE, high | 0.9412 |
| `panadol` / `paclitaxel` | PANADOL / PACLITAXEL, high | 1.0000 |
| `Traxol`, `Carbomax`, `Sapof` | **refused** (chemo gate / short-raw gate) | — |
| `Curam` | CURAM, high (short but exact) | 1.0000 |
| `difflib_ratio('DOXYCLINE','DOXYCYCLIN')` | matches CPython | 0.8421 |

**Pipeline outcomes:**
- rx3 (24 meds): **14 green · 5 amber · 5 red**; `Sinvastatin 20` resolves at the
  **molecule** level to SIMVASTATIN with brand options.
- rx2: DOXYCYCLIN amber + Carbomax/Oviboost refused (3 cards, "Please check these 3").
- claritin_box: `medicine_box` document type, one product, **no invented dosing**.
- Chat-add PANADOL 4×/day × 5 days → **20 doses at 8·12·16·20**, first at the next future
  slot (never back-dated).
- Clinic confirm → **0 daily doses** + a visible appointment entry.

---

## 7. Documents updated

- `submission/demo-script.md` — v3 → **v5** (clean-OCR cut: one prescription scan + box
  scan + chat-add; no wrong-OCR beats on camera; registry-safe narration; refreshed
  prerequisites incl. one-tab and film-before-19:00 rules).
- `supabase/schema.sql` — `doses.notified_at`.
- `supabase/seed/` — `demo-history-seed.sql`, `demo-state-restore.sql`,
  `demo-state-snapshot.json`.
- `supabase/migrations/` — **new**, all 12 migrations.
- `n8n/` — **new** (workflow + README).
- `docs/OCR-TEST-LOG.md` — v6 box-prompt entry.
- `CLAUDE.md` — state, hard rules, what's left.

---

## 8. Still open (not done in this session)

1. **`NARRATIVE.md` is a pre-app draft and contains a false claim** ("snap a photo of the
   prescription *and optionally the medicine boxes*" was aspirational then — box scanning
   is REAL now, so it can finally be claimed honestly). It also predates chat-add,
   History/Cabinet, and the 9-bug engineering story. **Highest-leverage remaining work.**
2. **The film itself** — one visible tab, before ~19:00 Beirut, blur the doctor name in post.
3. **Screenshots** recovering what the v5 cut removed from the video: the amber/red confirm
   screen (rx2), the warnings banner + 24-med review (rx3), the filled adherence month
   (restore the snapshot).
4. **Resume PDF + real headshot** — judged materials, still missing.
5. **WhatsApp live test** (~20 min of Meta setup) to unlock the delivery claim.
6. **`git init`** — still not a repository. After the wipe incident, this is the cheapest
   insurance left unbought.
