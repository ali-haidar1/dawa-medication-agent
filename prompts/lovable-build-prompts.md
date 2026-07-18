# Lovable Build Prompts — paste in order

> How to use: create a new Lovable project, then paste each prompt below ONE AT A TIME.
> Wait for each step to build and test it before pasting the next. If Lovable errors,
> paste the error back and ask it to fix before moving on.
>
> Docs: Lovable https://docs.lovable.dev/ · Supabase functions
> https://supabase.com/docs/guides/functions · pg_trgm (fuzzy match)
> https://www.postgresql.org/docs/current/pgtrgm.html — full index in `docs/REFERENCES.md`.
>
> **Setup first (Lovable UI, not prompts):**
> 1. Connect Supabase (Lovable → integrations) — gives us DB + edge functions
> 2. Add secret `ANTHROPIC_API_KEY` (Supabase → Edge Function secrets)
> 3. Keep `data/drug-dictionary.csv` ready to upload when Prompt 4 asks for it

---

## Prompt 1 — App skeleton + design system

```
Create a mobile-first medication management app called "Dawa" (final name TBD — make the
app name a single config constant so it's easy to change).

Design: clean healthcare aesthetic, white background, soft teal/green primary color,
large readable typography (elderly-friendly: minimum 16px body, large tap targets),
Arabic-numeral-friendly fonts. Bottom tab navigation with 4 tabs:
1. "Today" (home) — today's doses timeline
2. "Scan" — camera/photo capture (center, prominent action button)
3. "Meds" — current medication list
4. "History" — medical visits archive

Add an empty-state on Today: "Scan your first prescription to get started" with an arrow
to the Scan tab. Do not build the features yet — just the shell, navigation, and design
system. No login/auth — single local user for now.
```

## Prompt 2 — Data model (Supabase)

```
Create the Supabase schema for the app:

table prescriptions:
  id uuid pk, created_at, photo_url text, doctor_name text, doctor_specialty text,
  prescription_date date, raw_extraction jsonb, status text check in
  ('pending_review','confirmed','archived')

table medications:
  id uuid pk, prescription_id fk -> prescriptions, name text, name_raw text,
  strength text, form text, route text, setting text check in ('home','clinic'),
  frequency_per_day int, timing text, duration_days int, start_date date,
  confidence text check in ('high','medium','low'), dictionary_matched boolean,
  atc text, ingredient text, molecule text,   -- copied from the matched dictionary row
  status text check in ('pending','confirmed','rejected')

table doses:
  id uuid pk, medication_id fk -> medications, scheduled_at timestamptz,
  status text check in ('upcoming','taken','missed','skipped') default 'upcoming',
  taken_at timestamptz null, reminded boolean null

table drug_dictionary:
  id serial pk, brand_name text, match_name text, strengths text, form text,
  setting_default text, price_lbp text, status text,
  atc text, ingredient text, molecule text, generic text
  -- 5,763 rows imported from the official Lebanese MoPH registry (data/drug-dictionary.csv);
  -- atc/ingredient/molecule/generic come from the MoPH National Drugs DB (62% of rows filled)
  -- index match_name with pg_trgm: CREATE EXTENSION IF NOT EXISTS pg_trgm;
  --   CREATE INDEX ON drug_dictionary USING gin (match_name gin_trgm_ops);
  -- also index molecule for generic lookup + duplicate detection:
  --   CREATE INDEX ON drug_dictionary USING gin (molecule gin_trgm_ops);

Set up storage bucket "prescription-photos" for uploaded images.
Enable RLS with permissive policies for now (single-user demo app).
```

Then: **upload the CSV** — ask Lovable: "Import this CSV into the drug_dictionary table"
and attach `data/drug-dictionary.csv`.

## Prompt 3 — Scan screen (capture + upload)

```
Build the Scan tab: user can take a photo with the camera or pick from gallery.
Show a framing guide overlay ("Fit the whole prescription in the frame") before capture.
After selection: show preview with "Use this photo" / "Retake" buttons.
On confirm: upload to the prescription-photos bucket, create a prescriptions row with
status 'pending_review', then navigate to a "Reading your prescription…" loading screen
with a friendly progress animation (steps: "Reading document → Identifying medications →
Checking drug database"). The loading screen calls the extract-prescription edge function
(built next) and then navigates to the Review screen with the results.
```

## Prompt 4 — Claude extraction edge function

```
Create a Supabase edge function "extract-prescription":

Input: { prescription_id, image_url }
1. Download the image from storage, base64-encode it.
2. Call the Anthropic Messages API (model: claude-sonnet-5, max_tokens 2000,
   temperature 0) with the image and the system prompt I will paste next.
3. Parse the JSON response (if parsing fails, retry once appending "Return valid
   JSON only, no markdown").
4. For each extracted medication, fuzzy-match name_normalized (fallback name_raw)
   against drug_dictionary.match_name using pg_trgm similarity():
   - normalize the query the same way match_name was built: uppercase, strip digits and
     units (mg/mcg/ml/IU), strip punctuation, then drop route/form noise tokens
     (IV, IM, SPRAY, TAB, TABLET, CAP, CAPSULE, SYRUP, DROPS, INHALER, FORTE, LP, SR,
     and stray MG/MCG/ML/IU/G)
   - score >= 0.92: set name to dictionary brand_name, dictionary_matched=true,
     confidence 'high'
   - score 0.82-0.92: set name to dictionary brand_name, dictionary_matched=true,
     confidence 'medium'
   - score < 0.82: keep raw name, dictionary_matched=false, confidence 'low'
   - SAFETY RULE: if the matched entry has setting_default='clinic' AND score < 0.95,
     DISCARD the match entirely (dictionary_matched=false, confidence 'low'). Never
     suggest a clinician-administered drug on a fuzzy guess.
   - if a match survives and its setting_default='clinic', force setting='clinic'
   - validate the extracted strength against the entry's strengths list; on mismatch,
     cap confidence at 'medium' and flag it
   - on a successful match, copy atc, ingredient, molecule from the dictionary row onto
     the medication (used by the duplicate-therapy check and the confirm-screen display)
   - GENERIC FALLBACK: if brand matching fails (score < 0.82), also try matching the
     normalized reading against drug_dictionary.molecule (pg_trgm). If it hits (>= 0.9),
     the doctor prescribed by molecule, not brand: keep confidence 'low', set
     dictionary_matched=false, but attach the molecule + the list of candidate brands so the
     Review screen can offer "Clopidogrel → choose a brand: PLAVIX, CLOPIREX, …".

   Thresholds and normalization must mirror scripts/match_drug.py exactly — that file is
   the spec and has a passing 31-case regression test built from real prescriptions, and it
   contains reference implementations of match(), match_generic(), and find_duplicate_therapy().
5. Insert medications rows (status 'pending'), update prescriptions.raw_extraction
   and doctor/date fields.
6. Return the medications for the Review screen.

Use the ANTHROPIC_API_KEY secret. Log each step for debugging.
```

Then paste the **system prompt and JSON schema** from `prompts/extract-prescription.md`
when Lovable asks (or in a follow-up: "Here is the exact system prompt and output schema
for the Anthropic call: …").

## Prompt 5 — Review/Confirm screen (the signature feature)

```
Build the Review screen shown after extraction. This is the most important screen.

Header: "Here's what I found — please verify" + thumbnail of the prescription photo
(tappable to zoom).

Each medication is a card, color-coded by confidence:
- high: green left border, badge "✓ Verified against drug database" — pre-approved
  but editable
- medium: amber left border, badge "Please confirm" — requires an explicit tap on
  "Confirm" or "Edit"
- low: red left border, badge "Couldn't read this clearly" — requires manual entry:
  a searchable dropdown backed by the drug_dictionary table

Card contents: name + strength (editable), form icon, and a structured dosing picker
(NOT free text): frequency chips (1x / 2x / 3x / 4x per day), timing chips (morning /
evening / morning+evening / with meals), duration chips (5 / 7 / 10 / 14 / 30 days /
ongoing). If extraction provided values, pre-select them; otherwise leave unselected
with a subtle "ask your pharmacist if unsure" hint.

Medications with setting='clinic' render differently: purple border, badge "Clinic
treatment — administered by professionals", and instead of the dosing picker show a
single date+time picker labeled "Appointment reminder".

Duplicate-therapy alert: after extraction, group the medications by their `molecule` field;
if two or more DIFFERENT medications share a molecule, show a prominent amber banner at the
top: "⚠️ Heads up: [Brand A] and [Brand B] both contain [molecule]. Taking both may double
your dose — please check with your pharmacist." (This mirrors find_duplicate_therapy() in
scripts/match_drug.py.) The banner is informational, never blocking — Dawa flags, the human
decides.

Footer: persistent safety note: "Dawa organizes what your doctor prescribed. It never
provides medical advice. Verify with your pharmacist." + primary button "Confirm & build
my schedule" (disabled until every medium/low card is confirmed or edited).

On confirm: set medications to 'confirmed', prescriptions to 'confirmed', call the
generate-schedule function (next prompt), navigate to Today tab with a success toast
showing the number of scheduled doses.
```

## Prompt 6 — Schedule generator + Today screen

```
Create a "generate-schedule" edge function: for each confirmed home medication, generate
doses rows from start_date (today by default) for duration_days (or 30 days if ongoing):
- 1x/day → 09:00 (or 21:00 if timing=evening)
- 2x/day → 09:00 and 21:00
- 3x/day → 08:00, 14:00, 20:00
- 4x/day → 08:00, 12:00, 16:00, 20:00
- with_meals → 08:00, 13:00, 19:00 capped at frequency_per_day
Clinic medications get a single dose row at the chosen appointment datetime, flagged
type 'appointment'.

Build the Today tab: a vertical timeline of today's doses grouped by time. Each dose
card: med name, strength, big "✓ Took it" button and smaller "Skip" link. Taken doses
turn green with a checkmark and taken_at time; missed times (past + still upcoming
status) turn red with "Missed" after a 60-minute grace period. Top of screen: adherence
ring showing % of today's doses taken. Add a subtle confetti animation when all of
today's doses are taken.
```

## Prompt 7 — Meds + History tabs

```
Meds tab: list of active medications grouped by prescription. Each row: name, strength,
dosing summary (e.g. "2x daily · 5 days left"), adherence % for that med, and its
confidence badge. Tapping opens details with the original prescription photo.

History tab: chronological timeline of prescriptions (doctor, specialty, date, photo
thumbnail, med count). Tapping opens a read-only view. This is the patient's portable
medical record.
```

## Prompt 8 — Polish pass (do after everything works)

```
Polish pass:
1. App-wide: loading skeletons, error toasts with retry, offline-friendly messaging.
2. If extraction returns zero medications or the edge function errors: friendly error
   screen "I couldn't read this photo — try better lighting or a closer shot" with
   Retake button.
3. Add app icon and splash: minimal pill + checkmark glyph in the primary teal.
   (Simple geometric UI iconography only — no AI-generated illustrations anywhere.)
4. Add a small "How it works" onboarding (3 slides: Scan → Verify → Never miss a dose)
   shown on first launch.
5. Accessibility: check contrast, tap target sizes, and font scaling.
```

---

## Build order & gates

| # | Prompt | Gate before next |
|---|---|---|
| 1 | Skeleton | 4 tabs navigate, design looks clean |
| 2 | Schema + CSV import | drug_dictionary has 5,763 rows |
| 3 | Scan | photo uploads, row created |
| 4 | Extraction fn | rx1 photo → Rixathon extracted, matched, setting=clinic |
| 5 | Review screen | confidence colors correct; low requires manual entry |
| 6 | Schedule + Today | confirm → doses appear at right times; Took-it works |
| 7 | Meds + History | data displays |
| 8 | Polish | no dead ends, demo-ready |

After Prompt 4 and again after Prompt 6: run all 3 fixtures and append results to
`docs/OCR-TEST-LOG.md`.
