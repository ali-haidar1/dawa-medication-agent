"""
Evaluate the matcher/verify stage against the Kaggle bilingual prescriptions dataset.

Dataset: "Bilingual medical prescriptions [Arabic & English]" (MIT, Noor Alzoghby)
  https://www.kaggle.com/datasets/nooralzoghby/bilingual-medical-prescriptions-arabic-and-english
  561 images + all_prescriptions_clean.json (1,573 annotated medications with
  ground-truth name/dosage/frequency as written by the doctor).

What this measures: if the vision stage reads exactly what the human annotators read,
what does our verify stage (normalize -> MoPH fuzzy match -> molecule fallback) produce?
It quantifies matcher coverage on NON-Lebanese-market prescriptions -- i.e. how often the
agent verifies (green/amber) vs correctly refuses to guess (red / manual entry).

NOTE this is NOT an end-to-end vision accuracy number. It is the ceiling of the verify
stage given perfect reading. Do not conflate the two in the narrative.

Run: python -X utf8 scripts/eval_bilingual_dataset.py
"""
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from match_drug import build_molecule_index, load_dictionary, match, match_generic

DATASET = Path(__file__).resolve().parent.parent / "assets" / "prescriptions"
ANNOTATIONS = DATASET / "all_prescriptions_clean.json"
IMAGES_DIR = DATASET / "prescriptions"


def main():
    data = json.load(open(ANNOTATIONS, encoding="utf-8"))
    images = {p.name for p in IMAGES_DIR.iterdir()}
    records = [r for r in data if r["filename"] in images]

    index = load_dictionary()
    mol_index = build_molecule_index(index)

    outcomes = Counter()
    examples = {"brand_high": [], "brand_medium": [], "generic": [], "none": []}
    total = 0

    for rec in records:
        for med in rec.get("medications", []):
            name = med.get("Medication_name") or med.get("Medication_name_raw")
            if not name:
                continue
            total += 1
            entry, score, conf = match(name, index)
            if entry:
                key = f"brand_{conf}"
                outcomes[key] += 1
                if len(examples.get(key, [])) < 5:
                    examples.setdefault(key, []).append(f"{name} -> {entry['brand_name']} ({score:.2f})")
                continue
            molecule, brands = match_generic(name, mol_index)
            if molecule:
                outcomes["generic_resolved"] += 1
                if len(examples["generic"]) < 5:
                    examples["generic"].append(f"{name} -> {molecule} ({len(brands)} brands)")
            else:
                outcomes["no_match_manual"] += 1
                if len(examples["none"]) < 8:
                    examples["none"].append(name)

    print(f"records: {len(records)} images | annotated medications: {total}\n")
    verified = outcomes["brand_high"] + outcomes["brand_medium"] + outcomes["generic_resolved"]
    for key in ("brand_high", "brand_medium", "generic_resolved", "no_match_manual"):
        pct = 100 * outcomes[key] / total
        print(f"  {key:18} {outcomes[key]:5}  ({pct:.1f}%)")
    print(f"\n  TOTAL verified against registry: {verified} ({100*verified/total:.1f}%)")
    print(f"  Routed to manual entry (red):    {outcomes['no_match_manual']} ({100*outcomes['no_match_manual']/total:.1f}%)")

    print("\n--- examples ---")
    for key, items in examples.items():
        if items:
            print(f"{key}:")
            for it in items:
                print(f"   {it}")


if __name__ == "__main__":
    main()
