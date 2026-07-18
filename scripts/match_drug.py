"""
Reference implementation of the drug-name matcher + its regression test.

This is the spec the Lovable/Supabase edge function must reproduce (there it will use
pg_trgm similarity instead of difflib, but the normalization, thresholds, and safety
rules below are the contract).

Run:  python scripts/match_drug.py
"""
import csv
import difflib
import re
import sys
from collections import defaultdict
from pathlib import Path

DICT_PATH = Path(__file__).resolve().parent.parent / "data" / "drug-dictionary.csv"

# --- Thresholds (chosen empirically against the 3 real test prescriptions) ---
# Rationale: 'Carbomax' (an unreadable scrawl) matched the chemotherapy drug CABOTAX at
# 0.80. Suggesting chemo for an illegible word is unacceptable in a medical app, so the
# floor sits above it. Real readings we must keep: DOXYCYCLIN 0.84, MAGNE B6 0.86.
SUGGEST_FLOOR = 0.82   # below this -> no suggestion at all, user types it manually
HIGH_BAND = 0.92       # at/above this -> green (auto-accepted, still editable)

# Safety rule: clinician-administered drugs (chemo, biologics, infusions) are high-risk to
# suggest wrongly. Never surface one on a fuzzy guess -- require a near-exact match.
CLINIC_MIN = 0.95

# Bug #9 (2026-07-17): the vision model expands illegible FRAGMENTS into confident brands
# ("Sapof" -> "Sapofen", "at" -> "Atrovent"). The pipeline now matches on the raw reading
# rather than the model's normalization, so those fragments reach this matcher directly --
# and a fragment still scores above the floor ("SAPOF" vs SAPOFEN = 0.83). Score alone
# cannot separate a misspelled WORD from a FRAGMENT:
#     DOXYCLINE (9) -> DOXYCYCLIN  0.84   real reading, want a suggestion
#     SAPOF     (5) -> SAPOFEN     0.83   fragment,     want manual entry
# Length can: a short reading that is genuinely legible matches EXACTLY (CURAM -> 1.00),
# a short fragment only ever matches partially. So short readings must be near-exact.
SHORT_QUERY_LEN = 6

NOISE_TOKENS = {
    "IV", "IM", "SC", "PO", "SPRAY", "INJ", "INJECTION", "INJECTABLE", "TAB", "TABLET",
    "TABLETS", "CAP", "CAPS", "CAPSULE", "CAPSULES", "SYRUP", "SUSP", "SUSPENSION",
    "CREAM", "GEL", "DROPS", "INHALER", "PATCH", "SACHET", "SACHETS", "AMP", "AMPOULE",
    "VIAL", "VIALS", "SOLUTION", "EFFERVESCENT", "EFFERV", "EFFER", "FORTE", "RETARD",
    "LP", "SR",
    "MG", "MCG", "ML", "IU", "U", "UI", "MU", "MUI", "G",  # stray units after digit stripping
    "X",  # dosing shorthand leftover: "Adol 1x3" -> "ADOL X" would score 0.80 and be refused
}


def normalize(name):
    name = str(name).upper()
    name = re.sub(r"\b\d+(\.\d+)?\s*(MG|MCG|G|ML|IU|%|MG/ML)?\b", " ", name)
    name = re.sub(r"[^A-Z ]", " ", name)
    return " ".join(t for t in name.split() if t not in NOISE_TOKENS).strip()


def load_dictionary(path=DICT_PATH):
    rows = list(csv.DictReader(open(path, encoding="utf-8")))
    return {r["match_name"]: r for r in rows if r["match_name"]}


def match(raw_name, index):
    """Return (entry|None, score, confidence) for a raw OCR reading."""
    query = normalize(raw_name)
    if not query:
        return None, 0.0, "low"

    best = difflib.get_close_matches(query, list(index), n=1, cutoff=SUGGEST_FLOOR)
    if not best:
        return None, 0.0, "low"

    entry = index[best[0]]
    score = difflib.SequenceMatcher(None, query, best[0]).ratio()

    # Safety: don't suggest high-risk drugs on a fuzzy guess. High-risk =
    #  - clinician-administered (setting 'clinic': infusions, biologics), OR
    #  - any ATC L01 antineoplastic, including ORAL chemo (imatinib-class tablets are
    #    'home' drugs but as dangerous to mis-suggest as IV chemo).
    # Found 2026-07-15: the scrawl "Traxol" was suggested as TAXOL (paclitaxel) at 0.91 —
    # it was classified 'home' (bare "Injection" form), so the clinic gate never fired.
    high_risk = (
        entry["setting_default"] == "clinic"
        or (entry.get("atc") or "").startswith("L01")
    )
    if high_risk and score < CLINIC_MIN:
        return None, score, "low"

    # Bug #9: a short reading is a fragment unless it matches near-exactly.
    if len(query) < SHORT_QUERY_LEN and score < CLINIC_MIN:
        return None, score, "low"

    return entry, score, ("high" if score >= HIGH_BAND else "medium")


# --- Molecule-level features (powered by the National Drugs DB ingredient/ATC enrichment) ---

def build_molecule_index(index):
    """molecule token -> sorted list of brand names that contain it."""
    mol_index = defaultdict(set)
    for entry in index.values():
        for mol in (entry.get("molecule") or "").split("|"):
            if mol:
                mol_index[mol].add(entry["brand_name"])
    return {m: sorted(b) for m, b in mol_index.items()}


def match_generic(raw_name, mol_index):
    """If the reading is a molecule/generic name (e.g. a doctor writes 'Clopidogrel' instead
    of a brand), resolve it to the molecule + the brands that contain it. Returns
    (molecule, [brands]) or (None, []). Brand matching in match() handles brand names; this
    is the complementary path for generic prescribing."""
    query = normalize(raw_name)
    if not query:
        return None, []
    if query in mol_index:
        return query, mol_index[query]
    best = difflib.get_close_matches(query, list(mol_index), n=1, cutoff=0.9)
    if best:
        return best[0], mol_index[best[0]]
    return None, []


def find_duplicate_therapy(entries):
    """Given the matched dictionary rows for a set of confirmed medications, flag any active
    molecule that appears in two or more different brands -- i.e. the patient would be taking
    the same drug twice (e.g. GALVUS MET + GLUCOPHAGE both deliver metformin). Returns a list
    of {'molecule', 'brands'} alerts. This is a safety check the doctor's paper cannot do."""
    by_mol = defaultdict(list)
    for e in entries:
        if not e:
            continue
        for mol in (e.get("molecule") or "").split("|"):
            if mol:
                by_mol[mol].append(e["brand_name"])
    alerts = []
    for mol, brands in sorted(by_mol.items()):
        uniq = sorted(set(brands))
        if len(uniq) >= 2:
            alerts.append({"molecule": mol, "brands": uniq})
    return alerts


# --- Regression test: readings taken from the 3 real prescriptions (docs/OCR-TEST-LOG.md) ---
CASES = [
    # (raw reading, expected brand or None, expected confidence)
    ("Rixathon 500mg IV", "RIXATHON", "high"),      # rx1 - must stay clinic-classified
    ("Plavix 75", "PLAVIX", "high"),                # rx3
    ("Euthyrox 150", "EUTHYROX", "high"),
    ("Galvus met 50/1000", "GALVUS MET", "high"),
    ("Nexium 40", "NEXIUM", "high"),
    ("Telfast 180", "TELFAST", "high"),
    ("Lipanthyl 200", "LIPANTHYL", "high"),
    ("Coversyl", "COVERSYL", "high"),
    ("Ventolin spray", "VENTOLIN", "high"),
    ("Fraxiparine", "FRAXIPARINE", "high"),
    ("Dicynone 60", "DICYNONE", "high"),
    ("Doxycline 100", "DOXYCYCLIN", "medium"),      # rx2 - misspelling corrected
    ("Magni B6", "MAGNE B6", "medium"),             # rx3 - my own misreading corrected
    # Clinician-administered drugs from real oncology/neurology prescriptions (must be clinic
    # AND match near-exactly). These photos were added 2026-07-15; see docs/OCR-TEST-LOG.md.
    ("Paclitaxel 150mg IV", "PACLITAXEL", "high"),  # chemo - triple-negative breast ca rx
    ("Oncaspar 3750 U", "ONCASPAR", "high"),        # pegaspargase - pediatric oncology rx
    ("Kadcyla 100mg", "KADCYLA", "high"),           # T-DM1 antibody-drug conjugate
    ("Octagam 35g", "OCTAGAM", "high"),             # IVIG - see clinic-classification bug below
    # Illegible scrawls MUST NOT resolve to a drug:
    ("Traxol", None, "low"),                        # was matching TAXOL (paclitaxel, chemo)
                                                    # at 0.91 via the bilingual dataset eval
    ("Carbomax", None, "low"),                      # was matching CABOTAX (chemotherapy)
    ("Oviboost", None, "low"),
    ("Vesie Due", None, "low"),
    ("Isophar 240", None, "low"),
    ("Ucedo", None, "low"),
    # Bug #9 (2026-07-17): illegible FRAGMENTS the vision model completed into brands on
    # sa_polyclinic_scrawl.jpg. Each must fall to manual entry, NOT become a suggestion.
    ("Sapof", None, "low"),          # model said "Sapofen"  (0.83 -- above the floor!)
    ("Pul", None, "low"),            # model said "Pulmicort"
    ("at", None, "low"),             # model said "Atrovent" -- from TWO letters
    # ...but a short reading that is genuinely legible must still match:
    ("Curam", "CURAM", "high"),
    ("Adol 1x3", "ADOL", "high"),    # also guards the "X" dosing-shorthand noise token
]

# Clinic-classification assertions: these brands must be routed to the appointment flow,
# never daily home alarms. OCTAGAM was found misclassified 'home' on 2026-07-15 while
# dry-running a real neurology IVIG prescription (a 5-day infusion course would have been
# scheduled as daily pills). Fixed in build_drug_dictionary.py (two-tier form classifier).
CLINIC_SETTING_CASES = ["RIXATHON", "PACLITAXEL", "ONCASPAR", "KADCYLA", "OCTAGAM", "TAXOL"]

# Generic-name matching: (reading, expected molecule, a brand that must appear). If a doctor
# writes the molecule instead of a brand, resolve it. Molecule/ATC data from the National
# Drugs DB enrichment (2026-07-15).
GENERIC_CASES = [
    ("Clopidogrel", "CLOPIDOGREL", "PLAVIX"),
    ("Metformin", "METFORMIN", "GLUCOPHAGE"),
    ("Rituximab", "RITUXIMAB", "RIXATHON"),
]

# Duplicate-therapy detection: GALVUS MET (metformin+vildagliptin) + GLUCOPHAGE (metformin)
# both deliver metformin -> the agent must raise one shared-molecule alert.
DUPLICATE_CASE = ["GALVUS MET", "GLUCOPHAGE"]


def main():
    index = load_dictionary()
    print(f"dictionary entries: {len(index)}\n")
    failures = []
    for raw, want_brand, want_conf in CASES:
        entry, score, conf = match(raw, index)
        got_brand = entry["brand_name"] if entry else None
        ok = (got_brand == want_brand) and (conf == want_conf)
        setting = f"[{entry['setting_default']}]" if entry else ""
        print(f"{'PASS' if ok else 'FAIL'}  {raw:19}-> {str(got_brand):16} {score:.2f} {conf:6} {setting}")
        if not ok:
            failures.append(f"{raw}: expected {want_brand}/{want_conf}, got {got_brand}/{conf}")

    # Setting-classification checks (clinic drugs must never be routed to home alarms).
    print()
    for brand in CLINIC_SETTING_CASES:
        entry = next((e for e in index.values() if e["brand_name"].upper() == brand), None)
        got = entry["setting_default"] if entry else "MISSING"
        ok = got == "clinic"
        print(f"{'PASS' if ok else 'FAIL'}  setting {brand:12}-> {got}")
        if not ok:
            failures.append(f"{brand}: expected clinic setting, got {got}")

    # Generic-name matching: a molecule reading resolves to brands that contain it.
    print()
    mol_index = build_molecule_index(index)
    generic_checks = 0
    for reading, mol, must_include in GENERIC_CASES:
        got_mol, brands = match_generic(reading, mol_index)
        ok = got_mol == mol and must_include in brands
        generic_checks += 1
        print(f"{'PASS' if ok else 'FAIL'}  generic {reading:14}-> {got_mol} ({len(brands)} brands)")
        if not ok:
            failures.append(f"generic {reading}: expected {mol} incl. {must_include}, "
                            f"got {got_mol} incl? {must_include in brands}")

    # Duplicate-therapy detection: two brands sharing an active molecule raise one alert.
    print()
    dup_entries = [index[m] for m in DUPLICATE_CASE if m in index]
    alerts = find_duplicate_therapy(dup_entries)
    dup_ok = any(a["molecule"] == "METFORMIN" and len(a["brands"]) >= 2 for a in alerts)
    print(f"{'PASS' if dup_ok else 'FAIL'}  duplicate-therapy {'+'.join(DUPLICATE_CASE)} -> "
          f"{[a['molecule'] for a in alerts]}")
    if not dup_ok:
        failures.append("duplicate-therapy: expected a METFORMIN alert across 2 brands")

    print()
    if failures:
        print(f"{len(failures)} FAILURE(S):")
        for f in failures:
            print("  -", f)
        sys.exit(1)
    total = len(CASES) + len(CLINIC_SETTING_CASES) + generic_checks + 1
    print(f"All {total} cases passed ({len(CASES)} match + {len(CLINIC_SETTING_CASES)} "
          f"clinic-setting + {generic_checks} generic + 1 duplicate-therapy).")


if __name__ == "__main__":
    main()
