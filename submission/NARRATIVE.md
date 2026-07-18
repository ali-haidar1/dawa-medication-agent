# Submission Narrative

> Structure follows the 5 beats judges review: problem, solution, build process,
> beneficiaries, vision.
> **Every claim here is true of the built system as of 2026-07-18 and is checkable** —
> against `scripts/match_drug.py` (38/38), the deployed Supabase pipeline (27/27 parity),
> and `docs/OCR-TEST-LOG.md`, which records each finding with its evidence.

## Title

**Dawa: The Agent That Turns Handwritten Prescriptions into Managed Treatment Plans**

## Problem

In Lebanon and across the Arab world, a visit to the doctor ends with a handwritten
prescription — often 10–20 medications for a chronic patient. From that moment the patient
is alone with it: decipher the scrawl, remember every dose time, track what was taken, keep
the paper trail. The result is one of healthcare's most expensive silent failures,
**medication non-adherence**. The WHO found adherence among chronic-disease patients in
developed countries averages only **50%**, and is *lower* in developing countries (WHO,
*Adherence to Long-Term Therapies: Evidence for Action*, 2003). The cost is preventable
hospitalization, and it lands hardest on elderly polypharmacy patients.

This is not abstract for us. One of the real prescriptions we built against lists **24
medications** on a single form, dosing scribbled in Arabic shorthand. No elderly patient
manages that safely with memory and paper.

## Solution

Dawa is an agentic companion that takes over the moment the doctor hands over the paper.

1. **Perceive** — photograph the prescription. A medicine box or bottle works too; the
   agent recognizes it as a different kind of document and extracts that one product.
2. **Understand** — an AI vision model extracts every medication into structured data,
   deliberately separating *what is written on the paper* (`name_raw`) from *what the model
   thinks it means* (`name_normalized`). That distinction turned out to matter enormously
   (see Bug #9 below).
3. **Verify** — every name is matched against the **official Lebanese Ministry of Public
   Health drug registry — 5,763 registered medications, published 10 July 2026**. Results
   are confidence-scored, and clinician-administered treatments (IV infusions, biologics,
   chemotherapy) are classified apart from home medications.
4. **Confirm** — the patient sees only what the agent is *unsure* about: a color-coded
   checklist (🟢 verified · 🟡 please confirm · 🔴 couldn't read — type it yourself).
   Everything already verified collapses into a single line. **Dawa never acts on uncertain
   data** — a design principle, not a limitation.
5. **Act** — the agent builds the dosing calendar itself: a course becomes doses at real
   clock times, and adherence is tracked with one tap per dose.
6. **Converse** — the patient can also just *say* it: *"I'll take Panadol every 4 hours from
   8am to 8pm for 5 days, add me reminders."* The advisor verifies the name against the same
   registry, proposes an exact schedule, and **waits**. Nothing is written without a tap.

**Safety by design: Dawa organizes what the doctor prescribed. It never diagnoses, never
recommends a dose, and never schedules anything the patient hasn't confirmed.**

## How we built it

**Stack.** A local Vite + React 19 + TypeScript (strict) app, fully bilingual EN/AR with
right-to-left layout, on Supabase — Postgres, storage, and a Deno edge function that runs
the pipeline. The UI is built for elderly hands: ≥16px text, ≥44px targets, one decision per
screen, a calendar as the home screen.

**Vision, and choosing the model by testing rather than by reputation.** Extraction runs at
temperature 0 against a strict JSON schema with explicit anti-hallucination rules. We tried
four models on the same real prescriptions:

- **Gemini 2.5 Flash** mangled the handwriting — it split "Rixathon" and misread the
  strength. Notably, our safety rule *correctly refused* its bad read rather than guessing.
- **Gemini 2.5 Pro** read them cleanly, but has **no free-tier quota**, so it isn't
  deployable for this project.
- **Gemini 3.5 Flash** (deployed) matches Pro's accuracy — 19 of 24 medications verified on
  the dense form — and, crucially, **fails safe**: illegible lines fall through to manual
  entry instead of becoming confident guesses.
- **Llama-4-Scout (Groq)** was fast and **rejected**: on a prescription containing exactly
  one drug it invented a second, and on another it invented *Litalir* — a chemotherapy
  agent. Speed is worthless if the agent hallucinates medication.

**Official drug data, cross-verified across two MoPH sources.** We parsed the MoPH's
published `.xls` price registries (**10,788 rows** across marketed and non-marketed lists)
into a normalized **5,763-medication** dictionary: brand, registered strengths, dosage form,
administration setting, public price. We then enriched it against a *second* official source,
the **Lebanon National Drugs Database**, adding the WHO **ATC therapeutic class and active
ingredient** to **62%** of entries — the price list has no molecule column. The remaining 38%
are mostly non-marketed drugs; we document the gap rather than paper over it. Everything is
reproducible (`scripts/build_drug_dictionary.py`).

**Molecule-level safety the paper cannot provide.** Knowing each drug's active ingredient
lets the agent do two things a prescription slip can't: resolve **generic prescribing**
(write "Clopidogrel" and it resolves to the registered brands containing it), and flag
**duplicate therapy** — if a plan contains both Galvus Met and Glucophage, the agent detects
that both deliver metformin and raises a double-dosing alert. It also cross-checks the
prescribed **strength** against the registry: on a real form, "Lipanthyl 200mg" was flagged
because the matched product is registered at 160mg and 145mg.

**One rule, one implementation.** `scripts/match_drug.py` is the executable specification —
normalization, thresholds (≥0.92 verified, 0.82–0.92 confirm, below that refuse), and every
safety gate. The database mirrors it exactly, and a parity suite runs both. That discipline
exists because we violated it once, and it cost us (Bug #6).

**Nine bugs found by testing — the ones with patient-safety consequences:**

1. **Chemotherapy false match.** The illegible scrawl "Carbomax" fuzzy-matched **CABOTAX
   (cabazitaxel, chemotherapy)** at 0.80. → Clinician-administered drugs now require a
   near-exact 0.95 match or the agent refuses to suggest anything.
2. **An IVIG infusion classified as a home pill.** A real neurology prescription orders
   **Octagam 35g/day for 5 days** — an inpatient infusion. Our first classifier read it as a
   home medication and **would have set daily pill alarms for a hospital infusion.** → A
   two-tier classifier now routes it, and 110 other injectables, to the appointment flow.
3. **Oral chemotherapy slipped the gate.** "Traxol" matched **TAXOL (paclitaxel)** at 0.91;
   because that entry was classified `home`, the clinic gate never fired. → The gate now
   covers **any ATC L01 antineoplastic**, oral included.
4. **The deployed matcher silently disagreed with its own specification.** The database
   scored with trigram similarity while the spec scored with Ratcliff–Obershelp; the
   thresholds had been derived for the latter and copied across as if the scales matched.
   Real misreading-corrections were being refused in production. → We ported the spec's
   scoring into the database exactly (it reproduces the reference to four decimal places)
   and demoted trigrams to indexed candidate *retrieval*. **The fix also revealed that the
   chemotherapy gate had never actually fired in production** — the bad match had been
   getting rejected by a different rule, so the safety feature only *appeared* to work.
5. **The pipeline was verifying the model's guess, not the paper.** The matcher queried the
   model's *normalized* name, so when it read the scrawl "Doxycline" and inferred
   "Doxycycline", the registry confirmed **the inference** and the app displayed a green
   "verified against drug database" badge. The registry had never seen the handwriting. The
   same path turned the fragment "Sapof" into *Sapofen* and the two letters "at" into
   *Atrovent*, at high confidence. → The agent now matches **what is written**, so the
   *matcher* performs the correction and reports it honestly as amber: *"DOXYCYCLIN — you
   wrote 'Doxycline' — please confirm."* Safer, and more truthful about who corrected what.
6. **Short readings are fragments, not misspellings.** Once we matched raw text, a new
   problem appeared: a fragment scores like a misspelling (SAPOF→SAPOFEN 0.833 vs
   DOXYCLINE→DOXYCYCLIN 0.842), so no threshold separates them. → Length does: a short
   reading that is genuinely legible matches *exactly* (CURAM→1.00). Readings under six
   characters now require a near-exact match.
7. **Back-dated doses blamed the patient.** Confirming a prescription at 21:00 generated an
   08:00 dose *for that same morning*, which the app immediately displayed as "Missed."
   → The generator never schedules a dose in the past.
8. **A raw database value reached the screen.** The mock data only ever produced four timing
   values; the real model emits six, so a medication the agent *had* read displayed an
   untranslated `before_meals` and looked unreviewed.
9. **A saved appointment vanished.** The clinic appointment date was written to the database
   and read back by nothing. → Appointments now render on the calendar in their own right —
   while clinic medications still receive **no daily doses**.

**Regression testing.** Real Lebanese prescriptions — a clean single-medication form, a
messy three-medication form, a 24-medication chronic-patient form, plus oncology and
neurology prescriptions — form a fixed suite of **38 assertions** run after every pipeline
change, currently **38/38**, including illegible scrawls that must resolve to *nothing*,
clinic-classification checks for six chemotherapy/biologic drugs, generic-name resolution,
and duplicate-therapy detection. A **27-case parity suite** runs the same cases against the
deployed database so the two implementations cannot drift apart again.

**On hallucination, precisely.** Across a dry run of 14 real photos (33 medication lines),
extraction produced **zero fabricated medications**, and two non-prescription medical reports
correctly returned none at all. We are deliberate about the wording: the vision model *can*
still expand an abbreviation into a plausible brand name (Bug #5 above) — what we can state
is that **the pipeline no longer surfaces an invented drug to the patient**, because
verification runs against the written text and refuses fragments.

**Independent validation.** The official registry confirmed our readings exactly — EUTHYROX
150mcg, GALVUS MET 50mg/1000mg, and RIXATHON registered as "concentrate for solution for
infusion", which is precisely why Dawa routes it to an appointment instead of home alarms.

## Who benefits

- **Elderly and chronic patients** juggling 5–20 daily medications — the users behind the
  24-medication test case, and the reason the interface asks as little as possible.
- **Family caregivers** who currently manage a parent's medication by phone call and hope.
- **Patients wherever paper prescriptions dominate** — the Arab world and much of the Global
  South, where the prescription is handwritten and the pharmacy record is a plastic bag.

## Vision

Today: one patient, one photo or one sentence, a schedule they can actually follow. Next:
barcode scanning for exact product identification and expiry tracking; Arabic voice
reminders for low-literacy users; a caregiver view for families managing a parent remotely;
pharmacy integration for refills; and, in aggregate and anonymized, a picture of where
treatment actually breaks down — data health systems currently do not have. Dawa aims to be
the default layer between the prescription and the patient across the region, supporting the
preventive-health goals of Vision 2030.

---

## Claims we deliberately do NOT make

- **WhatsApp reminder delivery.** An n8n workflow exists in the repository and is wired to
  the dose schedule, but a message has never been delivered to a real phone. Until it has,
  we claim in-app reminders only.
- **"The AI never hallucinates."** It can. Our claim is narrower and testable: the
  verification pipeline refuses to surface a medication it cannot confirm against the
  official registry.
- **Diagnosis or dosing advice.** Out of scope by design, permanently.

## Pre-submission checklist (from docs/GRADING.md)

- [x] Every number in this narrative verified against the code/tests on 2026-07-18
- [ ] Demo video shows the agent working end-to-end (photo → verify → confirm → schedule →
      reminder → "took it")
- [ ] Screenshots are real app captures only — zero AI-generated images
- [ ] Doctor/patient names blurred in every published frame
- [ ] Resume PDF + headshot ready
- [ ] Submitted EARLY on July 20
