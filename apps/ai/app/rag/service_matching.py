"""Resolve exact catalog names and unambiguous aliases; never guess a price."""

import re

ALIASES = ("hair spa", "haircut", "keratin", "scalp detox", "color gloss", "blowout")

# Everyday words per live catalog category: (label shown to customers, pattern).
# "Smoothing" is left out: the salon has not listed its price separately from keratin.
EVERYDAY = {
    "haircut": (
        "potong rambut",
        r"(?:potong|cukur|pangkas)(?:\s+rambut\w*)?(?!\s+harga)",
    ),
    "hair coloring": (
        "cat rambut",
        r"(?:cat|mengecat|ngecat|warnain|mewarnai|pewarnaan|semir|warna)\s+rambut\w*",
    ),
    "perming": (
        "keriting rambut",
        r"(?:perming|perm|pengeritingan|dikeriting|keritingin|(?<!rambut )(?<!rambutku )keriting)(?:\s+rambut\w*)?",
    ),
    "hair styling": ("blow rambut", r"(?:blow|styling)(?:\s+rambut\w*)?"),
}
_ASKS_LISTED_FACT = re.compile(r"\b(?:harga\w*|biaya\w*|tarif\w*|durasi\w*)\b")


def everyday_label(record):
    """Return the everyday name of a live service, or an empty string."""
    if record.get("business_mode") != "live":
        return ""
    return EVERYDAY.get(
        str(record["fields"].get("category") or "").casefold(), ("", "")
    )[0]


def _everyday_matches(text, records):
    """Match a price or duration question when one live service fits the word."""
    if not _ASKS_LISTED_FACT.search(text):
        return []
    found = []
    for category, (_, pattern) in EVERYDAY.items():
        if re.search(r"(?<!\w)" + pattern + r"(?!\w)", text):
            candidates = [
                d
                for d in records
                if d.get("business_mode") == "live"
                and str(d["fields"].get("category") or "").casefold() == category
            ]
            if len(candidates) == 1:
                found.append(candidates[0])
    return found


def remove_service_words(text, named):
    """Drop the words that already identified `named`, to see what else is asked."""
    for alias in ALIASES:
        text = re.sub(r"(?<!\w)" + re.escape(alias) + r"(?!\w)", " ", text)
    for record in named:
        if everyday_label(record):
            pattern = EVERYDAY[record["fields"]["category"].casefold()][1]
            text = re.sub(r"(?<!\w)" + pattern + r"(?!\w)", " ", text)
    return text


def match_services(query, records):
    text = " ".join(query.casefold().split())
    selected = []
    for record in records:
        name = record["fields"]["name"].casefold()
        if re.search(r"(?<!\w)" + re.escape(name) + r"(?!\w)", text):
            selected.append(record)
    for alias in ALIASES:
        if re.search(r"(?<!\w)" + re.escape(alias) + r"(?!\w)", text):
            candidates = [d for d in records if alias in d["fields"]["name"].casefold()]
            if len(candidates) == 1 and candidates[0] not in selected:
                selected.append(candidates[0])
    selected += [d for d in _everyday_matches(text, records) if d not in selected]
    return selected
