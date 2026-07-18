# Dawa — Frontend (local Vite app)

> **⚡ 2026-07-15 (night): THE WIRING PASS IS DONE — `api.ts` is no longer a mock.**
> Every function now runs against Ali's Supabase (`rqrgsquxwwdstautgotn`): storage upload →
> `extract-prescription` edge function → matcher RPCs → `medications` → `confirm_prescription`
> RPC (server-side schedule generator) → `doses`. `src/lib/supabase.ts` is the only client and
> only `api.ts` imports it — the UI still makes no direct network calls, and no screen needed
> an edit (signatures unchanged). §6's WIRING list is closed; §5's mock-data acceptance test
> (5 cards + duplicate banner) describes the **mock** and no longer applies — see
> `docs/OCR-TEST-LOG.md` (Phase-2b gate) for the real-data results.
> Still rule-based by design: `askAssistant` (now grounded in real DB rows, never invents a
> drug, still confirm-before-apply). Open: Bug #6 (SQL matcher parity 21/23).

> **Written 2026-07-15.** Complete documentation of the UI built in the two frontend
> sessions, so any fresh session can continue without re-reading the code.
> Project strategy/rubric context lives in `../docs/HANDOFF.md` + `../docs/GRADING.md`.

---

## 1. Status: what works right now

**Everything below is built, browser-verified (light+dark, English+Arabic RTL), and the
strict TypeScript build passes with zero console errors.**

> ⚠️ The "mocked api.ts" note below is HISTORICAL. Since 2026-07-15 `src/lib/api.ts` is
> **fully wired to Supabase** — no mocks remain anywhere. Features added since this
> section was written (see `docs/SESSION-LOG-2026-07-18.md` for the full record):
>
> - **Confirm footer** on Review for `pending_review` prescriptions → `confirm_prescription`
>   RPC → real dose count; context-aware toast (doses / clinic appointment / cabinet).
> - **Warnings banner** on Review (strength check, duplicate therapy, polypharmacy).
> - **Medicine-box scanning**: a box photo carries no dosing, so the card asks
>   *"taking this now, or saving it for later?"* → dose chips, or the **Medicine cabinet**.
> - **Meds sections**: active · **Medicine cabinet** (no schedule) · **History**
>   (finished courses, from archived prescriptions).
> - **Chat can ADD a medication** ("I'll take Panadol every 4 hours … for 5 days") after
>   registry verification, proposal-then-confirm; refuses clinic drugs and unverifiable
>   names. Greets by name/time of day, types out its replies.
> - **Clinic appointments render on the calendar** (purple entry + purple day dot) —
>   clinic meds still get zero daily doses.
> - Perf: no `backdrop-blur` on sticky surfaces, stale-while-revalidate caches on
>   Today/Meds, cached `Intl` formatters.

All data comes from the **mocked** `src/lib/api.ts` — nothing persists. Replacing the mock
bodies with real Supabase/extraction-server calls is the next pass ("the wiring pass").

```powershell
cd app
npm install
npm run dev      # → http://localhost:5173
npm run build    # tsc -b && vite build — must stay green
```

There is also `.claude/launch.json` at the repo root (config name `dawa-dev`,
runs `npm --prefix app run dev`, port 5173) so Claude's browser preview can start it.

---

## 2. Tech stack

- **Vite 7 + React 19 + TypeScript strict** (`noUnusedLocals`, `noUnusedParameters`, no `any`)
- **Tailwind CSS v4** — NO `tailwind.config.js`. Theme lives in `src/index.css` via
  `@theme inline` mapping CSS variables → utility colors. Dark mode via
  `@custom-variant dark` + a `.dark` class on `<html>`.
- **react-router-dom 7** (`BrowserRouter`), **lucide-react** icons
- Fonts: **Nunito** (Latin) + **Tajawal** (Arabic), loaded from Google Fonts in `index.html`

## 3. Protected files — do not edit

- `.env.local`, `server/.env`, `KEYS.md` — untouched, leave them alone
- `src/lib/types.ts` — the data contract. **Never edit.**
- `src/lib/api.ts` — mock bodies may be REPLACED in the wiring pass, but the UI depends on
  the exact signatures. New functions added by the UI pass are marked `// WIRING:` (see §6).

Hard rules from the build brief (still in force): UI makes **no direct network calls**,
no Supabase client, no API keys, no new `.env`. Everything goes through `api.ts`.

---

## 4. File map

```
app/
├─ index.html                  # fonts, SVG-logo favicon, PRE-PAINT theme/lang script
├─ vite.config.ts              # react + @tailwindcss/vite plugins
├─ tsconfig{,.app,.node}.json  # strict, verbatimModuleSyntax
└─ src/
   ├─ main.tsx / App.tsx       # providers: ThemeProvider > LanguageProvider > Router > ToastProvider
   ├─ index.css                # ALL design tokens (light + .dark), keyframes, focus styles
   ├─ lib/
   │  ├─ types.ts              # (protected) Medication/Prescription/Dose/ExtractionResult
   │  ├─ api.ts                # (mock) every data call + WIRING stubs — see §6
   │  ├─ i18n.tsx              # EN+AR dictionary, LanguageProvider, useI18n() → {t, lang, dir, locale, setLang}
   │  ├─ theme.tsx             # ThemeProvider, useTheme() → {theme, setTheme}; toggles .dark on <html>
   │  ├─ format.ts             # dosingSummary(t, med), formatTime/formatDate(iso, locale) — locale-aware
   │  └─ constants.ts          # APP_NAME, SAFETY_NOTE (English fallback; UI uses i18n keys)
   ├─ components/
   │  ├─ AppLayout.tsx         # sticky header (logo + title + settings gear) + 5-tab bottom bar
   │  ├─ Logo.tsx              # inline SVG logo mark (teal tile + capsule + spark)
   │  ├─ MedicationCard.tsx    # THE review card: 4 variants, chips, combobox, appointment picker
   │  ├─ ConfidenceBadge.tsx   # cardVariant(med) + variantStyles() + translated badge
   │  ├─ ChipGroup.tsx         # generic radio-chip row (labels passed in already translated)
   │  ├─ DrugCombobox.tsx      # debounced searchDrugs() combobox for red cards
   │  ├─ AdherenceRing.tsx     # SVG progress ring (ariaLabel + caption props)
   │  ├─ Toast.tsx             # ToastProvider/useToast — showToast(msg, 'success'|'error')
   │  └─ Confetti.tsx          # dependency-free CSS confetti
   └─ pages/
      ├─ Today.tsx             # timeline of doses, adherence ring, confetti, empty state
      ├─ Scan.tsx              # camera/gallery inputs, preview, → uploadAndExtract → /processing/:id
      ├─ Processing.tsx        # full-screen 3-step animation; error card w/ Try again
      ├─ Review.tsx            # full-screen verify flow (see §5)
      ├─ Meds.tsx / History.tsx
      ├─ Chat.tsx              # AI assistant w/ confirm-before-apply action cards
      └─ Settings.tsx          # theme, language, reminder channel (in-app/WhatsApp), about
```

Routes: `/` `/scan` `/meds` `/history` `/chat` `/settings` (inside AppLayout with tab bar) ·
`/processing/:id` `/review/:id` (full-screen, no tab bar).
Tab order: **Today · Meds · [Scan raised center] · Chat · History**; settings gear in header.

---

## 5. Behavior contracts (don't break these)

### Review screen (the acceptance test)
With mock data, `/review/p1` MUST show 5 cards + the amber duplicate-therapy banner:
- **PLAVIX, GALVUS MET** → green (`high` + `dictionary_matched`), badge "Verified against
  drug database", chips pre-selected, **pre-approved**
- **COVERSYL** → amber (`medium`), needs the "This is correct — Confirm" button OR any edit
- **Ucedo** → red (`low`), needs a pick from the DrugCombobox (`searchDrugs`)
- **RIXATHON** → purple (`setting==='clinic'`), date+time "Appointment reminder" instead of
  dosing chips (never daily doses for clinic meds)
- Footer button "Confirm & build my schedule" stays **disabled** until every amber/red card
  is reviewed; shows live "(N to review)". On confirm → `confirmPrescription` → toast → `/`.
- Variant logic: `cardVariant()` in `ConfidenceBadge.tsx` — clinic overrides confidence.
- Duration chips use sentinel `-1` = "Ongoing" (stored as `duration_days: null`).

### Scan → Processing → Review data flow
`Scan` awaits `uploadAndExtract(file)` (spinner on the button), then navigates to
`/processing/:id` passing `{extraction}` via **router state** (`ProcessingState` interface in
`Scan.tsx`). Processing plays the animation, then forwards the same state to `/review/:id`.
Review reads warnings from state; on **direct load** (refresh/History) it falls back to
`getWarnings(id)`. On upload error Scan navigates to `/processing/error` with `{error}` →
error card.

### Chat assistant (confirm-before-apply — SAFETY INVARIANT)
`askAssistant(message)` returns `{ text: {en, ar}, action?: { medicationId, medName, patch,
summary: {en, ar} } }`. When `action` exists the UI renders a summary card with
**Confirm change / Cancel**. Only an explicit Confirm calls
`updateMedication(action.medicationId, action.patch)`. **The assistant must never mutate data
directly — keep this invariant when wiring the real LLM.** Conversation is kept in a
module-level cache in `Chat.tsx` (survives tab switches, resets on reload).

### Theme & language
- Persisted in `localStorage`: `dawa-theme` (`light`|`dark`) and `dawa-lang` (`en`|`ar`).
- A tiny inline script in `index.html` applies both **before first paint** (no flash).
  Theme defaults to `prefers-color-scheme`; language defaults to English.
- **RTL rule:** never use physical direction classes in new code. Use logical Tailwind
  utilities — `border-s-*`, `ps-/pe-*`, `ms-/me-*`, `start-/end-*`, `text-start` — plus
  `rtl:rotate-180` on directional chevrons and `rtl:-scale-x-100` on the send icon.
- **i18n rule:** every user-visible string goes through `useI18n().t("key")` with the key
  added to BOTH `en` and `ar` in `src/lib/i18n.tsx` (`ar` is typed `Record<TKey, string>` so
  TS errors if a key is missing). Interpolation: `t("key", {n: 5})` replaces `{n}`.
  Locale-aware dates/times via `formatTime/formatDate(iso, locale)` from `useI18n().locale`.

### Design tokens
All colors are CSS vars in `src/index.css` (`:root` = light, `.dark` = dark) mapped to
utilities via `@theme inline`: `background, foreground, card, primary, primary-foreground,
primary-soft, primary-strong, muted-foreground, border, destructive(-soft), amber(-soft),
amber-strong (text), amber-btn/amber-btn-fg (button), clinic(-soft)`.
Elderly-friendly bar: ≥16px body text, ≥44px tap targets, thick focus ring, rounded-2xl/3xl.

---

## 6. `api.ts` — the wiring TODO list

Mock currently in place. Functions from the original contract: `uploadAndExtract,
getPhotoUrl, getPrescription, getMedications, searchDrugs, updateMedication,
confirmPrescription, getTodayDoses, markDose, getActiveMedications, getHistory`.
(`confirmPrescription`'s param was renamed `_prescriptionId` — unused-param fix only.)

**Stubs ADDED by the UI passes — each has a `// WIRING:` comment at the definition:**

| Function | Used by | Real implementation needed |
|---|---|---|
| `getWarnings(prescriptionId)` | Review (direct load) | read stored warnings from DB |
| `setClinicAppointment(medId, iso)` | purple clinic cards | persist appointment reminder |
| `getNotificationSettings()` / `saveNotificationSettings({channel, whatsappNumber})` | Settings | per-user prefs row; **WhatsApp delivery is server-side** (scheduled job → WhatsApp Business API / Twilio; see `../automation/n8n-reminders.json`) |
| `askAssistant(message)` | Chat | real LLM call (edge function). Keep the bilingual-reply + optional-action contract and the confirm-before-apply invariant (§5). Current mock: keyword matching over mock meds incl. Arabic names (بلافيكس/غالفوس/كوفرسيل/ريكساثون) — works for the demo without any key |

Also mocked-empty: `getTodayDoses()` returns `[]`, so the Today timeline/ring/confetti UI has
only been exercised via code review — first real doses will exercise it live.

In-app notifications: Settings' "Send a test reminder" uses the **browser Notification API**
(permission requested on click). Real dose-time scheduling is part of the wiring pass.

---

## 7. Verification log (2026-07-15, via chrome-devtools MCP)

- Acceptance test passes: 5 cards + banner, correct colors/badges, gating works
  (confirm amber → pick PANADOL for Ucedo → button enables → toast → Today)
- Full flow: gallery upload → preview → Reading… → 3-step processing → review w/ banner
- Error card on direct `/processing/:id` load (no state) ✅ · combobox search/select ✅
- Arabic: full RTL mirror (header, tabs, card borders, timeline), Tajawal font, Arabic digits
- Dark mode: all screens checked; amber/clinic tints readable in both themes
- Chat: EN list-meds + compound change ("set GALVUS to twice a day with meals" → one action
  with timing+frequency) · AR "انقل بلافيكس إلى المساء" → action → confirm applied ✅
- `npm run build` green; zero console errors/warnings
- ⚠️ Tooling note: the Claude_Browser pane's screenshot capture kept timing out on this
  machine — use the **chrome-devtools MCP** (`new_page`/`take_screenshot`/`take_snapshot`)
  for visual verification instead.

## 8. Known gaps / nice-to-haves for next session

1. **Wiring pass** (§6) — the real reason the mock exists. Keep signatures stable.
2. Warning strings from the extraction are data → still English in Arabic mode. Localize at
   the source when wiring (or map known warning shapes to i18n keys).
3. Today screen with real doses has never rendered with data (mock returns `[]`).
4. Chat history resets on full page reload (module cache only) — fine for demo.
5. `eslint` is not set up (build = tsc + vite only). One `eslint-disable-next-line
   react-hooks/exhaustive-deps` comment in `Review.tsx` is decorative until then.
6. PWA/manifest + real push notifications — out of scope so far.
7. Demo assets (screenshots for submission) should be **real app screenshots** (rubric
   penalizes AI-generated imagery) — the app is now good-looking enough to shoot.
