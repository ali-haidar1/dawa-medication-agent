# Dawa — Kanz AI Hackathon 2026 (deadline: submit July 20)

Dawa (دواء) is an agentic medication app: photo of a handwritten prescription → AI vision
extraction → verification against the official Lebanese MoPH drug registry → patient
confirms a color-coded checklist → dosing schedule + adherence tracking. Ali's goal is
**1st prize**; validate all work against `docs/GRADING.md` (Impact 30% + Tech Depth 30%).

> **STATE (2026-07-18): the app is FULLY WIRED and live — no mocks anywhere.**
> Backend on Ali's own Supabase; the frontend calls it end to end. Two input modalities
> work: **photo** (prescription OR medicine box) and **natural language** (the advisor adds
> a medication after registry verification). What remains is **filming + submission
> materials**, not building. See "What's left" below.
>
> ⚠️ **2026-07-18: a Supabase pause WIPED the database.** Fully recovered the same day
> (see `docs/SESSION-LOG-2026-07-18.md` §5). **Do not pause the project again.**
> The database is now reproducible from `supabase/migrations/`.

## Read first, in order
1. `docs/SESSION-LOG-2026-07-18.md` — **everything built in the last two days**, the
   demo audit, the DB-wipe incident + recovery, and all verification numbers
2. `docs/OCR-TEST-LOG.md` — **the engineering story**: every model decision + all 9 bugs
   found by testing. This is the Technical Depth material.
3. `submission/demo-script.md` — the film scenario (plan of record, **v5**)
4. `docs/HANDOFF.md` — strategy/context dump (§7 "not done" is STALE)
5. `app/README.md` — frontend map · `app/DESIGN.md` — design system
6. `docs/GRADING.md` — the rubric

## Live infrastructure
- **Supabase project `rqrgsquxwwdstautgotn`** ("Dawa"). Access via the **Supabase MCP**
  (tools appear a moment after session start; a stale session may need a restart).
- Deployed: schema · `drug_dictionary` (5,763 rows, checksum-verified) ·
  `match_drug_brand` / `match_drug_molecule` / `difflib_ratio` / `dose_slots` /
  `confirm_prescription` / `rebuild_medication_doses` RPCs · `demo_extractions`
  (**7** vision replays) · edge function **`extract-prescription` v6, ACTIVE,
  verify_jwt=true** (v6 = medicine-box photos are valid input).
- **`supabase/migrations/` holds all 12 migrations** — rebuild the DB from files if it is
  ever lost again (recovery runbook: `supabase/README.md`).
- `app/.env.local` + `app/server/.env` already point at it (both gitignored).
- ⚠️ `GEMINI_API_KEY` edge secret is UNVERIFIED since the wipe (replays don't exercise it).
  If a live scan errors "secret is not set", re-add it in the dashboard.
- **No git repo yet.** Days of prize-critical work exist as loose files — `git init` is
  cheap insurance; offer it. (The 2026-07-18 wipe was survived only because migrations
  were recoverable from session transcripts. Don't rely on that twice.)

## Repo map
- `app/` — Vite + React 19 + TS strict + Tailwind v4. Calendar-first home, 4 tabs
  (Settings · Meds · **Calendar** raised centre · Scan · AI Advisor). EN/AR full RTL.
- `app/src/lib/api.ts` — **the only data module**; real Supabase calls (no mocks left).
- `app/src/demo/autopilot.ts` — hands-free demo tour + teleprompter (see below).
- `data/drug-dictionary.csv` — 5,763 meds, official MoPH registry (+ ATC/ingredient
  enrichment from the MoPH National Drugs DB, 62% coverage — an honest, documented gap).
- `scripts/match_drug.py` — **THE SPEC** for matching. The SQL mirrors it; never let them
  drift (that was Bug #6). `scripts/capture_extraction.py` → real Gemini captures;
  `scripts/seed_demo_extractions.py` → stages them for replay.
- `assets/prescriptions/` — 14 real photos (**contain real patient/doctor names — blur
  before publishing anything**) + `curated/` benchmark fixtures with `groundtruth.json`.
- `supabase/` — schema.sql + edge function source + deploy order.

## Hard rules
- `app/src/lib/types.ts` — never edit. `app/.env.local`, `app/server/.env`, `KEYS.md` —
  never touch (already configured).
- UI never calls networks/Supabase/LLMs directly — everything through `app/src/lib/api.ts`.
- Every UI string goes through `src/lib/i18n.tsx` (add BOTH en + ar; TS enforces the pair);
  logical CSS only (`ps-/ms-/border-s/start-`) — the app is fully RTL.
- The AI Advisor may only change data after explicit user confirmation (safety invariant),
  and is deliberately rule-based + grounded in DB rows so it cannot invent a drug.
- **One rule, one implementation.** Matching logic lives in `match_drug.py` and is mirrored
  in SQL; noise tokens, thresholds and gates must change in BOTH, together.
- Keep `cd app && npm run build` green (strict TS, no `any`).
- Never overstate a claim a judge can check. Currently NOT claimable: n8n/WhatsApp delivery
  (never wired — the channel toggle exists, delivery does not).

## Run / verify
- Dev: `cd app && npm run dev` (launch config `dawa-dev`) → http://localhost:5173
- **Matcher spec: `python scripts/match_drug.py` → 38/38.** Re-run after ANY pipeline change.
- **Deployed SQL parity: 23/23 brand cases** (call `match_drug_brand` per case). SQL and
  Python must agree — if they don't, that's Bug #6 returning.
- Demo film: `http://localhost:5173/?demo=1` → **Space** (Esc aborts). Needs a ≥1280px
  window and a FOREGROUND tab (see "Filming rules"). Autopilot v5 = 12 steps: empty
  calendar → paclitaxel scan (purple + appointment) → **claritin box scan (cabinet)** →
  chat-add Panadol → grounded Q&A → calendar/meds/settings pass → AR flip → banner.
- Browser-pane screenshots time out on this machine — verify visuals with text tools
  (`read_page`, `javascript_tool`) or the chrome-devtools MCP.
- Autopilot runs create real `scans/%` prescriptions — delete them afterwards or they
  pollute the Meds list.

## Safety invariants (verified — do not regress)
1. **Clinic meds never get daily doses** — `confirm_prescription` filters `setting='home'`.
   Chemo/biologics get an appointment instead, now VISIBLE on the calendar as a purple
   appointment entry (`getAppointmentsRange`). Asked to give chemo home alarms: refuse —
   the paclitaxel fixture's own Arabic reads «بالوريد أسبوعياً» (IV, weekly) and renders
   on screen, so daily alarms would contradict the photo an Arabic-reading judge can see.
2. **High-risk drugs need near-exact matches** — clinic-setting OR ATC L01 require ≥0.95.
3. **Short readings need near-exact matches** — <6 chars require ≥0.95 (Bug #9): a fragment
   scores like a misspelling (SAPOF→SAPOFEN 0.833 vs DOXYCLINE→DOXYCYCLIN 0.842), but a
   short *legible* reading matches exactly (CURAM→1.00).
4. **Match the paper, not the model's guess** — query `name_raw`, never the model's
   `name_normalized` (Bug #9: that laundered an inference into a 🟢 "verified" badge).
5. **Doses are never back-dated** — confirming at 21:00 must not create an 08:00 dose that
   instantly reads "Missed".

## Filming rules (learned the hard way)
- **ONE tab** on `/?demo=1` — two tabs arm two tours and scan everything twice.
- The tab must be **VISIBLE**; hidden tabs throttle timers to ~1/min and the tour crawls.
- **Never edit source while a demo/film is on screen** — saving `i18n.tsx` triggers a full
  Vite reload that wipes chat history and looks exactly like a crash.
- Film **before ~19:00 Beirut** so same-day doses exist (doses are never back-dated).
- Reset between takes: wipe + `supabase/seed/demo-history-seed.sql`;
  `demo-state-restore.sql` brings back the 175-dose adherence state for screenshots.

## Demo data
- **Film start state** (what the DB should hold before a take): EMPTY calendar + 2 finished
  courses in History (AUGMENTIN 625mg, ADVIL 200mg) — `supabase/seed/demo-history-seed.sql`.
- **Screenshot state** (filled adherence month): `supabase/seed/demo-state-restore.sql`
  restores 1 prescription · 3 meds · 175 doses · 14 days of ~88% adherence. Every clinical
  field came from the real registry via `match_drug_brand` — nothing typed by hand.
- **7 vision replays** in `demo_extractions`: rx1, rx2, rx3, extra_paclitaxel,
  **claritin_box**, sa_polyclinic_scrawl (Bug #9 repro — never film it), Demo.jpg.

## What's left (priority order)
1. **Rewrite `submission/NARRATIVE.md`** — pre-app draft, has `[bracketed]` placeholders and
   a claim that was false when written (box-photo fusion). Box scanning is REAL now, so it
   can finally be claimed honestly. It also predates chat-add, History/Cabinet and the
   9-bug engineering story. **Highest-leverage remaining work.**
2. **Film it** (Ali) — see "Filming rules" above.
3. **Screenshots for what the v5 film cut**: amber/red confirm screen (scan rx2), warnings
   banner + 24-med review (scan rx3), filled adherence month (restore the snapshot).
   Real app captures only — AI-generated images are auto-penalized by the rubric.
4. Resume PDF + real headshot (Ali).
5. WhatsApp live test (~20 min Meta setup) to unlock the delivery claim — `n8n/README.md`.
6. `git init` (still not a repo).
