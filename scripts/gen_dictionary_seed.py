"""
Generate chunked INSERT seed files for drug_dictionary from data/drug-dictionary.csv.

Output: supabase/seed/dict_NNN.sql (1000 rows per file), idempotent via a guard:
each file no-ops if drug_dictionary already has more rows than the chunk's start
offset, so a partial load can be resumed by re-running all files in order.

Run:  python -X utf8 scripts/gen_dictionary_seed.py
Load: run each file in order via MCP execute_sql / dashboard SQL editor.
Verify: select count(*) from drug_dictionary;  -> 5763
"""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV = ROOT / "data" / "drug-dictionary.csv"
OUT = ROOT / "supabase" / "seed"
CHUNK = 1000
COLS = [
    "brand_name", "match_name", "strengths", "form", "setting_default",
    "price_lbp", "status", "atc", "ingredient", "molecule", "generic",
]


def lit(v: str) -> str:
    if v is None or v == "":
        return "null"
    return "'" + v.replace("'", "''") + "'"


def main():
    with CSV.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [c for c in COLS if c not in rows[0]]
    if missing:
        raise SystemExit(f"CSV missing expected columns: {missing} (has: {list(rows[0])})")

    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("dict_*.sql"):
        old.unlink()

    n_files = 0
    for start in range(0, len(rows), CHUNK):
        chunk = rows[start : start + CHUNK]
        values = ",\n".join(
            "(" + ", ".join(lit(r.get(c, "")) for c in COLS) + ")" for r in chunk
        )
        sql = (
            f"-- drug_dictionary seed rows {start + 1}..{start + len(chunk)} of {len(rows)}\n"
            f"do $$ begin\n"
            f"  if (select count(*) from drug_dictionary) > {start} then\n"
            f"    raise notice 'chunk starting at {start} already loaded, skipping';\n"
            f"  else\n"
            f"    insert into drug_dictionary ({', '.join(COLS)}) values\n{values};\n"
            f"  end if;\n"
            f"end $$;\n"
        )
        n_files += 1
        (OUT / f"dict_{n_files:03}.sql").write_text(sql, encoding="utf-8")

    print(f"{len(rows)} rows -> {n_files} files in {OUT}")


if __name__ == "__main__":
    main()
