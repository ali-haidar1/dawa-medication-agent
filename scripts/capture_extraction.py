"""
Capture a REAL Gemini vision response for a prescription photo, for demo replay.

Calls the live API with the edge function's exact production prompt (temperature 0) and
merges the verbatim response into scripts/demo-captures.json, keyed by the photo's
repo-relative path. Nothing is hand-authored — whatever the model returns is what gets
stored, and what the demo later replays.

Run:  python -X utf8 scripts/capture_extraction.py assets/prescriptions/curated/regional/extra_paclitaxel.jpg
Then: python -X utf8 scripts/seed_demo_extractions.py     (uploads + loads into Supabase)
"""
import json
import sys
import time
from pathlib import Path

from test_gemini_models import gemini_extract, load_key, load_prompt, score
from match_drug import load_dictionary

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "scripts" / "demo-captures.json"
MODEL = "gemini-3.5-flash"


def main():
    rels = sys.argv[1:]
    if not rels:
        sys.exit("usage: capture_extraction.py <photo path relative to repo root> ...")

    prompt = load_prompt()
    key = load_key("GEMINI_API_KEY")
    index = load_dictionary()

    store = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}

    for rel in rels:
        rel = rel.replace("\\", "/")
        photo = ROOT / rel
        if not photo.exists():
            sys.exit(f"missing photo: {photo}")

        print(f"\n=== {rel}")
        t0 = time.time()
        extraction = gemini_extract(MODEL, photo, prompt, key)
        print(f"    {time.time() - t0:.0f}s, model={MODEL}")

        r = score(extraction, index)
        print("\n".join(r["lines"]))
        c = r["counts"]
        print(f"  -> {c['high']}H / {c['medium']}M / {c['low']}L over {r['n']} meds")

        store[rel] = {"model": MODEL, "extraction": extraction}

    OUT.write_text(json.dumps(store, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nsaved {len(store)} capture(s) -> {OUT.name}")


if __name__ == "__main__":
    main()
