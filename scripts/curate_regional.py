"""
Curate the REAL regional prescriptions (Lebanon/Palestine/Saudi folders) that work for us
into assets/prescriptions/curated/regional/, with ground truth in the same shape as the
Kaggle-derived set (../groundtruth.json).

Source of readings: scripts/dryrun-extractions.json (in-session Claude-vision transcriptions;
see docs/OCR-TEST-LOG.md). Expected outcomes are recomputed live against the current matcher,
so re-run this after any dictionary/threshold change.

Tiers:
  gold     — every medication line verifies (brand >=0.82 / generic resolves)
  silver   — >=50% verify; unverified lines are EXPECTED red manual-entry cards
  negative — documents that must yield ZERO medications (reports, lab orders, notes)
Fixtures below 50% (rx2, the 1977 and Egyptian scrawls) stay out — they are stress
fixtures, not demo fixtures; they remain covered by dryrun_vision.py.

Run: python -X utf8 scripts/curate_regional.py
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from match_drug import build_molecule_index, load_dictionary, match, match_generic

BASE = Path(__file__).resolve().parent.parent / "assets" / "prescriptions"
EXTRACTIONS = Path(__file__).resolve().parent / "dryrun-extractions.json"
OUT_DIR = BASE / "curated" / "regional"

SILVER_MIN_RATE = 0.50


def expected_outcome(name, index, mol_index):
    entry, score, conf = match(name, index)
    if entry:
        return {
            "verify": f"brand_{conf}",
            "expected_brand": entry["brand_name"],
            "score": round(score, 2),
            "setting": entry["setting_default"],
        }
    molecule, brands = match_generic(name, mol_index)
    if molecule:
        return {"verify": "generic_resolved", "expected_molecule": molecule,
                "brand_options": brands[:6]}
    return {"verify": "manual_entry_red"}


def main():
    fixtures = json.loads(EXTRACTIONS.read_text(encoding="utf-8"))
    index = load_dictionary()
    mol_index = build_molecule_index(index)

    curated = []
    for key, fx in fixtures.items():
        src = fx.get("source_file")
        if not src or not (BASE / src).exists():
            print(f"skip {key}: missing source_file or image")
            continue
        meds = fx["medications"]

        if not meds:
            tier, lines, verified = "negative", [], 0
        else:
            lines, verified = [], 0
            for m in meds:
                name = m.get("name_normalized") or m["name_raw"]
                outcome = expected_outcome(name, index, mol_index)
                if outcome["verify"] != "manual_entry_red":
                    verified += 1
                lines.append({
                    "ground_truth_name": m["name_raw"],
                    "ground_truth_strength": m.get("strength"),
                    "ground_truth_frequency": m.get("frequency_per_day"),
                    "ground_truth_duration_days": m.get("duration_days"),
                    "vision_confidence": m["confidence"],
                    "expected": outcome,
                })
            rate = verified / len(meds)
            if rate == 1.0:
                tier = "gold"
            elif rate >= SILVER_MIN_RATE:
                tier = "silver"
            else:
                print(f"skip {key}: verify rate {rate:.0%} < {SILVER_MIN_RATE:.0%} (stress fixture)")
                continue

        ext = Path(src).suffix
        out_name = f"{key}{ext}"
        curated.append({
            "fixture": key,
            "filename": out_name,
            "original_source": src,
            "tier": tier,
            "document": fx["document"],
            "medication_count": len(meds),
            "verified_count": verified,
            "medications": lines,
        })
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        shutil.copy2(BASE / src, OUT_DIR / out_name)

    order = {"gold": 0, "silver": 1, "negative": 2}
    curated.sort(key=lambda r: (order[r["tier"]], -r["medication_count"]))
    gt = OUT_DIR / "groundtruth.json"
    json.dump(curated, open(gt, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    for t in ("gold", "silver", "negative"):
        items = [r for r in curated if r["tier"] == t]
        print(f"{t:8} {len(items)}: " + ", ".join(r["fixture"] for r in items))
    print(f"\nwritten: {gt}")


if __name__ == "__main__":
    main()
