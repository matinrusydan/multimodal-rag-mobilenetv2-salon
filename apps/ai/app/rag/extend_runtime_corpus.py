"""Create a new runtime bundle from a verified one plus reviewed additions."""

import argparse
import hashlib
import json
from pathlib import Path

from app.config import BASE_DIR
from app.rag.corpus_loader import load_corpus

SHARED_SOURCE_FIELDS = {
    "source_type": "source_type",
    "source_url": "url",
    "source_date": "document_date",
    "source_date_kind": "date_kind",
    "source_locator": "content_locator",
}


def _dump(value: object) -> bytes:
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def _document(addition: dict, source: dict) -> dict:
    """Return one corpus record carrying the provenance of its source."""
    text = addition["text"]
    return {
        "id": addition["id"],
        "section": addition["section"],
        "text": text,
        "topic": "tips-perawatan",
        "file": f"aftercare/{addition['id'].split(':')[2]}.md",
        "source_id": source["id"],
        **{key: source[field] for key, field in SHARED_SOURCE_FIELDS.items()},
        "content_origin": "assistant-authored Indonesian text from the inspected source; "
        "salon rules confirmed by the owner",
        "scope_limit": addition["scope_limit"],
        "review_status": source["status"],
        "medical_expert_validated": False,
        "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
    }


def extend(base: Path, additions_path: Path, out: Path) -> dict:
    """Write `out` with every document of `base` unchanged, then the additions."""
    if out.exists():
        raise ValueError("Use a new version directory; existing bundles are preserved")
    documents = load_corpus(base / "corpus.json", require_manifest=True)
    register = json.loads((base / "source-register.json").read_text(encoding="utf-8"))
    additions = json.loads(additions_path.read_text(encoding="utf-8"))

    sources = {source["id"]: source for source in additions["sources"]}
    known = register["selected_sources"] + register["excluded_sources"]
    if sources.keys() & {source.get("id") for source in known}:
        raise ValueError("Source ID already used by the base bundle")
    documents += [
        _document(item, sources[item["source_id"]]) for item in additions["documents"]
    ]
    if len({doc["id"] for doc in documents}) != len(documents):
        raise ValueError("Duplicate evidence IDs")

    register["prepared_date"] = additions["prepared_date"]
    register["selected_sources"] += additions["sources"]
    register["source_types"] = (
        f"{len(register['selected_sources'])} sources; see source_type on each entry"
    )
    outputs = {"corpus.json": _dump(documents), "source-register.json": _dump(register)}
    manifest = {
        "version": out.name,
        "document_count": len(documents),
        "contains_business_snapshot": False,
        "base_bundle": {
            "version": base.name,
            "manifest_sha256": hashlib.sha256(
                (base / "manifest.json").read_bytes()
            ).hexdigest(),
        },
        "additions": {
            "file": additions_path.name,
            "document_count": len(additions["documents"]),
        },
        "output_sha256": {
            name: hashlib.sha256(content).hexdigest()
            for name, content in outputs.items()
        },
        "review_status": "per_document; no expert or researcher approval implied",
        "runtime": "Use live catalog for prices and durations; no snapshot fallback",
    }
    out.mkdir(parents=True)
    for name, content in {**outputs, "manifest.json": _dump(manifest)}.items():
        (out / name).write_bytes(content)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base", type=Path, default=BASE_DIR / "rag/runtime/curated-care-v1"
    )
    parser.add_argument("--add", type=Path, required=True, help="Reviewed additions")
    parser.add_argument("--out", type=Path, required=True, help="New version folder")
    args = parser.parse_args()
    manifest = extend(args.base, args.add, args.out)
    print(
        json.dumps({"output": str(args.out), "documents": manifest["document_count"]})
    )


if __name__ == "__main__":
    main()
