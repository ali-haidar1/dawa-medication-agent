"""
Curate a demo/test fixture set from the Kaggle bilingual prescriptions benchmark.

Selects images whose ground-truth medications verify WELL against the MoPH registry
(these are the prescriptions "that work for us"), copies them into
assets/prescriptions/curated/ and writes a per-image ground-truth file with the
EXPECTED verify-stage outcome for every medication line.

Use: feed a curated image to the vision pipeline; its extraction should reproduce the
ground-truth names, and the verify stage should reproduce the expected outcomes below.
That makes these images end-to-end fixtures with known answers.

Tiers:
  gold   — every annotated med verifies (brand >=0.82 or generic resolves), >=2 meds
  silver — >=70% of meds verify, >=3 meds (the rest route to manual entry, which the
           confirm screen must show as red)

Run: python -X utf8 scripts/curate_benchmark.py
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from match_drug import build_molecule_index, load_dictionary, match, match_generic

BASE = Path(__file__).resolve().parent.parent / "assets" / "prescriptions"
ANNOTATIONS = BASE / "all_prescriptions_clean.json"
IMAGES_DIR = BASE / "prescriptions"
OUT_DIR = BASE / "curated"

GOLD_MIN_MEDS = 2
SILVER_MIN_MEDS = 3
SILVER_MIN_RATE = 0.70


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
        return {
            "verify": "generic_resolved",
            "expected_molecule": molecule,
            "brand_options": brands[:6],
        }
    return {"verify": "manual_entry_red"}


def main():
    data = json.load(open(ANNOTATIONS, encoding="utf-8"))
    images = {p.name for p in IMAGES_DIR.iterdir()}
    index = load_dictionary()
    mol_index = build_molecule_index(index)

    curated = []
    for rec in data:
        if rec["filename"] not in images:
            continue
        meds = [m for m in rec.get("medications", []) if m.get("Medication_name") or m.get("Medication_name_raw")]
        if len(meds) < GOLD_MIN_MEDS:
            continue

        lines, verified = [], 0
        for med in meds:
            name = med.get("Medication_name") or med.get("Medication_name_raw")
            outcome = expected_outcome(name, index, mol_index)
            if outcome["verify"] != "manual_entry_red":
                verified += 1
            lines.append({
                "ground_truth_name": name,
                "ground_truth_dosage": med.get("Dosage"),
                "ground_truth_frequency": med.get("Frequency"),
                "ground_truth_duration": med.get("Duration"),
                "expected": outcome,
            })

        rate = verified / len(meds)
        if rate == 1.0:
            tier = "gold"
        elif rate >= SILVER_MIN_RATE and len(meds) >= SILVER_MIN_MEDS:
            tier = "silver"
        else:
            continue
        curated.append({
            "filename": rec["filename"],
            "tier": tier,
            "medication_count": len(meds),
            "verified_count": verified,
            "verify_rate": round(rate, 2),
            "medications": lines,
        })

    # Most useful demo fixtures first: gold, then most meds.
    curated.sort(key=lambda r: (r["tier"] != "gold", -r["medication_count"]))

    OUT_DIR.mkdir(exist_ok=True)
    for rec in curated:
        shutil.copy2(IMAGES_DIR / rec["filename"], OUT_DIR / rec["filename"])
    gt_path = OUT_DIR / "groundtruth.json"
    json.dump(curated, open(gt_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    gold = [r for r in curated if r["tier"] == "gold"]
    silver = [r for r in curated if r["tier"] == "silver"]
    print(f"curated images : {len(curated)}  (gold {len(gold)}, silver {len(silver)})")
    print(f"copied to      : {OUT_DIR}")
    print(f"ground truth   : {gt_path}")
    print("\ntop gold fixtures (most meds):")
    for r in gold[:10]:
        names = ", ".join(m["ground_truth_name"] for m in r["medications"][:5])
        print(f"  {r['filename']:9} {r['medication_count']} meds — {names[:70]}")


if __name__ == "__main__":
    main()
