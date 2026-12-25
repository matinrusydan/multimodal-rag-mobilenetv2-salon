"""Last step before a chat reply reaches a customer: plain wording, no internals."""

import re

GUIDE = "panduan perawatan"

_FILE = r"(?<![\w/:.-])[\w-][\w./-]*\.(?:md|json)\b"
# "(Sumber: care.md)", "[care.md]" or "`care.md`" on its own adds nothing to a reply.
_WRAPPED_FILE = re.compile(
    rf"\s*[(\[](?:(?:sumber|lihat|dokumen|berkas|file)\s*:?\s*)?`?{_FILE}(?:#[^)\]\n]*)?`?[)\]]",
    re.IGNORECASE,
)
_SOURCE_LINE = re.compile(
    rf"^\W*sumber\W+`?{_FILE}(?:#[^\n]*)?`?\W*$\n?", re.IGNORECASE | re.MULTILINE
)
_FILE_WITH_SECTION = re.compile(rf"`?{_FILE}#(?=\w)", re.IGNORECASE)
_BARE_FILE = re.compile(rf"(?:\b(?:dokumen|berkas|file)\s+)?`?{_FILE}`?", re.IGNORECASE)
_FORMAL_YOU = re.compile(r"(^|[.!?:]\s+|\n\s*(?:[-•*]\s+)?)?\bAnda\b")


def _you(match: re.Match[str]) -> str:
    start = match.group(1)
    return "kamu" if start is None else f"{start}Kamu"


def normalize_reply(reply: str) -> str:
    """Remove file names, formal address and long dashes; keep facts and citations."""
    text = reply.replace("\r\n", "\n")
    text = _SOURCE_LINE.sub("", text)
    text = _WRAPPED_FILE.sub("", text)
    text = _FILE_WITH_SECTION.sub("", text)
    text = _BARE_FILE.sub(GUIDE, text)
    text = _FORMAL_YOU.sub(_you, text)
    text = re.sub(r"(?<=\d)\s*[–—]\s*(?=\d)", " sampai ", text)
    text = re.sub(r"[ \t]*[–—][ \t]*", ", ", text)
    text = re.sub(r"(?<=\S)[ \t]+([.,;!?])(?=\s|$)", r"\1", text)
    text = re.sub(r"(?<=\S)[ \t]{2,}", " ", text)
    text = re.sub(r"[ \t]+$", "", text, flags=re.MULTILINE)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def public_sources(sources: list[dict]) -> list[dict]:
    """Return the shown sources without document file extensions."""
    return [
        {**source, "file": source["file"].removesuffix(".md")} for source in sources
    ]
