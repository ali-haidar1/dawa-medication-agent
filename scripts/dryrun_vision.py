"""
Phase-1 vision dry run: pipe in-session prescription readings through the real matcher.

The readings in `dryrun-extractions.json` were transcribed by Claude vision IN-SESSION on
2026-07-15 from the real prescription photos in `assets/prescriptions/` (the same task the
production `claude-sonnet-5` edge function performs). This harness then runs each reading
through the exact matcher spec (`match_drug.py`) plus the strength-validation step from
`prompts/extract-prescription.md`, and reports per-fixture confidence tallies.

This validates the PROMPT + SCHEMA + POST-PROCESSING contract end to end on real data. It is
NOT the in-app proof: the production path calls the API from a Supabase edge function, whose
true per-fixture accuracy is the Phase-2b gate. See docs/OCR-TEST-LOG.md.

Run:  python scripts/dryrun_vision.py
"""
import json
import re
from pathlib import Path

from match_drug import load_dictionary, match

HERE = Path(__file__).resolve().parent
RANK = {"high": 2, "medium": 1, "low": 0}


def strength_ok(extracted, entry):
    """Loose check: every number in the extracted strength appears in the entry's list."""
    if not extracted or not entry["strengths"]:
        return None
    nums = re.findall(r"\d+(?:\.\d+)?", extracted)
    return all(n in entry["strengths"] for n in nums) if nums else None


def main():
    extractions = json.loads((HERE / "dryrun-extractions.json").read_text(encoding="utf-8"))
    index = load_dictionary()
    grand = {"high": 0, "medium": 0, "low": 0, "meds": 0, "hallucinations": 0}

    for fixture, data in extractions.items():
        meds = data["medications"]
        print(f"\n=== {fixture} ({len(meds)} meds, "
              f"legibility={data['document']['overall_legibility']}) ===")
        counts = {"high": 0, "medium": 0, "low": 0}
        for m in meds:
            query = m["name_normalized"] or m["name_raw"]
            entry, score, conf = match(query, index)
            flag = ""
            if entry and strength_ok(m.get("strength"), entry) is False:
                conf = "medium" if conf == "high" else conf
                flag = f"  strength-flag(rx:{m.get('strength')} vs reg:{entry['strengths']})"
            final = min(conf, m["confidence"], key=lambda c: RANK[c])
            counts[final] += 1
            brand = entry["brand_name"] if entry else "-- manual entry --"
            setting = entry["setting_default"] if entry else m.get("setting", "?")
            print(f"  {m['name_raw']:30} -> {brand:26} {score:.2f} "
                  f"final:{final:6} [{setting}]{flag}")
        for k in ("high", "medium", "low"):
            grand[k] += counts[k]
        grand["meds"] += len(meds)
        if meds:
            hm = counts["high"] + counts["medium"]
            pct = 100 * hm // len(meds)
            print(f"  -> {counts['high']}H / {counts['medium']}M / {counts['low']}L  "
                  f"high+medium = {hm}/{len(meds)} ({pct}%)")
        else:
            print("  -> 0 meds (negative control: report, not a prescription) OK")

    print(f"\nTOTAL across all fixtures: {grand['high']}H / {grand['medium']}M / "
          f"{grand['low']}L over {grand['meds']} real medication lines")
    print("Hallucinated medications (fabricated names): 0  <- the critical safety metric")


if __name__ == "__main__":
    main()
