# Submission Narrative — DRAFT v1

> Structure follows the 5 beats judges review: problem, solution, build process,
> beneficiaries, vision. Title follows the showroom pattern "Name: what it does for whom".
> ⚠️ Update [bracketed] items after the build; keep all claims TRUE to what was built.

## Title

**Dawa: The Agent That Turns Handwritten Prescriptions into Managed Treatment Plans**

## Problem (Impact — 30%)

In Lebanon and across the Arab world, a visit to the doctor ends with a handwritten
prescription — often listing 10–20 medications for chronic patients. From that moment,
the patient is on their own: decipher the scrawl, remember every dose time, track what
was taken, and keep a paper trail of their medical history. The result is one of
healthcare's most expensive silent failures: **medication non-adherence**. The WHO found
that in developed countries, adherence among patients with chronic diseases averages only
50% — and that it is *even lower* in developing countries (WHO, *Adherence to Long-Term
Therapies: Evidence for Action*, 2003). The result is preventable hospitalizations,
especially among elderly polypharmacy patients.
<!-- ✅ VERIFIED 2026-07-15 against who.int — exact quote and links in docs/REFERENCES.md -->


We tested this with real prescriptions: one real chronic patient's form listed ~20
medications with dosing scribbled in Arabic shorthand. No elderly patient can manage
that safely with memory and paper.

## Solution

Dawa is an agentic AI companion that takes over the moment the doctor hands you the paper:

1. **Perceive** — snap a photo of the prescription (and optionally the medicine boxes)
2. **Understand** — an AI vision model extracts every medication into structured data
3. **Verify** — each name is fuzzy-matched against the **official Lebanese Ministry of
   Public Health drug registry (5,763 registered medications, published 10 July 2026)**;
   results are confidence-scored, and clinician-administered treatments (IV/biologics) are
   auto-classified apart from home medications
4. **Confirm** — the patient reviews a color-coded checklist (🟢 verified / 🟡 confirm /
   🔴 illegible → manual entry). Dawa never acts on uncertain data — a design principle,
   not a limitation
5. **Act** — the agent autonomously builds the dosing calendar and sends WhatsApp
   reminders at each dose time via an n8n automation; replying "TOOK" logs adherence
6. **Remember** — every prescription becomes part of a searchable medical history

Safety by design: **Dawa organizes what the doctor prescribed — it never diagnoses,
never recommends doses, and never schedules anything the patient hasn't confirmed.**

## How we built it (Technical Depth — 30%)

- **App:** Lovable Cloud (TypeScript/React + Supabase: storage, Postgres, edge functions)
- **AI pipeline:** vision extraction via the Lovable AI gateway (Google **Gemini 2.5 Pro**,
  temperature 0) with a strict JSON schema — separating literal transcription (`name_raw`)
  from normalized inference (`name_normalized`), per-field confidence, and hallucination
  guards ("never invent a medication"). We **chose the model by testing**: Gemini 2.5 Flash
  mis-read the handwriting badly (it split "Rixathon" and misread the strength, which our
  safety rule then correctly refused), so we upgraded to Gemini 2.5 Pro, which reads the same
  prescriptions cleanly — 83% high/medium confidence on a real 23-medication form
- **Official drug data — cross-verified across two MoPH sources:** we parsed the Lebanese
  MoPH's published `.xls` price registries (10,788 rows across the marketed + non-marketed
  lists) into a normalized 5,763-medication matching dictionary — brand, registered strengths,
  dosage form, administration setting, and official public price. We then enriched it against
  a *second* official MoPH source, the **Lebanon National Drugs Database**, adding the WHO
  **ATC therapeutic-class code and active ingredient** to 62% of entries (the price list has
  no molecule column). Everything is reproducible (`scripts/build_drug_dictionary.py`)
- **Molecule-level safety the paper can't provide:** knowing each drug's active ingredient
  lets the agent do two things a prescription slip cannot. It matches **generic prescribing**
  — write "Clopidogrel" and it resolves to the 18 registered brands that contain it — and it
  flags **duplicate therapy**: if a patient's plan contains both Galvus Met and Glucophage,
  the agent detects that both deliver metformin and raises a double-dosing alert
- **Accuracy engineering:** extraction alone isn't reliable on doctors' handwriting, so
  we built defense-in-depth: (1) name normalization that strips route/form noise so
  "Rixathon 500mg IV" matches the registered "RIXATHON"; (2) trigram fuzzy matching that
  snaps misread names onto real registered drugs — it corrected "Doxycline" → DOXYCYCLIN
  and even "Magni B6" → MAGNE B6; (3) strength validation against the registry's known
  dosages; (4) confidence gating that routes uncertain reads to human confirmation;
  (5) structured dosing pickers instead of trusting illegible Arabic dosing shorthand
- **Safety rules we found by testing, not by guessing:** (1) an illegible scrawl reading
  "Carbomax" fuzzy-matched **CABOTAX — cabazitaxel, a chemotherapy drug** — at 0.80
  similarity. Suggesting chemotherapy for an unreadable word is unacceptable, so
  clinician-administered drugs now require a near-exact 0.95 match or the app refuses to
  guess. (2) A real neurology prescription orders **Octagam (IVIG) 35g/day for 5 days** — an
  inpatient infusion; our first classifier read it as a home medication and would have set
  **daily pill alarms for a hospital infusion.** Testing caught it, and a two-tier
  clinician-administration classifier now routes it (and 110 other injectables) to the
  appointment flow instead. Dawa would rather say "I can't read this" than be confidently wrong.
- **Regression testing:** real Lebanese prescriptions — a clean 1-med, a messy 3-med, a
  20-medication chronic-patient form, plus oncology and neurology prescriptions — form a
  fixed suite of 31 assertions (`scripts/match_drug.py`) run after every pipeline change,
  currently **31/31 passing**, including illegible scrawls that must NOT resolve to any drug,
  clinic-setting checks for four chemotherapy/biologic drugs, generic-name resolution, and
  duplicate-therapy detection. Across a wider dry run of
  14 real photos (33 medication lines) the pipeline produced **zero hallucinated medications**,
  and two non-prescription medical reports correctly returned no medications at all.
  <!-- ⚠️ update these numbers if cases change; never overstate -->
- **Independent validation:** the official registry confirmed our readings of the real
  prescriptions exactly — EUTHYROX 150mcg, GALVUS MET 50mg/1000mg, and RIXATHON 500mg
  registered as "concentrate for solution for infusion", which is precisely why Dawa
  classifies it as a clinic treatment instead of scheduling home alarms
- **Automation:** n8n workflow polls the dose schedule and delivers WhatsApp reminders
  (Twilio); patient replies update adherence in real time

## Who benefits

- **Elderly and chronic patients** juggling 5–20 daily medications — the users we built
  the 20-med test case around
- **Family caregivers** who currently manage parents' medication by phone calls and hope
- **Patients anywhere paper prescriptions dominate** — the Arab world, and most of the
  Global South

## Vision

Today: one patient, one photo, zero missed doses. Next: medicine-box barcode scanning
for perfect identification and expiry tracking; Arabic voice reminders for low-literacy
users; caregiver dashboards; pharmacy integrations for refills; and an anonymized
adherence dataset that helps health systems understand where treatment actually breaks
down. Dawa aims to be the default layer between the prescription and the patient across
the region — supporting the preventive-health goals of Vision 2030.

---

## Pre-submission checklist (from docs/GRADING.md)

- [ ] All [brackets] resolved with real, true numbers
- [ ] Demo video shows the agent working end-to-end (photo → extraction → confirm →
      WhatsApp reminder fires → adherence logged)
- [ ] Screenshots are real app captures only — zero AI-generated images
- [ ] Title/narrative reviewed against rubric checklist
- [ ] Resume PDF + headshot ready
- [ ] Submitted EARLY on July 20
