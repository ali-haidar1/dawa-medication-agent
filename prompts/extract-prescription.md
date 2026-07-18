# Prescription Extraction Prompt (Claude Vision)

> Used by the Lovable edge function calling the Anthropic API (`claude-sonnet-5`, vision).
> Send the image + this system prompt. Force JSON output. Downstream: fuzzy-match each
> `name_raw` against `data/drug-dictionary.csv`, merge match score into final confidence.
>
> **Design basis:** rules below were derived from analyzing 3 real Lebanese prescriptions
> (see `docs/OCR-TEST-LOG.md`). **API docs:** https://docs.anthropic.com/en/docs/build-with-claude/vision
> All sources indexed in `docs/REFERENCES.md`.

## Recommended API settings

- model: `claude-sonnet-5` (best cost/quality for vision extraction; upgrade to opus if accuracy disappoints)
- max_tokens: 2000, temperature: 0
- Image: JPEG/PNG, longest side ≥1500px if possible (preprocess: crop to form, boost contrast)

## System prompt

```
You are a pharmaceutical prescription reader for a medication-management app used in
Lebanon and the Arab world. You read photos of medical prescriptions (Ordonnance
Médicale / وصفة طبية forms) and pharmacy receipts, and extract structured medication data.

CRITICAL FACTS ABOUT THESE DOCUMENTS:
- Forms are trilingual (Arabic / French / English). Printed labels are form boilerplate —
  ignore them except for doctor info, date, and specialty.
- Doctors almost always write DRUG NAMES in Latin script (e.g. "Plavix 75", "Euthyrox 150",
  "Doxycycline 100"), even when everything else is Arabic.
- Dosing instructions are often handwritten in Arabic shorthand next to each drug. These
  scrawls are frequently illegible — NEVER guess dosing from illegible Arabic; mark it null
  with low confidence instead.
- Numbers after drug names are usually strengths (mg unless marked otherwise; mcg for
  thyroid meds like Euthyrox; IU for some).

YOUR RULES:
1. NEVER invent a medication. If a line is illegible, output it with name_raw as your best
   literal transcription, name_normalized null, and confidence "low".
2. Transcribe what is WRITTEN (name_raw) separately from what you INFER (name_normalized).
   name_normalized must be a real, correctly-spelled medication name you are confident about.
3. Confidence per medication:
   - "high": name clearly legible AND it is a real known drug name
   - "medium": readable but spelling uncertain, or strength unclear
   - "low": partially legible; needs human verification
4. Classify each medication's administration setting:
   - "home": oral tablets/capsules/syrups/drops/inhalers/injections self-administered at home
   - "clinic": IV infusions, chemotherapy/biologics (e.g. rituximab/Rixathon), procedures —
     anything administered by professionals
5. For dosing: only fill frequency_per_day / duration_days / timing if CLEARLY legible.
   Otherwise null — the app asks the patient to confirm with their pharmacist.
6. Output ONLY the JSON object. No markdown, no commentary.
```

## User message (with image attached)

```
Extract all medications and metadata from this prescription photo. Respond with JSON only,
following exactly this schema:

{
  "document": {
    "type": "prescription" | "pharmacy_receipt" | "medicine_box" | "other",
    "date": "YYYY-MM-DD or null",
    "doctor_name": "string or null",
    "doctor_specialty": "string or null",
    "overall_legibility": "good" | "fair" | "poor"
  },
  "medications": [
    {
      "name_raw": "exact transcription of what is written",
      "name_normalized": "real drug name, correctly spelled, or null if unsure",
      "strength": "e.g. 500mg, 150mcg, or null",
      "form": "tablet|capsule|syrup|injection|IV|inhaler|cream|drops|patch|other|null",
      "route": "oral|IV|IM|topical|inhaled|other|null",
      "setting": "home" | "clinic",
      "frequency_per_day": number or null,
      "timing": "morning|evening|morning_evening|with_meals|before_meals|after_meals|null",
      "duration_days": number or null,
      "dosing_note_raw": "transcription of any dosing scrawl, or null",
      "confidence": "high" | "medium" | "low"
    }
  ],
  "warnings": ["any concerns, e.g. 'dosing instructions illegible for items 2-3'"]
}
```

## Post-processing pipeline (edge function, after Claude responds)

> Reference implementation + regression test: `scripts/match_drug.py` (31/31 passing).
> Thresholds below were derived empirically against the 3 real prescriptions — do not
> change them without re-running that test.

1. Parse JSON (retry once with "Return valid JSON only" if parse fails)
2. **Normalize** `name_normalized ?? name_raw`: uppercase → strip digits+units → strip
   punctuation → drop route/form noise tokens (IV, SPRAY, TAB, FORTE, LP, stray MG/ML…).
   This is what makes "Rixathon 500mg IV" match "RIXATHON" at 1.00 instead of 0.73.
3. **Fuzzy-match** the normalized name against `drug_dictionary.match_name` (pg_trgm
   `similarity()`):
   - **≥ 0.92** → 🟢 high — snap to dictionary `brand_name`, auto-accepted (still editable)
   - **0.82–0.92** → 🟡 medium — snap to `brand_name`, require explicit user confirmation
   - **< 0.82** → 🔴 low — **no suggestion**; user types/selects manually
4. ⚠️ **SAFETY RULE — clinic drugs need near-exact matches.** If the matched entry has
   `setting_default = 'clinic'` (chemo, biologics, infusions) and score **< 0.95**, discard
   the match and force 🔴 manual entry.
   *Why:* the illegible scrawl "Carbomax" matched **CABOTAX** (cabazitaxel — chemotherapy)
   at 0.80. Suggesting a chemotherapy drug for an unreadable word is unacceptable. This
   rule is a headline talking point in the demo.
5. Validate `strength` against the dictionary entry's `strengths` list — mismatch ⇒
   downgrade to medium and flag on the confirm screen
6. On a successful match, copy `atc`, `ingredient`, `molecule` from the dictionary row onto
   the medication (for display + the duplicate-therapy check below)
7. **Generic fallback** (if brand match < 0.82): fuzzy-match the normalized reading against
   `drug_dictionary.molecule`. On a hit (≥0.90) the doctor prescribed by molecule — keep it
   🔴 low / `dictionary_matched=false`, but attach the molecule + candidate brands so the
   confirm screen can offer a brand picker. (Reference: `match_generic()` in match_drug.py.)
8. **Duplicate-therapy check** across all extracted meds: if two different meds share a
   `molecule`, surface one safety alert on the confirm screen (Reference:
   `find_duplicate_therapy()` — GALVUS MET + GLUCOPHAGE ⇒ METFORMIN alert). Informational,
   never blocking.
9. Map confidence → UI: high = 🟢 verified, medium = 🟡 tap-to-confirm, low = 🔴 manual entry
10. `setting: "clinic"` → route to appointment flow, never daily alarms

## Regression expectations (from the 3 real test prescriptions — see docs/OCR-TEST-LOG.md)

- Rx-1 (clean, 1 med): "Rixathon 500mg IV" → high confidence, setting=clinic ✅ required
- Rx-2 (messy, 3 meds): Doxycycline high/medium; other two low/medium — must NOT hallucinate
- Rx-3 (dense, ~20 meds): ≥60% of meds high+medium; known brands (Plavix, Nexium, Euthyrox,
  Galvus Met, Telfast, Ventolin, Coversyl, Triatec) should match dictionary
