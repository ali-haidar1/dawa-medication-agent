"""
Convert data/drug-dictionary.csv -> a JSON array for bulk loading into Postgres.

Why JSON and not the CSV: the loader path is
  storage upload -> signed URL -> http_get() in SQL -> json_populate_recordset()
and JSON parsing in Postgres is exact (native), whereas parsing CSV in SQL would
have to hand-handle quoted fields containing commas (e.g. ingredient
"Sodium chloride - 0.45%") — a correctness risk in a medical dictionary.

Also prints the order-independent content checksum that the post-load SQL check
must reproduce, so any corruption in transit is caught.

Run:  python -X utf8 scripts/gen_dictionary_json.py
"""
import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "data" / "drug-dictionary.csv"
OUT = ROOT / "supabase" / "seed" / "drug-dictionary.json"

COLS = [
    "brand_name", "match_name", "strengths", "form", "setting_default",
    "price_lbp", "status", "atc", "ingredient", "molecule", "generic",
]


def main():
    with CSV_PATH.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    missing = [c for c in COLS if c not in rows[0]]
    if missing:
        raise SystemExit(f"CSV missing expected columns: {missing}")

    out = [{c: (r.get(c) or None) for c in COLS} for r in rows]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")

    # Order-independent checksum over the same expression the SQL check uses.
    lines = sorted(
        "|".join((r[c] or "") for c in COLS) for r in out
    )
    digest = hashlib.md5("\n".join(lines).encode("utf-8")).hexdigest()

    print(f"rows      : {len(out)}")
    print(f"bytes     : {OUT.stat().st_size}")
    print(f"checksum  : {digest}")
    print(f"written   : {OUT}")


if __name__ == "__main__":
    main()
