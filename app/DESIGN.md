# Dawa — design system (2026-07-16 audit)

One idea drives every choice: **an elderly patient must never have to search, squint, or
guess.** Minimal isn't sparse — it's one decision per screen, told calmly.

Palette note (2026-07-16): the brand green is deliberately **high-chroma emerald** — an
earlier muted teal read "dead" (Ali). Life comes from saturation, not brightness; the
minimalism lives in *where* color appears (one brand voice, semantic colors only), not in
how gray it is. Logo gradient: `#2dd4a0 → #0ea77c → #067a5c`.

## Color palette

All colors are CSS variables in `src/index.css` (`:root` light / `.dark`), mapped to
Tailwind utilities via `@theme inline`. **Teal is the only brand voice; every other hue is
a medical meaning.** Never use red/amber/purple decoratively.

| Role | Token | Light (oklch) | ≈ Hex | Meaning |
|---|---|---|---|---|
| Brand / actions | `--primary` | `0.64 0.145 166` | `#0ea77c` | buttons, ring, selected day, FAB |
| Brand text | `--primary-strong` | `0.47 0.12 166` | `#046b4f` | emerald text on light surfaces |
| Brand tint | `--primary-soft` | `0.96 0.045 166` | `#dcf7eb` | selected/positive backgrounds |
| Background | `--background` | `0.995 0.003 180` | `#fcfefd` | page |
| Surface | `--card` | `1 0 0` | `#ffffff` | cards, nav, rows |
| Text | `--foreground` | `0.22 0.03 200` | `#15282e` | body |
| Secondary text | `--muted-foreground` | `0.52 0.015 210` | `#5d6d73` | dosing lines, times |
| Hairline | `--border` | `0.93 0.006 190` | `#e4eae8` | 1px dividers only — never 2px boxes |
| **Danger** | `--destructive` | `0.62 0.22 25` | `#e5484d` | missed doses, unreadable (🔴) |
| **Caution** | `--amber` family | `0.80 0.13 80` | `#e2a336` | needs confirmation (🟡) |
| **Clinic** | `--clinic` | `0.58 0.16 300` | `#9d5bd2` | clinician-administered (🟣) |

Dark theme mirrors every token (same file); components never hardcode colors.

## Typography

- **Inter** (Latin) + **IBM Plex Sans Arabic** (RTL) — neutral, professional; loaded in
  `index.html`, stack in `--font-sans`.
- **Two effective weights.** Tailwind weight tokens are remapped: `extrabold → 650`,
  `bold → 600`, `semibold → 550`. Headings/numbers 650, labels 600, body 400.
- Floor: **16px body**, times/numbers `tabular-nums`. Never smaller than 12px anywhere.

## Shape & depth

- Radius: `rounded-xl` for rows/controls, `rounded-2xl` for containers, `full` for pills.
- Depth comes from **hairline borders + white surfaces**, not shadows. Only two shadows in
  the app: the nav's top shadow and the FAB's single soft drop. No gradients.
- Tap targets ≥ 44px, focus ring 3px `--primary` (`:focus-visible`, index.css).

## Motion (all in index.css, all behind `prefers-reduced-motion`)

Motion is **feedback, never decoration**: page fade+rise on route change (`.page-enter`),
check pop on dose taken (`.check-pop`), adherence-ring sweep, logo spark glint (7s). No
ambient pulsing/glowing.

## Layout rules

- The bottom bar is the only navigation; the header is brand + title, nothing tappable.
- One decision per screen: Review shows only uncertain meds ("Please check these N");
  Today shows only owed doses. Finished things leave the screen — the ring/dots remember.
- Home never scrolls. RTL via logical properties only (`ps-`, `ms-`, `border-s`, `start-`).

## Voice

Sentences, not jargon ("Couldn't read this clearly", never "low confidence"). The agent
says *check this* rather than being confidently wrong — the UI copy follows the same rule.
Every string exists in both `en` and `ar` (`src/lib/i18n.tsx`; TS enforces the pair).
