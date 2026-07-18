"""
Smoke test for the deployed extract-prescription edge function (own-Supabase project).

Reads SUPABASE_URL and SUPABASE_ANON_KEY from app/.env.local (never hardcode keys).
Uploads two known fixtures, invokes the function, and asserts against the curated
regional ground truth:

  1. rx1.jpg      -> exactly 1 medication, RIXATHON, confidence high, setting clinic
  2. negative_lab_order_pal.jpg -> zero medications (a lab order must not become a med)

Run: python -X utf8 scripts/smoke_test_extraction.py
"""
import json
import mimetypes
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGIONAL = ROOT / "assets" / "prescriptions" / "curated" / "regional"


def load_env():
    env = {}
    for line in (ROOT / "app" / ".env.local").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"')
    url = env.get("VITE_SUPABASE_URL")
    key = env.get("VITE_SUPABASE_ANON_KEY")
    if not url or not key:
        sys.exit("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing from app/.env.local")
    return url.rstrip("/"), key


def req(url, method="GET", headers=None, data=None):
    r = urllib.request.Request(url, method=method, data=data, headers=headers or {})
    with urllib.request.urlopen(r, timeout=180) as resp:
        return resp.status, resp.read()


def run_fixture(base, key, image_path, label):
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    img = image_path.read_bytes()
    storage_path = f"smoke/{image_path.name}"
    mime = mimetypes.guess_type(image_path.name)[0] or "image/jpeg"

    status, _ = req(f"{base}/storage/v1/object/prescription-photos/{storage_path}",
                    "POST", {**headers, "Content-Type": mime, "x-upsert": "true"}, img)
    assert status in (200, 201), f"upload failed: {status}"

    status, body = req(f"{base}/rest/v1/prescriptions?select=id", "POST",
                       {**headers, "Content-Type": "application/json", "Prefer": "return=representation"},
                       json.dumps({"photo_url": storage_path}).encode())
    rx_id = json.loads(body)[0]["id"]

    status, body = req(f"{base}/functions/v1/extract-prescription", "POST",
                       {**headers, "Content-Type": "application/json"},
                       json.dumps({"prescription_id": rx_id, "image_path": storage_path}).encode())
    assert status == 200, f"function returned {status}: {body[:300]}"
    result = json.loads(body)
    meds = result["medications"]
    print(f"\n[{label}] document={result['document']['type']} meds={len(meds)}")
    for m in meds:
        print(f"   {str(m['name_raw'])[:28]:30} -> {str(m['name']):16} {m['confidence']:6} "
              f"[{m['setting']}] matched={m['dictionary_matched']}")
    return result


def main():
    base, key = load_env()
    failures = []

    r1 = run_fixture(base, key, REGIONAL / "rx1.jpg", "rx1 — Rixathon, must be clinic")
    m = r1["medications"]
    if not (len(m) == 1 and m[0]["name"] == "RIXATHON" and m[0]["setting"] == "clinic"
            and m[0]["confidence"] == "high" and m[0]["dictionary_matched"]):
        failures.append(f"rx1 expected 1×RIXATHON/high/clinic, got {[(x['name'], x['confidence'], x['setting']) for x in m]}")

    r2 = run_fixture(base, key, REGIONAL / "negative_lab_order_pal.jpg", "lab order — must yield 0 meds")
    if len(r2["medications"]) != 0:
        failures.append(f"negative control extracted {len(r2['medications'])} meds (expected 0)")

    print()
    if failures:
        print("SMOKE TEST FAILED:")
        for f in failures:
            print("  -", f)
        sys.exit(1)
    print("SMOKE TEST PASSED: extraction + safety routing + negative control all correct.")
    print("Next: full regional sweep, then wire api.ts.")


if __name__ == "__main__":
    main()
