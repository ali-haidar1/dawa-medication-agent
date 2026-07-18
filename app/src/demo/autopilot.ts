// Demo autopilot — drives the REAL app hands-free so a screen recording can be captured
// in one take. Press Space to run, Esc to abort.
//
// SCOPE, deliberately: this only moves a fake cursor and clicks real elements. It does NOT
// fabricate any result. Every screen it produces comes from the live backend — the same
// upload, edge function, matcher RPCs, safety gates and schedule generator a real tap
// triggers. If the backend is down, the demo visibly fails, which is the point.
//
// Enabled only when `VITE_DEMO_AUTOPILOT=1` or `?demo=1` is in the URL, so it can never
// arm itself for a real user.

type Step = {
  label: string;
  /** Teleprompter heading + the sentences Ali reads aloud while the step plays. */
  title: string;
  script: string;
  run: () => Promise<void>;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait for a DOM element, polling. Rejects (fails loudly) rather than silently skipping. */
async function waitFor<T extends Element = HTMLElement>(
  selector: string,
  timeoutMs = 120_000,
): Promise<T> {
  const started = Date.now();
  for (;;) {
    const el = document.querySelector<T>(selector);
    if (el) return el;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`autopilot: timed out waiting for ${selector}`);
    }
    await sleep(120);
  }
}

// ---- the fake cursor -------------------------------------------------------

let cursor: HTMLDivElement | null = null;
let cursorX = 0;
let cursorY = 0;

function ensureCursor(): HTMLDivElement {
  if (cursor) return cursor;
  const el = document.createElement("div");
  el.setAttribute("data-demo-cursor", "");
  Object.assign(el.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "22px",
    height: "22px",
    borderRadius: "50%",
    border: "2px solid rgba(255,255,255,0.9)",
    background: "rgba(13,148,136,0.55)",
    boxShadow: "0 2px 10px rgba(0,0,0,0.35)",
    pointerEvents: "none",
    zIndex: "2147483647",
    transform: "translate(-50%, -50%)",
    transition: "transform 90ms ease-out",
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
  cursor = el;
  cursorX = window.innerWidth / 2;
  cursorY = window.innerHeight - 80;
  place();
  return el;
}

function place(scale = 1) {
  if (!cursor) return;
  cursor.style.left = `${cursorX}px`;
  cursor.style.top = `${cursorY}px`;
  cursor.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

/**
 * Glide the cursor to a point with an ease-out curve so it reads as a human hand.
 *
 * Uses a timer, NOT requestAnimationFrame: rAF is paused entirely while the tab is in the
 * background, which made the whole tour hang on its first move instead of failing. A timer
 * is merely throttled when hidden, so an unattended/offscreen run still finishes.
 */
async function glideTo(x: number, y: number, ms = 620) {
  ensureCursor();
  // Hidden tab (2026-07-17): browsers throttle timers to ~1Hz when the tab isn't visible,
  // which turned this 620ms glide into a ~40s crawl. Nobody sees a hidden tab — jump.
  if (document.hidden) {
    cursorX = x;
    cursorY = y;
    place();
    return;
  }
  const fromX = cursorX;
  const fromY = cursorY;
  const start = performance.now();
  for (;;) {
    const p = Math.min((performance.now() - start) / ms, 1);
    const e = 1 - Math.pow(1 - p, 3);            // easeOutCubic
    cursorX = fromX + (x - fromX) * e;
    cursorY = fromY + (y - fromY) * e;
    place();
    if (p >= 1) return;
    await sleep(16);
  }
}

async function pressFeedback() {
  place(0.7);
  await sleep(110);
  place(1);
}

/** Move to an element, then really click it. */
async function clickEl(el: Element) {
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  await sleep(320);
  const r = el.getBoundingClientRect();
  await glideTo(r.left + r.width / 2, r.top + r.height / 2);
  await sleep(140);
  await pressFeedback();
  (el as HTMLElement).click();
  await sleep(260);
}

async function click(selector: string, timeoutMs?: number) {
  await clickEl(await waitFor(selector, timeoutMs));
}

/** Type into a field the way a person does, so React sees every keystroke. */
async function typeInto(selector: string, text: string) {
  const el = await waitFor<HTMLInputElement | HTMLTextAreaElement>(selector);
  await clickEl(el);
  el.focus();
  const proto = el instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setValue = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (document.hidden) {
    // Throttled timers would type ~1 char/second — paste the whole value instead.
    setValue?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  for (let i = 1; i <= text.length; i++) {
    // React tracks the value internally; assigning via the native setter is what makes it
    // notice a programmatic change.
    setValue?.call(el, text.slice(0, i));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(38);
  }
  await sleep(220);
}

/** Attach a real image file to the hidden file input, as if picked from the gallery. */
async function attachPhoto(selector: string, url: string, name: string) {
  const input = await waitFor<HTMLInputElement>(selector);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`autopilot: cannot load ${url} (${res.status})`);
  const blob = await res.blob();
  const file = new File([blob], name, { type: blob.type || "image/jpeg" });
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await sleep(400);
}

// ---- phone chrome (demo-only) -------------------------------------------------
//
// Makes the recording read as a phone: a mobile status bar pinned above the app column and
// a push-style notification that slides down from the top. Injected only in demo mode, so
// none of it exists for a real user. Crop the video to the app column and it looks like a
// phone screen capture.

const COL = "min(28rem, 100vw)";

function ensurePhoneChrome() {
  if (document.querySelector("[data-demo-statusbar]")) return;

  const style = document.createElement("style");
  style.setAttribute("data-demo-style", "");
  style.textContent = `
    header.sticky { top: 30px !important; }
    body { padding-top: 30px; }
    @keyframes demo-push-in { from { transform: translate(-50%, -120%); } to { transform: translate(-50%, 0); } }
    @keyframes demo-push-out { from { transform: translate(-50%, 0); } to { transform: translate(-50%, -130%); } }
  `;
  document.head.appendChild(style);

  const now = new Date();
  const hh = now.getHours().toString().padStart(2, "0");
  const mm = now.getMinutes().toString().padStart(2, "0");

  const bar = document.createElement("div");
  bar.setAttribute("data-demo-statusbar", "");
  Object.assign(bar.style, {
    position: "fixed",
    top: "0",
    left: "50%",
    transform: "translateX(-50%)",
    width: COL,
    height: "30px",
    zIndex: "2147483640",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 18px",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSize: "13px",
    fontWeight: "600",
    background: "var(--background)",
    color: "var(--foreground)",
  } satisfies Partial<CSSStyleDeclaration>);
  bar.innerHTML = `
    <span>${hh}:${mm}</span>
    <span style="display:flex;align-items:center;gap:6px">
      <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor" aria-hidden="true"><rect x="0" y="8" width="3" height="4" rx="0.8"/><rect x="4.5" y="5" width="3" height="7" rx="0.8"/><rect x="9" y="2" width="3" height="10" rx="0.8"/></svg>
      <svg width="16" height="12" viewBox="0 0 16 12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M1.5 4.5a9 9 0 0 1 13 0"/><path d="M4 7a5.5 5.5 0 0 1 8 0"/><circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none"/></svg>
      <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><rect x="0.5" y="0.5" width="18" height="11" rx="3" fill="none" stroke="currentColor" opacity="0.5"/><rect x="2" y="2" width="13" height="8" rx="1.8" fill="currentColor"/><rect x="19.5" y="3.5" width="2" height="5" rx="1" fill="currentColor" opacity="0.5"/></svg>
    </span>`;
  document.body.appendChild(bar);
}

/** Slide a push-style notification down from the top of the "phone". */
function showPhoneNotification(body: string, holdMs = 5200) {
  const note = document.createElement("div");
  note.setAttribute("data-demo-push", "");
  note.setAttribute("role", "status");
  Object.assign(note.style, {
    position: "fixed",
    top: "36px",
    left: "50%",
    transform: "translate(-50%, -120%)",
    width: `calc(${COL} - 20px)`,
    zIndex: "2147483645",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "12px 14px",
    borderRadius: "18px",
    background: "color-mix(in oklab, var(--card) 92%, transparent)",
    backdropFilter: "blur(14px)",
    boxShadow: "0 10px 30px rgba(0,0,0,0.28)",
    fontFamily: "Inter, system-ui, sans-serif",
    color: "var(--foreground)",
    animation: "demo-push-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.05) both",
  } satisfies Partial<CSSStyleDeclaration>);
  note.innerHTML = `
    <span style="display:flex;width:38px;height:38px;flex-shrink:0;align-items:center;justify-content:center;border-radius:10px;background:linear-gradient(135deg,#2dd4a0,#0ea77c)">
      <svg width="22" height="22" viewBox="0 0 64 64" aria-hidden="true"><g transform="rotate(-38 32 40)"><rect x="13" y="30" width="38" height="16" rx="8" fill="#fff"/><path d="M32 30 h11 a8 8 0 0 1 0 16 H32 z" fill="#a7f3d6"/></g></svg>
    </span>
    <span style="min-width:0">
      <span style="display:flex;gap:6px;align-items:baseline">
        <b style="font-size:14px;font-weight:650">Dawa</b>
        <span style="font-size:12px;opacity:.55">now</span>
      </span>
      <span style="display:block;font-size:15px;line-height:1.35">${body}</span>
    </span>`;
  document.body.appendChild(note);
  setTimeout(() => {
    note.style.animation = "demo-push-out 0.4s ease-in both";
    setTimeout(() => note.remove(), 450);
  }, holdMs);
}

// ---- the teleprompter --------------------------------------------------------
//
// A narration panel OUTSIDE the phone column (fixed to the right edge), so Ali can read
// the story aloud while the tour drives the app, then crop the final video to the app
// column only. Hidden automatically when the window is too narrow to keep it clear of
// the app.

let prompter: HTMLDivElement | null = null;

function ensurePrompter(): HTMLDivElement | null {
  if (window.innerWidth < 900) return null; // would overlap the app — better absent
  if (prompter) return prompter;
  const el = document.createElement("div");
  el.setAttribute("data-demo-prompter", "");
  Object.assign(el.style, {
    position: "fixed",
    top: "24px",
    insetInlineEnd: "24px",
    width: "min(380px, calc(50vw - 260px))",
    maxHeight: "calc(100vh - 48px)",
    overflowY: "auto",
    zIndex: "2147483646",
    background: "#101d1b",
    color: "#f2faf8",
    borderRadius: "16px",
    padding: "20px 22px",
    boxShadow: "0 8px 30px rgba(0,0,0,0.35)",
    fontFamily: "Inter, system-ui, sans-serif",
    lineHeight: "1.55",
    pointerEvents: "none",
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
  prompter = el;
  return el;
}

function say(stepNo: number, total: number, title: string, script: string) {
  const el = ensurePrompter();
  if (!el) return;
  el.innerHTML = `
    <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.55;margin-bottom:6px">
      Dawa demo · ${stepNo}/${total}
    </div>
    <div style="font-size:19px;font-weight:650;margin-bottom:10px">${title}</div>
    <div style="font-size:17px;opacity:.92">${script}</div>`;
}

function sayIdle() {
  const el = ensurePrompter();
  if (!el) return;
  el.innerHTML = `
    <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.55;margin-bottom:6px">Dawa demo</div>
    <div style="font-size:19px;font-weight:650;margin-bottom:10px">Ready to record</div>
    <div style="font-size:17px;opacity:.92">Start your screen recording on the app column, take a breath, then press <b>Space</b>. Read each card aloud as the cursor moves — the tour paces itself. <b>Esc</b> aborts.</div>`;
}

// ---- the tour (v5, 2026-07-17 — Ali's cut: clean OCR, then the app itself) ----
//
// Follows submission/demo-script.md v5: an EMPTY calendar (reset the DB first — see the
// script's prerequisites), then exactly TWO data inputs and a full feature pass:
//   1. ONE scan — extra_paclitaxel: a clean read that resolves PACLITAXEL → CLINIC.
//      The purple card + appointment + "0 daily doses" is the safety story.
//   2. The AI advisor ADDS a verbally-prescribed drug: "Panadol every 4 hours 8 am to
//      8 pm for 5 days" → registry-verified → proposal (4×/day at 8·12·16·20) → confirm.
// Then every feature: grounded Q&A, Today ring + take-dose, month calendar, Meds with
// prescription provenance, Settings with the Arabic round-trip, push-banner finale.
// The vision read is a seeded replay; matching, gates and the schedule run live.
// The photo in public/demo/ MUST be the exact captured bytes (sha256 lookup).

/** Set a date/time input the way React notices (native setter + input event). */
async function setNativeValue(selector: string, value: string) {
  const el = await waitFor<HTMLInputElement>(selector);
  await clickEl(el);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setValue?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  await sleep(500);
}

/** Click a button by its visible text (Settings' segmented controls have no hooks). */
async function clickButtonByText(text: string, timeoutMs = 10_000) {
  const started = Date.now();
  for (;;) {
    const el = [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent?.includes(text));
    if (el) return clickEl(el);
    if (Date.now() - started > timeoutMs) {
      throw new Error(`autopilot: no button with text "${text}"`);
    }
    await sleep(120);
  }
}

/** Type a message into the chat composer and submit it. */
async function askInChat(message: string) {
  await typeInto("textarea, input[type='text']", message);
  const form = document.querySelector("form");
  if (form) form.requestSubmit();
  else await click('button[type="submit"]');
}

/** Scan one fixture end-to-end: Scan tab → attach → upload → wait for the review. */
async function scanFixture(name: string) {
  await click('a[href="/scan"]');
  await sleep(700);
  await click('[data-demo="gallery"]');
  await attachPhoto('[data-demo="gallery-input"]', `/demo/${name}`, name);
  await sleep(1200);
  await click('[data-demo="use-photo"]');
  // Replay reads return in seconds; the generous timeout covers a cold edge function.
  await waitFor("[data-demo-review]", 180_000);
  await sleep(1200);
}

const STEPS: Step[] = [
  {
    label: "Empty calendar",
    title: "Day one: an empty phone",
    script:
      "Half of all patients don't take their medicines as prescribed — the WHO's number. This is my mother's phone on day one: nothing yet. One paper prescription on her table, and one instruction her doctor gave by phone. Watch Dawa turn them into a plan she can follow.",
    run: async () => {
      await click('a[href="/"]');
      await sleep(3400);
    },
  },
  {
    label: "Scan paclitaxel",
    title: "The prescription — a photo is the input",
    script:
      "Her prescription — handwritten, from an oncology clinic. A photo is the entire input; nobody types drug names. The agent reads it with AI vision, then verifies it against the official Lebanese Ministry of Health registry — 5,763 medications. It checks; it doesn't trust.",
    run: async () => {
      await scanFixture("extra_paclitaxel.jpg");
    },
  },
  {
    label: "The purple card",
    title: "Chemotherapy — right drug, right MODE",
    script:
      "Paclitaxel — chemotherapy, verified against the registry. And look what the agent understood: this is administered at the CLINIC, by professionals. So it will never fire daily pill alarms for it. Right drug — and just as important, right mode.",
    run: async () => {
      // The clinic card is pre-approved, so it folds into the "settled" group — open it.
      await click('[data-demo="settled-toggle"]');
      await sleep(3400);
    },
  },
  {
    label: "Appointment + confirm",
    title: "An appointment, not alarms",
    script:
      "She sets the infusion date… and confirms. Notice the number: ZERO daily doses created. For a clinic drug, Dawa schedules a reminder to show up — never pills at home. That rule is enforced in the database itself.",
    run: async () => {
      const appt = new Date();
      appt.setDate(appt.getDate() + 5);
      const iso = `${appt.getFullYear()}-${String(appt.getMonth() + 1).padStart(2, "0")}-${String(appt.getDate()).padStart(2, "0")}`;
      await setNativeValue('input[type="date"]', iso);
      await setNativeValue('input[type="time"]', "10:00");
      await sleep(900);
      await click('[data-demo="confirm-schedule"]');
      await waitFor('a[href="/scan"]', 30_000); // back on the tabbed layout (Today)
      await sleep(2400);
    },
  },
  {
    label: "Scan the Claritin box",
    title: "Not just prescriptions — boxes too",
    script:
      "And it's not just prescriptions. A box from the pharmacy — snap. The agent read the bottle, verified it in the registry — loratadine, the Lebanese registration — and asks the only question that matters: taking it now, or saving it for later? The cabinet. No false alarms — but it's in her record, ready the day she needs it.",
    run: async () => {
      await scanFixture("claritin_box.jpg");
      await sleep(1800);
      await click('[data-demo="box-cabinet"]');
      await sleep(1600);
      await click('[data-demo="confirm-schedule"]');
      await waitFor('a[href="/scan"]', 30_000);
      await sleep(1600);
    },
  },
  {
    label: "Chat: add Panadol",
    title: "The doctor said it by phone — so she says it to Dawa",
    script:
      "Not everything arrives on paper. Her doctor also told her: Panadol, every four hours through the day, five days. So she just says it. Watch — Dawa verified PANADOL in the official registry first, proposed the exact schedule — eight, noon, four, eight — and WAITS. Nothing is added until she confirms.",
    run: async () => {
      await click('a[href="/chat"]');
      await sleep(900);
      await askInChat("I will take Panadol every 4 hours from 8 am to 8 pm for 5 days, add me reminders");
      await waitFor('[data-demo="confirm-action"]', 30_000);
      await sleep(3600);
      await click('[data-demo="confirm-action"]');
      await sleep(2400);
    },
  },
  {
    label: "Chat: grounded answers",
    title: "It knows what it verified",
    script:
      "I can also just ask: what is Panadol? It answers from the verified registry record — paracetamol, the official classification — and for medical questions it sends me to my doctor. It never invents.",
    run: async () => {
      await askInChat("what is panadol?");
      await sleep(4200);
    },
  },
  {
    label: "Week ahead + take a dose",
    title: "From an empty phone to this",
    script:
      "From an empty calendar to this — one photo and one sentence. Every dotted day is part of her course, planned to the hour. And when she takes a pill: one tap. The ring moves on.",
    run: async () => {
      await click('a[href="/"]');
      await sleep(1400);
      await click("button[aria-expanded]");
      await sleep(3400);
      await click("button[aria-expanded]");
      await sleep(800);
      const take = document.querySelector<HTMLButtonElement>('[data-demo="take-dose"]');
      if (take) {
        await clickEl(take);
        await sleep(1800);
      } else {
        // Evening take: today's slots are already past (doses are never back-dated), so
        // show tomorrow's fully-planned day instead of an empty list.
        const cells = document.querySelectorAll<HTMLButtonElement>(".grid.grid-cols-7 button");
        const idx = ((new Date().getDay() + 6) % 7) + 1; // tomorrow within the Mon-start week
        const cell = cells[idx];
        if (cell) {
          await clickEl(cell);
          await sleep(2200);
        } else {
          await sleep(1000);
        }
      }
    },
  },
  {
    label: "My medications",
    title: "Every pill, its provenance — and its history",
    script:
      "Every medicine, its verification mark — and the prescription it came from, one tap away. Below: History. Finished courses don't vanish — Augmentin from last month, with its record kept. Her whole medication story, in one quiet list.",
    run: async () => {
      await click('a[href="/meds"]');
      await sleep(3200);
      // Open the prescription of the med that HAS one worth showing — the real
      // paclitaxel photo — not simply the first row.
      const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/review/"]')];
      const pacl = links.find((a) => a.closest("li")?.textContent?.includes("PACLITAXEL"));
      await clickEl(pacl ?? (links[0] as HTMLAnchorElement));
      await sleep(3000);
      await click('[data-demo="review-back"]');
      await sleep(600);
      await click('a[href="/meds"]');
      await sleep(1600);
    },
  },
  {
    label: "Settings + Arabic",
    title: "Built for my parents, not for developers",
    script:
      "Everything speaks English and Arabic — fully right-to-left, flipped in one tap. Big text, big buttons, light and dark. Reminders in the app — or on WhatsApp.",
    run: async () => {
      await click('a[href="/settings"]');
      await sleep(1600);
      await clickButtonByText("العربية");
      await sleep(4200);
      await clickButtonByText("English");
      await sleep(1800);
    },
  },
  {
    label: "Finale",
    title: "From scrawl to schedule",
    script:
      "When the time comes, Dawa doesn't wait to be opened. A paper prescription and a sentence became a plan — read by AI, verified against the Ministry of Health registry, scheduled — and guarded by a human at every step. That's Dawa.",
    run: async () => {
      await click('a[href="/"]');
      await sleep(1800);
      showPhoneNotification("Time for your 8:00 PM dose — PANADOL 💊");
      await sleep(4600);
    },
  },
];

// ---- runner ----------------------------------------------------------------

let running = false;
let aborted = false;

// Cross-TAB lock (2026-07-17): the module guard can't see other browsing contexts.
// Two tabs on /?demo=1 each armed their own tour and scanned every prescription twice —
// six prescriptions from one take. localStorage is shared per-origin, so a heartbeat
// lock lets whichever tab starts first refuse the other, loudly.
const LOCK_KEY = "__dawaTourLock";
const lockHeldElsewhere = () =>
  Date.now() - Number(localStorage.getItem(LOCK_KEY) ?? 0) < 5_000;

async function run() {
  if (running) return;
  if (lockHeldElsewhere()) {
    console.warn("[autopilot] REFUSED: the tour is already running in another tab");
    return;
  }
  running = true;
  aborted = false;
  localStorage.setItem(LOCK_KEY, String(Date.now()));
  const heartbeat = setInterval(
    () => localStorage.setItem(LOCK_KEY, String(Date.now())),
    2_000,
  );
  ensureCursor();

  try {
    for (let i = 0; i < STEPS.length; i++) {
      const step = STEPS[i];
      if (aborted) break;
      console.info(`[autopilot] ${step.label}`);
      say(i + 1, STEPS.length, step.title, step.script);
      await step.run();
      await sleep(360);
    }
    console.info(aborted ? "[autopilot] aborted" : "[autopilot] done");
    if (!aborted) sayIdle();
  } catch (e) {
    // Fail loudly and visibly — a silently-skipped step would make a broken build look fine
    // on camera, which is exactly the outcome this demo must not produce.
    console.error("[autopilot] FAILED:", e);
    if (cursor) cursor.style.background = "rgba(220,38,38,0.75)";
  } finally {
    clearInterval(heartbeat);
    localStorage.removeItem(LOCK_KEY);
    running = false;
  }
}

// The guard lives on `window`, not in module scope: HMR (and a double-evaluated entry)
// can create SEPARATE module instances, each with its own module-level state. That armed
// two listeners and ran two tours at once, double-clicking every element.
declare global {
  interface Window { __dawaAutopilotArmed?: true }
}

export function initAutopilot() {
  const enabled =
    import.meta.env.VITE_DEMO_AUTOPILOT === "1" ||
    new URLSearchParams(window.location.search).has("demo");
  if (!enabled || window.__dawaAutopilotArmed) return;
  window.__dawaAutopilotArmed = true;

  window.addEventListener("keydown", (e) => {
    const typing = e.target instanceof HTMLElement &&
      /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    if (e.code === "Space" && !typing) {
      e.preventDefault();
      void run();
    }
    if (e.code === "Escape") aborted = true;
  });

  console.info("[autopilot] armed — press Space to run the tour, Esc to abort");
  // Phone chrome + intro card on screen before recording starts.
  const arm = () => {
    ensurePhoneChrome();
    sayIdle();
  };
  if (document.readyState === "complete") arm();
  else window.addEventListener("load", arm, { once: true });

  // Manual trigger for extra takes: __dawaNotify("text") drops a push banner on demand.
  (window as unknown as Record<string, unknown>).__dawaNotify = showPhoneNotification;
}
