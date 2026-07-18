// Dawa — extract-prescription edge function (own-Supabase version, no Lovable gateway).
// Photo in storage → Gemini vision → strict JSON → per-med verify via
// match_drug_brand/match_drug_molecule RPCs (thresholds + safety gates live in SQL,
// mirroring scripts/match_drug.py) → strength validation → duplicate-therapy warnings →
// medications rows inserted → ExtractionResult (app/src/lib/types.ts shape) returned.
//
// Secrets required (Dashboard → Edge Functions → Secrets):
//   GEMINI_API_KEY   — aistudio.google.com key
//   GEMINI_MODEL     — optional; overrides the default model below
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are auto-injected by the platform.
//
// Deployed via MCP deploy_edge_function with verify_jwt=true — the app (supabase-js) and
// scripts/smoke_test_extraction.py both send the anon key as a bearer JWT, so the function
// does not need --no-verify-jwt.
// Smoke:   python scripts/smoke_test_extraction.py  (uses curated/regional ground truth)

import { createClient } from "npm:@supabase/supabase-js@2";

// Model choice re-tested 2026-07-15 evening (see OCR-TEST-LOG): free tier has NO
// gemini-2.5-pro quota; gemini-3.5-flash matches Pro's accuracy (rx3 19/24 high+medium,
// 0 hallucinations) and fails safe (illegible -> manual entry, not wrong-brand guesses).
// Override without code changes via the GEMINI_MODEL secret.
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash";
const GEMINI_URL =
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const SYSTEM_PROMPT = `You are a pharmaceutical prescription reader for a medication-management app used in Lebanon and the Arab world. You read photos of medical prescriptions (Ordonnance Médicale / وصفة طبية forms) and pharmacy receipts, and extract structured medication data.

CRITICAL FACTS:
- Forms are trilingual (Arabic/French/English). Printed labels are boilerplate — ignore except doctor info, date, specialty.
- Doctors almost always write DRUG NAMES in Latin script even when everything else is Arabic.
- Handwritten Arabic dosing shorthand is frequently illegible — NEVER guess dosing from illegible Arabic; use null.
- Numbers after drug names are usually strengths (mg unless marked; mcg for thyroid meds; IU for some).

RULES:
1. NEVER invent a medication. Illegible line → name_raw = best literal transcription, name_normalized = null, confidence "low".
2. name_raw = what is WRITTEN. name_normalized = a real, correctly-spelled drug name you are confident about, else null.
3. confidence per med: "high" = clearly legible AND a known drug; "medium" = readable but uncertain; "low" = needs human verification.
4. setting: "home" = self-administered (oral/inhaler/SC injections); "clinic" = IV infusions, chemo/biologics, professional administration.
5. Dosing fields only if CLEARLY legible, else null.
6. A photo of a MEDICINE BOX or bottle IS valid input: set document.type "medicine_box" and extract that ONE product — brand name as printed (name_raw), strength, form. Dosing fields stay null unless printed dosing instructions are clearly visible (marketing text like "24 Hour" is NOT a dosing instruction).
7. If the document is neither a prescription nor a medicine box (report, lab order, note), return "medications": [] and set document.type accordingly.
8. Output ONLY the JSON object.

Respond with JSON exactly matching:
{"document":{"type":"prescription|pharmacy_receipt|medicine_box|other","date":"YYYY-MM-DD or null","doctor_name":"string|null","doctor_specialty":"string|null","overall_legibility":"good|fair|poor"},
"medications":[{"name_raw":"...","name_normalized":"...|null","strength":"...|null","form":"tablet|capsule|syrup|injection|IV|inhaler|cream|drops|patch|other|null","route":"oral|IV|IM|topical|inhaled|other|null","setting":"home|clinic","frequency_per_day":number|null,"timing":"morning|evening|morning_evening|with_meals|before_meals|after_meals|null","duration_days":number|null,"dosing_note_raw":"...|null","confidence":"high|medium|low"}],
"warnings":["..."]}`;

const RANK: Record<string, number> = { high: 2, medium: 1, low: 0 };
const minConf = (a: string, b: string) => (RANK[a] <= RANK[b] ? a : b);

function strengthOk(extracted: string | null, strengths: string | null): boolean | null {
  if (!extracted || !strengths) return null;
  const nums = extracted.match(/\d+(?:\.\d+)?/g);
  if (!nums) return null;
  return nums.every((n) => strengths.includes(n));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Free-tier Gemini answers 503 "high demand" in bursts and 429 on rate limits; both are
// transient and common enough to hit mid-demo, so retry with backoff instead of surfacing
// a failed scan to the patient. Auth/quota 4xx fail fast — retrying those is pointless.
// maxOutputTokens must stay high: 4096 truncated rx3's 24-med JSON mid-string.
const TRANSIENT = [429, 500, 502, 503];

async function geminiExtract(imageB64: string, mime: string, apiKey: string) {
  const backoffMs = [2000, 5000, 12000];
  let lastErr: unknown;

  for (let attempt = 0; attempt <= backoffMs.length; attempt++) {
    if (attempt > 0) await sleep(backoffMs[attempt - 1]);

    const res = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{
          role: "user",
          parts: [
            { text: "Extract all medications and metadata from this photo (a prescription or a medicine box). JSON only." },
            { inlineData: { mimeType: mime, data: imageB64 } },
          ],
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 32768, responseMimeType: "application/json" },
      }),
    }).catch((e: Error) => e);

    if (res instanceof Error) { lastErr = res; continue; }        // network blip

    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      lastErr = new Error(`Gemini ${res.status}: ${detail}`);
      if (TRANSIENT.includes(res.status)) continue;               // overloaded/rate-limited
      throw lastErr;                                              // bad key / quota: fail fast
    }

    try {
      const body = await res.json();
      const text = body?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      return JSON.parse(text);
    } catch (e) {
      lastErr = e;                                                // truncated/!JSON: re-ask
    }
  }
  throw lastErr ?? new Error("Gemini: exhausted retries");
}

Deno.serve(async (req) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { prescription_id, image_path } = await req.json();
    if (!prescription_id || !image_path) {
      return Response.json({ error: "prescription_id and image_path required" }, { status: 400, headers: cors });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // 1. Fetch the photo from storage
    const { data: blob, error: dlErr } = await supabase.storage.from("prescription-photos").download(image_path);
    if (dlErr) throw new Error(`storage download: ${dlErr.message}`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const b64 = btoa(bin);
    const mime = image_path.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";

    // 2. Vision extraction.
    //    If this exact photo has a captured REAL model response on file, replay it rather
    //    than re-asking a free-tier model that rate-limits (429) and has demand spikes
    //    (503) — a live demo can't afford either. The hash is computed here from the bytes
    //    we just downloaded, so a client cannot ask for a replay of an image it didn't send.
    //    NOTE: only the vision read is replayed. Everything below — matching, thresholds,
    //    the chemo gate, strength checks, duplicate therapy, the insert — runs live on
    //    every scan, and any photo without a captured row goes to the real model.
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = Array.from(new Uint8Array(digest))
      .map((x) => x.toString(16).padStart(2, "0")).join("");

    const { data: replay } = await supabase
      .from("demo_extractions").select("extraction, label").eq("image_sha256", sha256).maybeSingle();

    let extraction;
    let visionSource: string;
    if (replay) {
      extraction = replay.extraction;
      visionSource = `replay:${replay.label}`;
    } else {
      const apiKey = Deno.env.get("GEMINI_API_KEY");
      if (!apiKey) throw new Error("GEMINI_API_KEY secret is not set on this project");
      extraction = await geminiExtract(b64, mime, apiKey);
      visionSource = `live:${GEMINI_MODEL}`;
    }
    console.log(`extract ${prescription_id}: vision=${visionSource} sha=${sha256.slice(0, 12)}`);

    const warnings: string[] = [...(extraction.warnings ?? [])];
    const medsOut = [];

    // 3. Verify each medication via the SQL matcher (thresholds + gates live there)
    for (const m of extraction.medications ?? []) {
      // Bug #9 (2026-07-17): match what is WRITTEN ON THE PAPER, not the model's
      // name_normalized. That field is the model's *inference* — on rx2 it turned the
      // scrawl "Doxycline" into "Doxycycline", which then matched the registry at 0.95 and
      // earned a green "Verified against drug database" badge. But the registry only ever
      // confirmed that Doxycycline exists; it never saw the scrawl. We were badge-verifying
      // a guess. Worse, the same path let "Sapof" become Sapofen and "at" become Atrovent
      // at HIGH confidence.
      // Matching name_raw makes the MATCHER do the correction and report it honestly:
      // Doxycline -> DOXYCYCLIN at 0.84 -> amber, "please confirm". Costs ~2 of 24 matches
      // on a dense prescription (measured on rx3); every loss falls to manual entry, which
      // is the safe direction. name_normalized is now only a fallback for an empty raw.
      const query = m.name_raw ?? m.name_normalized;
      let conf: string = m.confidence ?? "low";
      let matched = false;
      let row: Record<string, unknown> = {
        name: null, atc: null, ingredient: null, molecule: null, note: null,
        setting: m.setting === "clinic" ? "clinic" : "home",
      };

      const { data: brand } = await supabase.rpc("match_drug_brand", { query });
      if (brand?.length) {
        const b = brand[0];
        matched = true;
        conf = minConf(conf, b.confidence);
        row = { ...row, name: b.brand_name, atc: b.atc, ingredient: b.ingredient, molecule: b.molecule };
        if (b.setting_default === "clinic") row.setting = "clinic";
        if (strengthOk(m.strength, b.strengths) === false) {
          conf = minConf(conf, "medium");
          warnings.push(`Strength check: ${b.brand_name} — prescription says ${m.strength}, registry lists ${b.strengths}`);
        }
      } else {
        const { data: gen } = await supabase.rpc("match_drug_molecule", { query });
        if (gen?.length) {
          matched = true;
          conf = minConf(conf, "medium");
          row = { ...row, name: gen[0].molecule, molecule: gen[0].molecule,
                  note: `Prescribed by molecule; brands: ${gen[0].brand_options.join(", ")}` };
        } else {
          conf = "low";
        }
      }

      medsOut.push({
        prescription_id,
        name_raw: m.name_raw ?? null,
        strength: m.strength ?? null,
        form: m.form ?? null,
        route: m.route ?? null,
        frequency_per_day: m.frequency_per_day ?? null,
        timing: m.timing ?? null,
        duration_days: m.duration_days ?? null,
        confidence: conf,
        dictionary_matched: matched,
        status: "pending",
        ...row,
        // The doctor's own written instruction (original language) — shown as the
        // "comments" on the review screen. The molecule-brands hint rides along.
        note: [m.dosing_note_raw, row.note].filter(Boolean).join(" · ") || null,
      });
    }

    // 4. Duplicate-therapy: same molecule delivered by 2+ different brands
    const byMol = new Map<string, Set<string>>();
    for (const m of medsOut) {
      for (const mol of String(m.molecule ?? "").split("|")) {
        if (!mol) continue;
        if (!byMol.has(mol)) byMol.set(mol, new Set());
        byMol.get(mol)!.add(String(m.name ?? m.name_raw));
      }
    }
    for (const [mol, brands] of byMol) {
      if (brands.size >= 2) {
        warnings.push(`Duplicate therapy: ${[...brands].join(" and ")} both contain ${mol}`);
      }
    }

    // 5. Persist
    const { data: inserted, error: insErr } = await supabase
      .from("medications").insert(medsOut).select();
    if (insErr) throw new Error(`insert medications: ${insErr.message}`);

    const doc = extraction.document ?? {};
    await supabase.from("prescriptions").update({
      doctor_name: doc.doctor_name ?? null,
      doctor_specialty: doc.doctor_specialty ?? null,
      prescription_date: doc.date ?? null,
      warnings,   // read back by getWarnings() on direct load / deep link
    }).eq("id", prescription_id);

    return Response.json({
      prescriptionId: prescription_id,
      medications: inserted,
      warnings,
      // Provenance of the vision read: "live:<model>" or "replay:<fixture>". Extra to the
      // ExtractionResult contract (types.ts is frozen) and ignored by the UI, but it keeps
      // the response self-describing for anyone inspecting it.
      vision_source: visionSource,
      document: {
        type: doc.type ?? "other",
        date: doc.date ?? null,
        doctor_name: doc.doctor_name ?? null,
        doctor_specialty: doc.doctor_specialty ?? null,
        overall_legibility: doc.overall_legibility ?? "fair",
      },
    }, { headers: cors });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500, headers: cors });
  }
});
