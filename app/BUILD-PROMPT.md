# Build prompt — hand this to a fresh Claude Fable session

> Copy everything below the line into a new session whose working directory is
> `D:\work\AI-Hackathon Kanz 2026\app`. It builds the Dawa frontend against a fixed data
> contract. It must NOT touch integrations — a separate pass wires Supabase + the AI. When
> it's done, return here and I'll wire it.

---

You are building the frontend for **Dawa**, a mobile-first medication app. A patient photographs
a handwritten prescription; the app reads the medications with AI, verifies them against an
official drug database, lets the patient confirm a colour-coded checklist, then builds a dosing
schedule and tracks adherence. Your job is the **UI only** — all data comes through a pre-written,
currently-mocked module.

## Tech + setup
- **Vite + React + TypeScript + Tailwind CSS + `react-router-dom`.** Mobile-first (design for a
  ~400px phone; center everything in a `max-w-md` column). Add `lucide-react` for icons.
- Scaffold Vite into THIS directory (`app/`). It already contains files you must KEEP AS-IS and
  build around — do not overwrite or move them:
  - `.env.local`, `server/.env`, `KEYS.md` — leave untouched.
  - `src/lib/types.ts` — the data types. Import from here; do not edit.
  - `src/lib/api.ts` — the data API (mocked). **Import every data call from here. Do NOT edit its
    bodies, do NOT call Supabase/fetch/Gemini anywhere yourself.** A later pass replaces the mock
    with real calls; your UI must keep working unchanged when it does.
- Hard rules: no direct network calls, no Supabase client, no API keys, no new `.env`. If you need
  data the API doesn't expose, add a typed stub function to `api.ts` that returns mock data and
  leave a `// WIRING:` comment — don't implement it.

## Design system (paste into your `index.css` / Tailwind theme)
Clean, trustworthy, **elderly-friendly**: minimum 16px body text, large tap targets (min 44px),
high contrast, generous spacing, rounded-2xl/3xl cards with soft shadows. Font: **Nunito**
(Google Fonts). Colour tokens (OKLCH), light theme:
```css
:root {
  --background: oklch(0.995 0.003 180);
  --foreground: oklch(0.22 0.03 200);
  --card: oklch(1 0 0);
  --primary: oklch(0.68 0.11 175);          /* soft teal/green */
  --primary-foreground: oklch(0.99 0.005 180);
  --primary-soft: oklch(0.95 0.04 175);
  --muted-foreground: oklch(0.5 0.02 210);
  --border: oklch(0.92 0.01 190);
  --destructive: oklch(0.62 0.22 25);       /* red */
  --amber: oklch(0.80 0.13 80);             /* medium-confidence */
  --clinic: oklch(0.58 0.16 300);           /* purple, clinic treatments */
}
```
Confidence → colour mapping (used on the Review screen): **high = green (primary)**, **medium =
amber**, **low = red (destructive)**, **clinic setting = purple** (overrides the confidence colour).

## App shell + navigation
Fixed bottom tab bar with 4 destinations and a prominent centered circular **Scan** button:
`Today` (route `/`) · `Scan` (`/scan`, the raised center camera button) · `Meds` (`/meds`) ·
`History` (`/history`). A sticky header shows the app name (`Dawa`, from a `APP_NAME` constant)
and the screen title. Routes also needed: `/processing/:id` and `/review/:id` (no tab bar on
these two full-screen flows).

## Screens

### Today (`/`)
- If there are no doses: empty state "No medications yet — Scan your first prescription to get
  started" with a down-arrow toward the Scan button.
- With doses (`getTodayDoses()`): a vertical timeline grouped by time. Each dose card shows med
  name + strength, a big **"✓ Took it"** button and a smaller "Skip" link (`markDose`). Taken doses
  turn green with a check + time; past-and-still-upcoming doses show "Missed" in red. Top of screen:
  an **adherence ring** = % of today's doses taken. Confetti when all of today's doses are taken.

### Scan (`/scan`)
- Two big buttons: "Take a photo" (`<input type="file" accept="image/*" capture="environment">`)
  and "Choose from gallery". Show a framing hint: "Fit the whole prescription in the frame, good
  lighting."
- After a file is chosen: preview it with "Retake" / "Use this photo". On "Use this photo": call
  `uploadAndExtract(file)`, then navigate to `/processing/:id` (use the returned `prescriptionId`),
  passing the extraction result via router state so Processing/Review can read it.

### Processing (`/processing/:id`)
- Full-screen. Animated three-step checklist that advances on a timer while the (already-awaited)
  extraction resolves: "Reading the document" → "Identifying medications" → "Checking the drug
  database". Then navigate to `/review/:id`. Show a friendly error card with a "Try again" button
  if the result carried an error.

### Review (`/review/:id`) — THE most important screen
Header: "Here's what I found — please verify" + a small tappable prescription thumbnail
(`getPhotoUrl` may return null in mock — handle gracefully).

**Duplicate-therapy banner:** if any `warnings[]` entry starts with "Duplicate therapy", show a
prominent amber alert banner at top with a warning icon and the message. Also surface strength-
mismatch warnings there. Informational, never blocking.

Render each medication (`getMedications(id)`) as a card, left-border coloured by the rules above:
- **high + dictionary_matched:** green border, badge "✓ Verified against drug database". Pre-approved
  but editable.
- **medium:** amber border, badge "Please confirm". Must be explicitly Confirmed or Edited before it
  counts as reviewed.
- **low:** red border, badge "Couldn't read this clearly". Requires manual selection via a searchable
  combobox backed by `searchDrugs(query)`.
- **setting === "clinic":** purple border, badge "Clinic treatment — administered by professionals".
  Instead of the dosing picker, show a single **date + time picker** labelled "Appointment reminder".
  Never show daily-dose options for clinic meds.

Card body (home meds): title = `name` (editable) + `strength`; if `ingredient`/`atc` present, show
as small grey subtext (e.g. "Rituximab · ATC L01FA01"); and a small grey "you wrote: {name_raw}".
Then a **structured dosing picker** (chips, not free text): frequency (1× / 2× / 3× / 4× per day),
timing (morning / evening / morning+evening / with meals), duration (5 / 7 / 10 / 14 / 30 days /
ongoing). Pre-select any values already on the medication; otherwise unselected with a subtle "ask
your pharmacist if unsure" hint. Persist changes via `updateMedication(id, patch)`.

Footer: a persistent safety note — "Dawa organizes what your doctor prescribed. It never provides
medical advice. Verify with your pharmacist." — and a primary button **"Confirm & build my
schedule"**, DISABLED until every medium and every low card has been confirmed or edited (green
cards are pre-approved). On press: `confirmPrescription(id)` then navigate to Today with a success
toast showing the dose count.

### Meds (`/meds`)
List of active medications (`getActiveMedications()`) grouped simply. Each row: name, strength,
dosing summary (e.g. "2× daily"), and its confidence badge. Empty state if none.

### History (`/history`)
Chronological list of prescriptions (`getHistory()`): doctor specialty, date, medication count.
Empty state if none.

## Quality bar
- App runs with `npm install && npm run dev` and every screen is reachable.
- With the mock data, the Review screen shows 5 medications: PLAVIX + GALVUS MET (green), COVERSYL
  (amber), Ucedo (red, manual entry), RIXATHON (purple, appointment picker) — plus the amber
  duplicate-therapy banner. This is your visual acceptance test.
- Loading and error states everywhere. Accessible: labels, focus states, ≥44px targets, good contrast.
- TypeScript strict; no `any` in components; build passes.

When finished, stop and report what you built. Do not attempt to connect real data — that's the
next pass.
