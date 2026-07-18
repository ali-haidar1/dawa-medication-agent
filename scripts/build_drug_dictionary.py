"""
Build data/drug-dictionary.csv from the official Lebanese MoPH drug registry.

Source (official, public):
  Marketed:     https://moph.gov.lb/userfiles/files/HealthCareSystem/Pharmaceuticals/
                DrugsPublicPriceList/10-7-2026/WebMarketed20260710.xls
  Non-marketed: .../10-7-2026/WebNonMarketed20260710.xls
  Index page:   https://moph.gov.lb/en/Pages/3/3101/drugs-public-price-list-

Usage:
  python -m pip install xlrd
  python scripts/build_drug_dictionary.py <marketed.xls> <nonmarketed.xls> data/drug-dictionary.csv

Output columns:
  brand_name       canonical name as registered (what we snap a misread name to)
  match_name       normalized for fuzzy matching (uppercase, digits/punctuation stripped)
  strengths        pipe-separated distinct strengths registered for this brand
  form             most common dosage form
  setting_default  'clinic' (infusions/professionally administered) or 'home'
  price_lbp        official public price in LBP (marketed only; '' if non-marketed)
  status           'marketed' | 'non_marketed'
  atc              WHO ATC therapeutic-class code (from National Drugs DB; '' if unjoined)
  ingredient       active substance + strength, as published (e.g. 'Clopidogrel - 75mg')
  molecule         normalized base molecule token(s), pipe-separated (for generic matching
                   and duplicate-therapy detection), e.g. 'METFORMIN|VILDAGLIPTIN'
  generic          'B' (brand) or 'G' (generic) flag from the National Drugs DB

Optional 4th arg = path to natdb-ingredients.tsv (defaults to data/natdb-ingredients.tsv).
The .xls price lists have no molecule/ATC; that enrichment is scraped separately from the
MoPH "Lebanon National Drugs Database" web UI. See docs/REFERENCES.md.
"""
import csv
import os
import re
import sys
from collections import Counter, defaultdict

import xlrd

# Optional ingredient/ATC enrichment scraped from the MoPH "Lebanon National Drugs Database"
# web UI (https://www.moph.gov.lb/en/Drugs/index/3/4848). The published .xls price lists have
# NO molecule/ATC column; the web DB does. TSV columns: brand, atc, ingredient, brand/generic.
NATDB_DEFAULT = os.path.join(os.path.dirname(__file__), "..", "data", "natdb-ingredients.tsv")

# Salt / form words to strip so an ingredient string collapses to its base molecule token(s).
SALT_WORDS = {
    "HCL", "HYDROCHLORIDE", "SODIUM", "POTASSIUM", "CALCIUM", "MAGNESIUM", "SULFATE",
    "SULPHATE", "MALEATE", "MESYLATE", "MESILATE", "CITRATE", "TARTRATE", "FUMARATE",
    "SUCCINATE", "PHOSPHATE", "ACETATE", "NITRATE", "BROMIDE", "CHLORIDE", "DIHYDRATE",
    "TRIHYDRATE", "MONOHYDRATE", "HYDROGENOSULFATE", "BESYLATE", "VALERATE", "PROPIONATE",
    "ARGININE", "MICRONISED", "MICRONIZED", "DIPROPIONATE", "HEMIFUMARATE", "AXETIL",
    "DISODIUM", "POTASSIC", "BASE", "ANHYDROUS", "PEGOL", "ALFA", "BETA",
}


def extract_molecules(ingredient):
    """'Clopidogrel (hydrogenosulfate) - 75mg' -> ['CLOPIDOGREL'];
       'Metformin HCl - 1,000mg, Vildagliptin - 50mg' -> ['METFORMIN', 'VILDAGLIPTIN'].
    Powers generic-name matching and duplicate-therapy detection."""
    mols = []
    for part in str(ingredient or "").split(","):
        name = part.split(" - ")[0]                 # drop the "- 75mg" dose tail
        name = re.sub(r"\([^)]*\)", " ", name)       # drop parenthetical salt
        name = re.sub(r"[^A-Za-z ]", " ", name).upper()
        toks = [t for t in name.split() if t not in SALT_WORDS and len(t) > 2]
        if toks:
            mol = " ".join(toks).strip()
            if mol and mol not in mols:
                mols.append(mol)
    return mols


def load_natdb(path):
    """normalized brand -> {atc, ingredient, generic} from the scraped web DB (if present)."""
    nat = {}
    if not path or not os.path.exists(path):
        return nat
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            p = line.rstrip("\n").split("\t")
            if len(p) != 4 or not re.match(r"^[A-Z]\d", p[1]):   # valid ATC guards junk rows
                continue
            key = normalize_for_match(p[0])
            if key:
                nat.setdefault(key, {"atc": p[1], "ingredient": p[2], "generic": p[3]})
    return nat


def enrich_lookup(match_name, nat, by_first):
    """Exact join, else a conservative token-prefix join (COVERSYL -> COVERSYL ARGININE)."""
    if match_name in nat:
        return nat[match_name]
    toks = match_name.split()
    if not toks or len(toks[0]) < 4:
        return None
    best = None
    for cand in by_first.get(toks[0], []):
        ct = cand.split()
        n = min(len(toks), len(ct))
        if toks[:n] == ct[:n]:
            if best is None or abs(len(ct) - len(toks)) < abs(len(best.split()) - len(toks)):
                best = cand
    return nat[best] if best else None

# Classify each dosage form as clinic (clinician-administered -> appointment flow) or not.
#
# Two tiers, because the registry has no molecule/ATC column and only a free-text form:
#  - STRONG clinic: infusions / concentrates / perfusions. Always clinic, even if the form
#    also allows an SC route (IVIG and some chemo register as "IV or SC ... for infusion").
#    e.g. OCTAGAM "Solution for IV use" and GAMUNEX-C "IV or SC Solution for infusion".
#  - WEAK clinic: a bare IV/IM injection with no "infusion" wording. Clinic by default, BUT
#    if the same form also names an SC route it is treated as home: SC injectables (heparins,
#    G-CSF, EPO, insulin) are routinely self-administered on a schedule at home.
#    e.g. ENOMEX / NEOGRASTIM "Injectable ... SC/IV" -> home.
# Rationale for OCTAGAM was found by testing a real neurology prescription (2026-07-15).
# Known residual gap: injectable chemo registered as a plain "powder for solution for
# injection" (no infusion wording, no SC) still votes home; documented in docs/REFERENCES.md.
STRONG_CLINIC_RE = re.compile(
    r"INFUSION|PERFUSION|INTRAVEN|CONCENTRATE FOR SOLUTION|POWDER FOR CONCENTRATE", re.I
)
WEAK_CLINIC_RE = re.compile(r"\bI\.?V\.?\b|\bI\.?M\.?\b", re.I)
SC_ROUTE_RE = re.compile(r"\bS\.?C\.?\b|SUBCUTAN", re.I)


def _form_is_clinic(form):
    if STRONG_CLINIC_RE.search(form):
        return True
    if WEAK_CLINIC_RE.search(form):
        return not SC_ROUTE_RE.search(form)
    return False

# Route/dosage-form words a doctor may scribble next to the drug name. They are noise for
# name matching ("Rixathon 500mg IV" must match "RIXATHON"), so strip them from both sides.
NOISE_TOKENS = {
    "IV", "IM", "SC", "PO", "SPRAY", "INJ", "INJECTION", "INJECTABLE", "TAB", "TABLET",
    "TABLETS", "CAP", "CAPS", "CAPSULE", "CAPSULES", "SYRUP", "SUSP", "SUSPENSION",
    "CREAM", "GEL", "DROPS", "INHALER", "PATCH", "SACHET", "SACHETS", "AMP", "AMPOULE",
    "VIAL", "VIALS", "SOLUTION", "EFFERVESCENT", "EFFER", "FORTE", "RETARD", "LP", "SR",
    "U", "UI", "MU", "MUI",  # unit tokens (mirror match_drug.py NOISE_TOKENS)
}

# Mojibake from the workbook's cp1256 code page on French form names.
ENCODING_FIXES = {
    "�": "e",  # replacement char in "Comprim?s Pellicul?s"
}


def clean(text):
    text = str(text or "").strip()
    for bad, good in ENCODING_FIXES.items():
        text = text.replace(bad, good)
    return re.sub(r"\s+", " ", text)


def normalize_for_match(name):
    """'TELFAST 180MG' / 'Rixathon 500mg IV' -> 'TELFAST' / 'RIXATHON'."""
    name = clean(name).upper()
    name = re.sub(r"\b\d+(\.\d+)?\s*(MG|MCG|G|ML|IU|%|MG/ML)?\b", " ", name)
    name = re.sub(r"[^A-Z ]", " ", name)
    tokens = [t for t in name.split() if t not in NOISE_TOKENS]
    return " ".join(tokens).strip()


def display_brand(name):
    """Canonical display name: drop the strength some registrations embed in the brand."""
    name = clean(name)
    # Strip a leading mojibake token: some rows begin with a stray non-ASCII char from the
    # cp1256 decode (e.g. "Α PACLITAXEL" -> "PACLITAXEL"). Only leading, only when it's an
    # isolated non-letter token, so real internal accents (French vaccine names) survive.
    name = re.sub(r"^[^\x00-\x7f]\s+", "", name)
    name = re.sub(r"\s*\b\d+(\.\d+)?\s*(MG|MCG|G|ML|IU|%)\b\s*", " ", name, flags=re.I)
    return re.sub(r"\s+", " ", name).strip() or clean(name)


def infer_setting(forms):
    """Majority vote, NOT any-match.

    A brand often registers both oral and IV formulations (e.g. NEXIUM has 6 oral rows and
    one 'injectable powder for solution for injection and infusion'). Any-matching on
    'infusion' wrongly routed the entire brand to the clinic flow, which would suppress a
    patient's daily reminders for an oral drug. Majority vote keeps NEXIUM 'home' while
    RIXATHON (all-infusion) correctly stays 'clinic'.
    """
    if not forms:
        return "home"
    clinic = sum(1 for f in forms if _form_is_clinic(f))
    return "clinic" if clinic * 2 > len(forms) else "home"


# Tiers 3+4 of the setting classifier (close the "TAXOL gap").
#
# Form text alone cannot classify injectable chemo registered as a bare "Injection" —
# "injection" can't be a clinic marker (insulin/heparin are home injections), so TAXOL
# (paclitaxel, form "Injection") voted home. Found 2026-07-15 while evaluating the Kaggle
# bilingual prescriptions dataset: the scrawl "Traxol" was suggested as TAXOL at 0.91.
#
# Tier 3 — ATC override: an L01 antineoplastic is clinic-administered unless its registered
#   forms are all oral (imatinib/Alecensa-style targeted tablets stay home).
# Tier 4 — unenriched injectables: 62% of entries join the National DB; for the rest we
#   cannot see ATC (TAXOL, ADRIBLASTINA/doxorubicin, 5-FLUOROURACIL all lack it). For those,
#   an injectable-form entry defaults to clinic UNLESS its presentation shows a
#   self-administration device (pre-filled pen/syringe/cartridge — AMGEVITA, ARANESP) or its
#   form names an SC route. Erring toward clinic is the safe direction: a wrong appointment
#   reminder is visible and correctable; chemo scheduled as daily home pills is not.
ORAL_FORM_RE = re.compile(r"TABLET|CAPSULE|COMPRIM|GELULE|G.LULE|ORAL|SYRUP|SACHET", re.I)
INJECTABLE_FORM_RE = re.compile(r"INJECT|VIAL|LYOPH|POWDER FOR SOLUTION", re.I)
SELF_ADMIN_RE = re.compile(r"PEN\b|PREFILLED|PRE-FILLED|SYRINGE|CARTRIDGE", re.I)


def apply_setting_overrides(setting, atc, forms, presentations):
    forms = [f for f in forms if f]
    # Tier 3: ATC L01
    if atc.startswith("L01"):
        if forms and all(ORAL_FORM_RE.search(f) for f in forms):
            return "home"
        return "clinic"
    # Tier 4: unenriched injectable with no self-administration signal
    if (
        not atc
        and setting == "home"
        and forms
        and all(INJECTABLE_FORM_RE.search(f) for f in forms)
        and not any(SC_ROUTE_RE.search(f) for f in forms)
        and not any(SELF_ADMIN_RE.search(p) for p in presentations if p)
    ):
        return "clinic"
    return setting


def read_sheet(path, status):
    book = xlrd.open_workbook(path)
    sheet = book.sheet_by_index(0)
    header = [clean(c).lower() for c in sheet.row_values(0)]
    col = {name: i for i, name in enumerate(header)}
    price_idx = col.get("public price ll")

    for r in range(1, sheet.nrows):
        row = sheet.row_values(r)
        brand = clean(row[col["brand name"]])
        if not brand:
            continue
        price = ""
        if price_idx is not None:
            try:
                price = str(round(float(row[price_idx])))
            except (TypeError, ValueError):
                price = ""
        yield {
            "brand": brand,
            "strength": clean(row[col["strength"]]),
            "presentation": clean(row[col["presentation"]]),
            "form": clean(row[col["form"]]),
            "price": price,
            "status": status,
        }


def main(marketed_path, nonmarketed_path, out_path, natdb_path=NATDB_DEFAULT):
    records = list(read_sheet(marketed_path, "marketed"))
    records += list(read_sheet(nonmarketed_path, "non_marketed"))

    grouped = defaultdict(lambda: {
        "brands": Counter(), "strengths": [], "forms": [],
        "presentations": [], "prices": [], "statuses": set(),
    })

    for rec in records:
        key = normalize_for_match(rec["brand"])
        if not key:
            continue
        g = grouped[key]
        g["brands"][rec["brand"].upper()] += 1
        if rec["strength"] and rec["strength"] not in g["strengths"]:
            g["strengths"].append(rec["strength"])
        if rec["form"]:
            g["forms"].append(rec["form"])
        if rec["presentation"]:
            g["presentations"].append(rec["presentation"])
        if rec["price"]:
            g["prices"].append(rec["price"])
        g["statuses"].add(rec["status"])

    nat = load_natdb(natdb_path)
    by_first = defaultdict(list)
    for k in nat:
        by_first[k.split()[0]].append(k)

    rows = []
    enriched = 0
    for match_name, g in grouped.items():
        # Canonical brand = most frequently registered spelling.
        brand = g["brands"].most_common(1)[0][0]
        form = Counter(g["forms"]).most_common(1)[0][0] if g["forms"] else ""
        e = enrich_lookup(match_name, nat, by_first)
        if e:
            enriched += 1
        setting = infer_setting(g["forms"])
        setting = apply_setting_overrides(
            setting, e["atc"] if e else "", g["forms"], g["presentations"]
        )
        rows.append({
            "brand_name": display_brand(brand),
            "match_name": match_name,
            "strengths": "|".join(g["strengths"][:12]),
            "form": form,
            "setting_default": setting,
            "price_lbp": g["prices"][0] if g["prices"] else "",
            "status": "marketed" if "marketed" in g["statuses"] else "non_marketed",
            "atc": e["atc"] if e else "",
            "ingredient": e["ingredient"] if e else "",
            "molecule": "|".join(extract_molecules(e["ingredient"])) if e else "",
            "generic": e["generic"] if e else "",
        })

    rows.sort(key=lambda r: r["brand_name"])
    with open(out_path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    clinic = sum(1 for r in rows if r["setting_default"] == "clinic")
    print(f"source rows      : {len(records)}")
    print(f"distinct entries : {len(rows)}")
    print(f"clinic-setting   : {clinic}")
    print(f"marketed         : {sum(1 for r in rows if r['status'] == 'marketed')}")
    print(f"ingredient/ATC   : {enriched} enriched from National Drugs DB "
          f"({100 * enriched // len(rows)}%)")
    print(f"written to       : {out_path}")


if __name__ == "__main__":
    argv = sys.argv[1:]
    marketed, nonmarketed, out = argv[0], argv[1], argv[2]
    natdb = argv[3] if len(argv) > 3 else NATDB_DEFAULT
    main(marketed, nonmarketed, out, natdb)
