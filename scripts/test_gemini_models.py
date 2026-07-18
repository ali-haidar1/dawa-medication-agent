"""
Model-selection run: call the LIVE Gemini API on the demo fixtures with the edge
function's exact production prompt, then score each reading through the real matcher
(match_drug.py) — the same post-processing the edge function performs in SQL.

Why: the free-tier Gemini key has NO quota for gemini-2.5-pro (the model chosen in
docs/OCR-TEST-LOG.md 2026-07-15), and gemini-2.5-flash is retired for new users.
This picks the replacement on evidence, the same way Pro was picked over Flash.

Run:  python -X utf8 scripts/test_gemini_models.py [model ...]
      (default models: gemini-3-flash-preview gemini-3.5-flash)

Raw extractions are saved next to this script as dryrun-extractions-<model>.json so
they can be diffed against dryrun-extractions.json (the in-session Claude readings).
"""
import base64
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

from match_drug import load_dictionary, match

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RANK = {"high": 2, "medium": 1, "low": 0}
FIXTURES = ["rx1.jpg", "rx3.jpg"]  # clean 1-med + worst-case ~24-med polypharmacy
DEFAULT_MODELS = ["gemini-3-flash-preview", "gemini-3.5-flash"]


def load_key(var: str = "GEMINI_API_KEY") -> str:
    env = (ROOT / "app" / "server" / ".env").read_text(encoding="utf-8")
    m = re.search(rf"^{var}=(.+)$", env, re.M)
    if not m:
        sys.exit(f"{var} missing from app/server/.env")
    return m.group(1).strip()


def load_prompt() -> str:
    """Single source of truth: the edge function's embedded SYSTEM_PROMPT."""
    src = (ROOT / "supabase" / "functions" / "extract-prescription" / "index.ts").read_text(
        encoding="utf-8"
    )
    m = re.search(r"const SYSTEM_PROMPT = `(.*?)`;", src, re.S)
    if not m:
        sys.exit("SYSTEM_PROMPT not found in edge function source")
    return m.group(1)


def gemini_extract(model: str, image: Path, prompt: str, key: str) -> dict:
    body = {
        "systemInstruction": {"parts": [{"text": prompt}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": "Extract all medications and metadata from this prescription photo. JSON only."},
                    {
                        "inlineData": {
                            "mimeType": "image/jpeg",
                            "data": base64.b64encode(image.read_bytes()).decode(),
                        }
                    },
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0,
            "maxOutputTokens": 32768,
            "responseMimeType": "application/json",
        },
    }
    out = None
    for attempt in range(4):
        req = urllib.request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as res:
                out = json.load(res)
            break
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 503) and attempt < 3:
                wait = 30 * (attempt + 1)
                print(f"    ({e.code} on {model}, retrying in {wait}s...)")
                time.sleep(wait)
            else:
                raise
    cand = out["candidates"][0]
    parts = cand["content"].get("parts", [])
    text = "".join(p.get("text", "") for p in parts)
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        raise RuntimeError(
            f"bad JSON (finishReason={cand.get('finishReason')}, {len(text)} chars): {e}"
        ) from e


def groq_extract(model: str, image: Path, prompt: str, key: str) -> dict:
    """Same prompt/contract as gemini_extract, via Groq's OpenAI-compatible endpoint."""
    b64 = base64.b64encode(image.read_bytes()).decode()
    body = {
        "model": model,
        "temperature": 0,
        "max_tokens": 8192,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": prompt},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Extract all medications and metadata from this prescription photo. JSON only."},
                    {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}},
                ],
            },
        ],
    }
    for attempt in range(4):
        req = urllib.request.Request(
            "https://api.groq.com/openai/v1/chat/completions",
            data=json.dumps(body).encode(),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {key}",
                # Groq sits behind Cloudflare, which 403s (code 1010) the default
                # Python-urllib user agent.
                "User-Agent": "dawa-model-eval/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as res:
                out = json.load(res)
            break
        except urllib.error.HTTPError as e:
            detail = e.read().decode()[:200]
            if e.code in (429, 500, 503) and attempt < 3:
                print(f"    ({e.code} on {model}, retrying...)")
                time.sleep(20 * (attempt + 1))
            else:
                raise RuntimeError(f"Groq {e.code}: {detail}") from e
    text = out["choices"][0]["message"]["content"]
    return json.loads(text)


def strength_ok(extracted, entry):
    if not extracted or not entry["strengths"]:
        return None
    nums = re.findall(r"\d+(?:\.\d+)?", extracted)
    return all(n in entry["strengths"] for n in nums) if nums else None


def score(extraction: dict, index) -> dict:
    counts = {"high": 0, "medium": 0, "low": 0}
    lines = []
    for m in extraction.get("medications", []):
        query = m.get("name_normalized") or m.get("name_raw") or ""
        entry, s, conf = match(query, index)
        if entry and strength_ok(m.get("strength"), entry) is False:
            conf = "medium" if conf == "high" else conf
        final = min(conf, m.get("confidence", "low"), key=lambda c: RANK[c])
        counts[final] += 1
        brand = entry["brand_name"] if entry else "-- manual --"
        setting = entry["setting_default"] if entry else m.get("setting", "?")
        lines.append(f"  {str(m.get('name_raw')):32.32} -> {brand:26.26} {s:.2f} final:{final:6} [{setting}]")
    return {"counts": counts, "lines": lines, "n": len(extraction.get("medications", []))}


def main():
    models = sys.argv[1:] or DEFAULT_MODELS
    prompt = load_prompt()
    index = load_dictionary()

    for model in models:
        # "groq:<model>" routes to Groq; anything else is a Gemini model id.
        is_groq = model.startswith("groq:")
        name = model[5:] if is_groq else model
        key = load_key("GROQ_API_KEY" if is_groq else "GEMINI_API_KEY")

        print(f"\n{'=' * 20} {model} {'=' * 20}")
        raw = {}
        for fx in FIXTURES:
            img = ROOT / "assets" / "prescriptions" / fx
            t0 = time.time()
            try:
                extraction = (groq_extract if is_groq else gemini_extract)(name, img, prompt, key)
            except Exception as e:  # noqa: BLE001 — report per-fixture API failures and continue
                print(f"\n--- {fx}: API ERROR: {e}")
                continue
            dt = time.time() - t0
            raw[fx] = extraction
            r = score(extraction, index)
            c = r["counts"]
            hm = c["high"] + c["medium"]
            pct = 100 * hm // r["n"] if r["n"] else 0
            print(f"\n--- {fx} ({dt:.0f}s, legibility={extraction.get('document', {}).get('overall_legibility')}, {r['n']} meds)")
            print("\n".join(r["lines"]))
            print(f"  -> {c['high']}H / {c['medium']}M / {c['low']}L   high+medium = {hm}/{r['n']} ({pct}%)")
        out = HERE / f"dryrun-extractions-{model.replace(':', '-').replace('/', '-')}.json"
        out.write_text(json.dumps(raw, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\nraw extractions saved: {out.name}")


if __name__ == "__main__":
    main()
