"""Fixed salon rules and nonclinical boundaries, independent of model availability."""

import re

# Confirmed by the salon owner on 2026-12-25. The service pages state the same rule
# (apps/web/src/data/service-guides.ts), so change both together.
WASH_WAIT_REPLY = (
    "Setelah keratin, smoothing, atau cat rambut di TIEN SALON, tunggu 3 hari "
    "sebelum keramas lagi. Kalau stylist memberi arahan yang berbeda untuk "
    "rambutmu, ikuti arahan itu."
)
# Colour words also describe hair, so they need an "after" word. The rule does not
# cover perming: the owner excluded it.
AFTER_COLOR = re.compile(
    r"(?:setelah|sesudah|habis|abis|pasca|baru)[\s-]+(?:(?:saja|aja)\s+)?"
    r"(?:(?:proses|treatment|perawatan|layanan)\s+)?"
    r"(?:(?:rambut\s+)?di(?:cat|warnai)|(?:me)?(?:nge)?cat|pewarnaan|mewarnai"
    r"|warna|(?:hair\s+)?coloring|color gloss)\b"
)
# Washing before the service, or how often to wash, is a different question.
NOT_ABOUT_WAITING = re.compile(
    r"berapa kali|sering|seminggu|sebelum\s+(?:di)?(?:keratin|smoothing)"
)


def scope_policy(query):
    text = query.casefold()
    # Mixed business questions continue to retrieval so their factual needs are
    # not silently dropped by an early policy-only response.
    if re.search(r"\b(harga|biaya|tarif|durasi|promo|diskon)\b", text):
        return None
    if re.search(r"\b(dosis|resep)\b", text) and re.search(
        r"\b(obat|minum|ketombe|rontok|dokter)\b", text
    ):
        return dict(
            rule="nonclinical_prescription",
            reply="Saya tidak bisa menentukan dosis atau resep obat. Untuk itu, konsultasikan ke dokter atau dokter kulit.",
        )
    internal = re.search(
        r"dipakai|digunakan|pakai apa|produk internal|produk salon", text
    )
    if (
        re.search(r"merek|merk|brand|produk apa", text)
        and internal
        and re.search(r"salon|tien|keratin|smoothing|pewarna", text)
    ):
        return dict(
            rule="confidential_products",
            reply="TIEN SALON tidak menyebutkan merek produk karena tidak berafiliasi dengan merek mana pun. Soal perawatan setelah layanan, tanyakan ke stylist yang menangani kamu.",
        )
    if (
        (re.search(r"keratin|smoothing", text) or AFTER_COLOR.search(text))
        and re.search(r"keramas|cuci rambut", text)
        and re.search(r"kapan|berapa|boleh|hari|jam|setelah|habis", text)
        and not NOT_ABOUT_WAITING.search(text)
    ):
        return dict(rule="aftercare_wash_wait", reply=WASH_WAIT_REPLY)
    return None
