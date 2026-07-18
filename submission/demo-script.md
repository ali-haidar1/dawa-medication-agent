# Dawa — Demo film, FINAL SCENARIO (v5, 2026-07-17 — clean-OCR cut, target ≥90)

> **The arc: an empty life → a managed one, with ONE photo and ONE sentence.**
> Calendar starts with ZERO medications. ONE clean scan (extra_paclitaxel → the PURPLE
> clinic card + appointment + "0 daily doses" safety story), then the agent ADDS a
> verbally-prescribed drug in chat: "Panadol every 4 hours from 8 am to 8 pm for 5 days"
> → registry-verified → proposal (4×/day at 8·12·16·20) → confirm → 20 real doses. Then a
> full feature pass: grounded Q&A, ring + take-dose, month calendar, Meds provenance,
> Arabic RTL, push-banner finale. Filmed via the autopilot (`/?demo=1` + Space).
>
> v5 supersedes v4 (Ali): **no wrong-OCR beats on camera** — the misread/refusal cards
> (rx2) are out of the film; the scan shown is a clean high-confidence read. The
> misread-correction story moves to the narrative + screenshots. Exactly two data inputs,
> then "pass on all app features".

## ⛔ Prerequisites

1. Pipeline, confirm footer, warnings banner, chat-add intent: ✅ ALL BUILT & verified.
2. **DB reset before the take** — empty calendar + medication History (v5 start state):
   `delete from doses;`
   `delete from medications where prescription_id in (select id from prescriptions where status <> 'archived');`
   `delete from prescriptions where status <> 'archived';`
   The two archived History entries (AUGMENTIN 625mg — tappable GP prescription · ADVIL
   200mg — plain row) survive the wipe; if ever lost, re-run
   `supabase/seed/demo-history-seed.sql`. (Old seeded adherence state for screenshots:
   `supabase/seed/demo-state-restore.sql`.)
3. Window ≥1280px, tab FOREGROUND, **exactly ONE tab on `/?demo=1`** (two tabs = two
   tours = every prescription scanned twice; a localStorage lock now refuses the second
   tab, but don't rely on it).
4. **Film before ~19:00 Beirut** so today's 8:00 PM AUGMENTIN dose exists (doses are
   never back-dated) and the finale banner matches a real dose.
5. `rx2.jpg` in `app/public/demo/` = exact captured bytes (sha256 replay). ✅

## The beats (teleprompter narration is in the autopilot, verbatim — 10 steps)

1. **Empty calendar** — WHO adherence stat; her phone on day one: nothing. One paper
   prescription + one phone instruction from the doctor.
2. **Scan extra_paclitaxel** — photo is the entire input; AI vision → verified against
   the official MoPH registry (5,763 medications). A clean, high-confidence read.
3. **The purple card** — autopilot opens the settled accordion: PACLITAXEL, verified,
   classified CLINIC. "Right drug — and right MODE."
4. **Appointment + confirm** — set infusion date/time → Confirm → **"0 doses" toast is
   the point**: clinic drugs never get home alarms (enforced in the RPC).
5. **Chat: add Panadol** ★ the centerpiece —
   *"I will take Panadol every 4 hours from 8 am to 8 pm for 5 days, add me reminders"* →
   the advisor verifies PANADOL in the registry (same matcher as the scanner), proposes
   "4×/day at 8:00 & 12:00 & 16:00 & 20:00, for 5 days", and WAITS → confirm →
   "Added ✓ — 20 reminders". Same `confirm_prescription` RPC as a scan: duration-limited,
   never back-dated.
6. **Chat: grounded answer** — *"what is panadol?"* → Paracetamol, ATC N02BE01, from the
   registry record. Medical questions go to the doctor.
7. **Week ahead + take a dose** — the course planned to the hour; one tap marks a dose,
   the ring moves.
8. **My medications** — verification marks; the tour taps PACLITAXEL's prescription (the
   real photo) and shows the **History** section below: AUGMENTIN 625mg (record kept —
   tappable) and ADVIL (plain row). Finished courses never vanish.
9. **Settings** — Arabic RTL round-trip (~4s), WhatsApp channel visible.
10. **Finale on Today** — push banner: 'Time for your 8:00 PM dose — PANADOL'.
    One photo and one sentence became a guarded, verified plan. That's Dawa.

## Why this still scores ≥90 (rubric mapping)

- **Full loop** (snap → extract → confirm → alarm → took-it) ✓ — plus a SECOND input
  modality (natural language) through the same verification pipeline: stronger
  "agent, not reminder app" positioning than three scans of the same trick.
- **Misread corrected by the agent** ✓ · **refusal paths ×2** (illegible scrawl AND
  clinic drug in chat) ✓ · **agentic consent loop** (proposes → waits → human confirms →
  real writes) shown twice ✓
- **Bilingual RTL on camera** ✓ · structured confidence colors (green/amber/red) ✓
- Runtime is now ~2:45 instead of ~5:00 — much closer to the 90-second-story ideal.
- Cut from the film (still in the product): strength cross-check warning, purple clinic
  card, 24-med polypharmacy. **Put these in the narrative + screenshots** so the judges
  still see them (screenshots from the seeded state / an rx3 scan are legitimate).

## Honesty lines (do not cross, on camera or in narration)

- The rx2 vision read is **verbatim captured Gemini output** (replay; organizers cleared
  pre-recorded outputs — matching, gates and schedules run live). The chat-add beat is
  **100% live** — registry RPC, proposal, insert, scheduling.
- Don't call the push banner an OS notification.
- WhatsApp: workflow exists in `n8n/`; no delivery claim until a real message is received.
- **Real doctor names render on the review header — blur in post.**
- Reset the DB between takes; `demo_snapshot_*` tables restore the old seeded state.
