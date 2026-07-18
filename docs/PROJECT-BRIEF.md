# Project Brief — Medication Agent (working name: "Sahha" / "Dawa" — TBD)

> Locked on 2026-07-14. Event: Kanz AI Hackathon, **July 15–22, 2026** (6–9pm KSA).
> Goal: **1st prize** → Gold tier ≥85 per docs/GRADING.md.

## One-liner (Originality framing — never say "reminder app")

**The agent that turns a handwritten prescription into a managed treatment plan.**
Snap your prescription and your medicine boxes → the agent reads them, cross-verifies,
builds your exact dosing schedule, fires alarms, tracks adherence, and archives your
medical history.

## The agentic loop (this is the pitch skeleton)

1. **Capture** — photo of prescription and/or medicine box
2. **Understand** — AI vision (Gemini 2.5 Pro via Lovable AI) extracts drugs, doses, frequency, duration → structured JSON
3. **Verify** — fuzzy-match against a real drug dictionary + cross-check box vs prescription
4. **Confirm** — human-in-the-loop screen with confidence colors (🟢 high / 🟡 check / 🔴 type it)
5. **Act** — agent auto-builds the dosing calendar + timed alarms (autonomous action)
6. **Track** — ✅ Took it / ❌ Missed → adherence record; every visit archived into medical history

## OCR reliability strategy (the make-or-break technical depth)

Validated on 3 real Lebanese prescriptions (2026-07-14):
- Drug names are written in **Latin script** even on Arabic forms → tractable for vision LLM
  (read "Rixathon 500mg IV", "Plavix 75", "Euthyrox 150" etc. successfully)
- Messy 20-med prescription: ~75% confident extraction — confirm step is MANDATORY
- Arabic dosing scrawls: unreliable → user picks frequency from structured options instead

Defense-in-depth pipeline (ranked by impact):
1. **Vision LLM (Claude), not classic OCR** — context-aware handwriting reading
2. **Drug-dictionary fuzzy matching** — constrain output to real drugs; "Doxycline" → Doxycycline ⭐ accuracy multiplier
3. **Structured JSON + per-field confidence** — drives the confirm UI
4. **Medicine box/bag capture** — printed text + barcode = near-perfect ID; cross-verify vs prescription; unlocks expiry tracking & medicine cabinet
5. Context clues (doctor specialty, dose plausibility validation)
6. Image preprocessing (guide frame, deskew, contrast, blur rejection)
7. **Human confirm before any action** — safety feature AND judge-pleasing design

## Two medication modes (from real prescription analysis)

- 🏠 **Home meds** (oral, recurring) → schedule + daily alarms + adherence
- 🏥 **Clinic treatments** (e.g., IV infusions like Rixathon) → appointment + reminder + history entry
- The agent **classifies** each med and routes to the right flow (agentic reasoning moment)

## Safety framing (say this in the demo, verbatim idea)

> "It never diagnoses or recommends doses. It faithfully organizes what the doctor already
> prescribed — and the patient confirms before anything is scheduled."

## Scope

**MVP (build first, must be flawless):**
- Photo → Claude extraction → dictionary match → confidence-colored confirm screen
- Auto-generated dosing schedule + alarms/timeline
- "I took it / missed" adherence tracking

**Stretch (only if MVP is solid):**
- WhatsApp reminders via n8n (Technical Depth points — Day 5 curriculum fit)
- Medicine cabinet + expiry tracking (from box scans)
- Multi-receipt medical history timeline
- Arabic voice reminders (Day 4 fit)

**Cut (do not build):** doctor integrations, insurance, multi-user accounts, diagnosis features.

## Demo strategy

- **Live/video demo uses a CLEAN prescription** (like the Rixathon one) — reliable wow
- **Show the messy 20-med prescription as the story hook** ("this is what a chronic patient
  in Lebanon gets") → then the clean organized schedule. The contrast is the emotional peak.
- Film the FULL loop working: snap → extract → confirm → alarm fires → tap "I took it"
- Real screenshots only — zero AI-generated imagery (auto-detected penalty)

## Open decisions (blocking the build plan)

1. **Build tool:** Lovable (no-code, fastest polish) vs Replit (code control) — leaning Lovable
2. **Reminder channel for demo:** in-app alarms vs WhatsApp via n8n — n8n scores more depth

## Key event dates

| Date | Milestone |
|---|---|
| Jul 15 | Day 1 — opening, first build |
| Jul 16 | Day 2 — Data & Claude techniques |
| Jul 17 | Day 3 — presentations & visuals |
| Jul 18 | Day 4 — voice, avatar, security |
| Jul 19 | Day 5 — automation (n8n) & music |
| **Jul 20** | **Day 6 — SUBMISSION DAY** |
| Jul 21 | Day 7 — judging |
| Jul 22 | Day 8 — winners announced |

## Key links

- Grading: https://try.ka.nz/ai/grading → docs/GRADING.md
- Showroom (competition): https://try.ka.nz/ai/ → docs/COMPETITIVE-INTEL.md
- Hackathon: https://try.ka.nz/hack · Submit: https://try.ka.nz/hack/submit
- Organizer contact: contact@ka.nz
