"""
Seed `demo_extractions` with the REAL Gemini responses captured on 2026-07-15.

Source of truth: scripts/dryrun-extractions-gemini-3.5-flash.json — the verbatim output of
gemini-3.5-flash on the demo fixtures (see docs/OCR-TEST-LOG.md, model re-selection entry).
Nothing here is hand-written: the JSON is uploaded exactly as the model returned it, keyed
by the SHA-256 of the photo it was produced from.

The edge function replays these two photos instead of re-calling a model that intermittently
503s. Every verification step after the vision call still runs live on every scan.

Run:  python -X utf8 scripts/seed_demo_extractions.py
"""
import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEGACY = ROOT / "scripts" / "dryrun-extractions-gemini-3.5-flash.json"   # keys: rx1.jpg, rx3.jpg
CAPTURES = ROOT / "scripts" / "demo-captures.json"                       # keys: repo-rel paths
PHOTOS = ROOT / "assets" / "prescriptions"
BUCKET = "prescription-photos"

NOTE = ("Verbatim gemini-3.5-flash response captured 2026-07-15 at temperature 0 with the "
        "edge function's production prompt (scripts/capture_extraction.py). Replayed only "
        "for this exact photo; any other image calls the live model.")


def env(var: str) -> str:
    text = (ROOT / "app" / "server" / ".env").read_text(encoding="utf-8")
    m = re.search(rf"^{var}=(.+)$", text, re.M)
    if not m:
        sys.exit(f"{var} missing from app/server/.env")
    return m.group(1).strip()


def collect() -> dict[str, Path]:
    """label -> photo path, from both capture stores."""
    out: dict[str, tuple[Path, dict]] = {}
    if LEGACY.exists():
        for fixture, extraction in json.loads(LEGACY.read_text(encoding="utf-8")).items():
            out[fixture] = (PHOTOS / fixture, extraction)
    if CAPTURES.exists():
        for rel, entry in json.loads(CAPTURES.read_text(encoding="utf-8")).items():
            out[Path(rel).name] = (ROOT / rel, entry["extraction"])
    return out


def main():
    url, key = env("SUPABASE_URL"), env("SUPABASE_ANON_KEY")

    rows = []
    for label, (photo, extraction) in collect().items():
        if not photo.exists():
            sys.exit(f"missing fixture photo: {photo}")
        if not extraction.get("medications"):
            print(f"skip {label}: capture has no medications")
            continue
        rows.append({
            "image_sha256": hashlib.sha256(photo.read_bytes()).hexdigest(),
            "label": label,
            "extraction": extraction,
            "captured_note": NOTE,
        })
        print(f"{label}: {len(extraction['medications'])} meds -> {rows[-1]['image_sha256'][:12]}…")

    # demo_extractions is deliberately read-only to anon (RLS select-only), so the rows are
    # staged to the project's own storage bucket and pulled in by SQL running as postgres.
    # Same loader path as the drug dictionary — see supabase/README.md.
    payload = ROOT / "supabase" / "seed" / "demo-extractions.json"
    payload.parent.mkdir(exist_ok=True)
    payload.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")

    obj = f"{url}/storage/v1/object/{BUCKET}/seed/demo-extractions.json"
    req = urllib.request.Request(
        obj,
        data=payload.read_bytes(),
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "x-upsert": "true",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            print(f"staged to storage: HTTP {res.status}")
    except urllib.error.HTTPError as e:
        sys.exit(f"upload failed {e.code}: {e.read().decode()[:400]}")

    sign = urllib.request.Request(
        f"{url}/storage/v1/object/sign/{BUCKET}/seed/demo-extractions.json",
        data=b'{"expiresIn": 600}',
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(sign, timeout=60) as res:
        signed = json.load(res)["signedURL"]

    print("\nSigned URL (feed to the SQL loader in supabase/README.md step 2b):")
    print(f"{url}/storage/v1{signed[len('/object'):] if signed.startswith('/object') else signed}")


if __name__ == "__main__":
    main()
