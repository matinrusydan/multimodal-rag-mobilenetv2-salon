"""Lightweight async HTTP crawler with SSRF protection and robots.txt checks."""

from __future__ import annotations

import asyncio
from collections import deque
import hashlib
from html.parser import HTMLParser
import ipaddress
import logging
from pathlib import Path
import re
import socket
import time
from typing import Any
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

import httpx

from app.crawler.topic_mapping import SITE_TOPIC_MAP, resolve_topic_from_url

logger = logging.getLogger(__name__)

USER_AGENT = "TIENSalonCrawler/1.0 (+https://tiensalon.my.id)"
MAX_BYTES = 1_500_000
MAX_ROBOTS_BYTES = 256_000
CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")

_BLOCKED_HOST_SUFFIXES = (".local", ".internal", ".localhost")
_CHALLENGE_MARKERS = (
    "verify you are human",
    "checking your browser",
    "just a moment...",
    "cf-turnstile",
    "g-recaptcha",
    "hcaptcha",
)
_SKIP_EXTENSIONS = {
    ".pdf",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".svg",
    ".css",
    ".js",
    ".zip",
    ".mp4",
    ".ico",
    ".woff",
    ".woff2",
}
_VOID_TAGS = {
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
}
_IGNORED_TEXT_TAGS = {
    "script",
    "style",
    "nav",
    "header",
    "footer",
    "aside",
    "form",
    "noscript",
    "svg",
    "iframe",
}
_IGNORED_LINK_TAGS = {"script", "style", "noscript", "svg", "iframe"}
_REDIRECT_CODES = {301, 302, 303, 307, 308}


def _is_forbidden_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        ip_obj = ip_obj.ipv4_mapped
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or ip_obj in CGNAT_NET
    )


async def validate_crawl_url(url: str, *, resolve_dns: bool = True) -> str:
    """Validate URL scheme/host and reject internal, loopback, or CGNAT targets."""
    cleaned = url.strip()
    if not cleaned:
        raise ValueError("URL crawl kosong")

    parsed = urlsplit(cleaned)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        raise ValueError(f"Skema URL tidak didukung: {scheme or 'empty'}")
    if parsed.username or parsed.password:
        raise ValueError("URL tidak boleh mengandung kredensial")

    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Port URL tidak valid") from exc

    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        raise ValueError("Hostname URL tidak valid")
    if host == "localhost" or any(host.endswith(suf) for suf in _BLOCKED_HOST_SUFFIXES):
        raise ValueError(f"Host internal tidak diizinkan: {host}")

    literal_ip: ipaddress.IPv4Address | ipaddress.IPv6Address | None = None
    try:
        literal_ip = ipaddress.ip_address(host)
    except ValueError:
        literal_ip = None

    if literal_ip is not None:
        if _is_forbidden_ip(literal_ip):
            raise ValueError(f"Alamat IP privat/internal diblokir: {host}")
    elif resolve_dns:
        lookup_port = port or (443 if scheme == "https" else 80)
        try:
            infos = await asyncio.to_thread(
                socket.getaddrinfo, host, lookup_port, type=socket.SOCK_STREAM
            )
        except OSError as exc:
            raise ValueError(f"DNS lookup gagal untuk host: {host}") from exc
        if not infos:
            raise ValueError(f"DNS lookup kosong untuk host: {host}")
        for info in infos:
            addr_raw = str(info[4][0]).split("%")[0]
            ip_obj = ipaddress.ip_address(addr_raw)
            if _is_forbidden_ip(ip_obj):
                raise ValueError(
                    f"Host me-resolve ke IP diblokir: {host} -> {addr_raw}"
                )

    return urlunsplit((scheme, parsed.netloc, parsed.path or "/", parsed.query, ""))


class HtmlToMarkdownParser(HTMLParser):
    """Extract clean Markdown content, page title, and body links from HTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.title_parts: list[str] = []
        self.links: list[str] = []
        self._article: list[str] = []
        self._main: list[str] = []
        self._body: list[str] = []

    def _emit(self, token: str) -> None:
        if set(self.stack) & _IGNORED_TEXT_TAGS:
            return
        if "article" in self.stack:
            self._article.append(token)
        if "main" in self.stack:
            self._main.append(token)
        if "body" in self.stack:
            self._body.append(token)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if tag not in _VOID_TAGS:
            self.stack.append(tag)

        if (
            tag == "a"
            and "body" in self.stack
            and not (set(self.stack) & _IGNORED_LINK_TAGS)
        ):
            for key, val in attrs:
                if key.lower() == "href" and val:
                    self.links.append(val.strip())
                    break

        if tag == "h1":
            self._emit("\n# ")
        elif tag in {"h2", "h3"}:
            self._emit("\n## ")
        elif tag == "li":
            self._emit("\n- ")
        elif tag in {"p", "br", "div", "blockquote", "section"}:
            self._emit("\n")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in {"h1", "h2", "h3", "p", "div", "li", "blockquote", "section"}:
            self._emit("\n")
        if tag in self.stack:
            idx = len(self.stack) - 1 - self.stack[::-1].index(tag)
            self.stack = self.stack[:idx]

    def handle_data(self, data: str) -> None:
        if "title" in self.stack and not (set(self.stack) & _IGNORED_LINK_TAGS):
            self.title_parts.append(data)
        if not data.strip():
            if data and (
                "article" in self.stack or "main" in self.stack or "body" in self.stack
            ):
                self._emit(" ")
            return
        cleaned = re.sub(r"\s+", " ", data)
        self._emit(cleaned)

    @staticmethod
    def _clean_block(parts: list[str]) -> str:
        raw = "".join(parts)
        lines = [" ".join(line.split()) for line in raw.splitlines()]
        non_empty = [line for line in lines if line]
        return "\n\n".join(non_empty)

    def title(self) -> str:
        return " ".join(" ".join(self.title_parts).split())

    def markdown(self) -> str:
        """Prefer `<article>` or `<main>` when substantial, falling back to `<body>`."""
        for candidate in (self._article, self._main, self._body):
            text = self._clean_block(candidate)
            if len(text) >= 120:
                return text
        return self._clean_block(self._body)


def make_crawled_filename(url: str) -> str:
    """Build a safe `crawled-*.md` filename matching `knowledge.py` constraints."""
    parsed = urlsplit(url)
    host_slug = re.sub(r"[^a-zA-Z0-9]+", "-", (parsed.hostname or "site")).strip("-")
    host_slug = host_slug or "site"
    raw_path = (parsed.path or "").strip("/")
    path_slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", raw_path).strip("-.") or "index"
    base = f"crawled-{host_slug}-{path_slug}"
    if len(base) <= 93 and not parsed.query:
        return f"{base}.md"
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()[:8]
    max_prefix = 93 - 1 - len(digest)
    trimmed = base[:max_prefix].rstrip("-.") or "crawled-page"
    return f"{trimmed}-{digest}.md"


def _resolve_topic(url: str) -> str:
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower()
    path = parsed.path.rstrip("/") or "/"
    if "tiensalon" in host:
        return resolve_topic_from_url(url)
    for pattern, _topic in SITE_TOPIC_MAP:
        if pattern != r"^/$" and re.match(pattern, path, re.IGNORECASE):
            return resolve_topic_from_url(url)
    return "tips-perawatan"


def _has_challenge(html_or_text: str) -> bool:
    lowered = html_or_text.casefold()
    return any(marker in lowered for marker in _CHALLENGE_MARKERS)


async def _read_limited(
    client: httpx.AsyncClient, url: str, limit: int
) -> tuple[int, dict[str, str], bytes]:
    async with client.stream("GET", url, follow_redirects=False) as response:
        content = bytearray()
        async for chunk in response.aiter_bytes():
            content.extend(chunk)
            if len(content) > limit:
                raise ValueError("HTTP content exceeds size limit")
        return response.status_code, dict(response.headers), bytes(content)


async def _load_robots(
    client: httpx.AsyncClient,
    scheme: str,
    netloc: str,
    cache: dict[str, RobotFileParser | None],
    *,
    resolve_dns: bool,
) -> RobotFileParser | None:
    origin = f"{scheme}://{netloc}"
    if origin in cache:
        return cache[origin]

    robots_url = f"{origin}/robots.txt"
    rp = RobotFileParser(robots_url)
    try:
        current = robots_url
        for _ in range(3):
            valid = await validate_crawl_url(current, resolve_dns=resolve_dns)
            status, headers, raw = await _read_limited(client, valid, MAX_ROBOTS_BYTES)
            if status in _REDIRECT_CODES:
                loc = headers.get("location", "").strip()
                if not loc:
                    cache[origin] = None
                    return None
                current = urljoin(valid, loc)
                continue
            if status in {404, 410}:
                rp.parse([])
                cache[origin] = rp
                return rp
            if (
                status == 200
                and "html" not in headers.get("content-type", "").casefold()
            ):
                rp.parse(raw.decode("utf-8", errors="replace").splitlines())
                cache[origin] = rp
                return rp
            cache[origin] = None
            return None
    except (httpx.HTTPError, ValueError):
        cache[origin] = None
        return None

    cache[origin] = None
    return None


async def _fetch_html_page(
    client: httpx.AsyncClient,
    url: str,
    robots_cache: dict[str, RobotFileParser | None],
    last_fetch: dict[str, float],
    *,
    delay_seconds: float,
    resolve_dns: bool,
) -> tuple[str | None, str | None, str | None]:
    """Return `(final_url, html_text, skip_reason)` with SSRF and robots checks."""
    current = url
    for _ in range(5):
        valid = await validate_crawl_url(current, resolve_dns=resolve_dns)
        parsed = urlsplit(valid)
        rp = await _load_robots(
            client,
            parsed.scheme,
            parsed.netloc,
            robots_cache,
            resolve_dns=resolve_dns,
        )
        if rp is None or not rp.can_fetch(USER_AGENT, valid):
            return None, None, "robots_disallow"

        raw_delay = rp.crawl_delay(USER_AGENT) or rp.crawl_delay("*") or 0
        try:
            robots_delay = float(raw_delay)
        except (TypeError, ValueError):
            robots_delay = 0.0
        if robots_delay > 5.0:
            return None, None, "robots_delay_exceeds_budget"

        wait_target = max(delay_seconds, robots_delay)
        elapsed = time.monotonic() - last_fetch.get(parsed.netloc, -1e9)
        if wait_target > 0 and elapsed < wait_target:
            await asyncio.sleep(wait_target - elapsed)
        last_fetch[parsed.netloc] = time.monotonic()

        status, headers, raw = await _read_limited(client, valid, MAX_BYTES)
        if status in _REDIRECT_CODES:
            loc = headers.get("location", "").strip()
            if not loc:
                return None, None, "invalid_redirect"
            current = urljoin(valid, loc)
            continue
        if status == 403:
            return None, None, "http_403"
        if status != 200:
            return None, None, f"http_{status}"
        if "html" not in headers.get("content-type", "").casefold():
            return None, None, "non_html"

        html = raw.decode("utf-8", errors="replace")
        if _has_challenge(html):
            return None, None, "antibot_challenge"
        return valid, html, None

    return None, None, "too_many_redirects"


def _in_seed_scope(
    candidate: str, seed_origin: tuple[str, str], seed_prefix: str
) -> bool:
    parsed = urlsplit(candidate)
    if (parsed.scheme.lower(), parsed.netloc.lower()) != seed_origin:
        return False
    lowered_path = parsed.path.lower()
    if any(lowered_path.endswith(ext) for ext in _SKIP_EXTENSIONS):
        return False
    if seed_prefix == "/":
        return True
    return parsed.path == seed_prefix or parsed.path.startswith(seed_prefix + "/")


def _front_matter_line(key: str, value: str) -> str:
    clean = " ".join(value.replace("\r", " ").replace("\n", " ").split()).strip("'\"")
    return f"{key}: {clean}"


async def crawl_urls(
    targets: list[str],
    *,
    output_dir: Path,
    max_pages_per_target: int = 3,
    max_total_pages: int = 12,
    delay_seconds: float = 0.8,
    time_budget_seconds: float = 40.0,
    transport: httpx.AsyncBaseTransport | None = None,
    resolve_dns: bool = True,
) -> dict[str, list[dict[str, Any]]]:
    """Crawl `targets` using bounded HTTP fetches and write `crawled-*.md` files."""
    out_root = Path(output_dir)
    out_root.mkdir(parents=True, exist_ok=True)

    crawled: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    visited: set[str] = set()
    robots_cache: dict[str, RobotFileParser | None] = {}
    last_fetch: dict[str, float] = {}
    deadline = time.monotonic() + max(1.0, time_budget_seconds)

    async with httpx.AsyncClient(
        headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
        timeout=10.0,
        transport=transport,
    ) as client:
        for raw_seed in targets:
            if len(crawled) >= max_total_pages or time.monotonic() >= deadline:
                break

            try:
                seed = await validate_crawl_url(raw_seed, resolve_dns=resolve_dns)
            except ValueError as exc:
                skipped.append({"url": raw_seed, "reason": str(exc)})
                continue

            seed_parsed = urlsplit(seed)
            seed_origin = (seed_parsed.scheme.lower(), seed_parsed.netloc.lower())
            seed_prefix = seed_parsed.path.rstrip("/") or "/"
            queue: deque[str] = deque([seed])
            seed_count = 0

            while (
                queue
                and seed_count < max_pages_per_target
                and len(crawled) < max_total_pages
                and time.monotonic() < deadline
            ):
                candidate = queue.popleft()
                if candidate in visited:
                    continue
                visited.add(candidate)

                try:
                    final_url, html, skip_reason = await _fetch_html_page(
                        client,
                        candidate,
                        robots_cache,
                        last_fetch,
                        delay_seconds=delay_seconds,
                        resolve_dns=resolve_dns,
                    )
                except (httpx.HTTPError, ValueError, asyncio.TimeoutError) as exc:
                    skipped.append(
                        {"url": candidate, "reason": f"{type(exc).__name__}: {exc}"}
                    )
                    continue

                if skip_reason or final_url is None or html is None:
                    skipped.append(
                        {"url": candidate, "reason": skip_reason or "skipped"}
                    )
                    continue

                visited.add(final_url)
                parser = HtmlToMarkdownParser()
                parser.feed(html)
                parser.close()

                md_body = parser.markdown()
                if len(md_body) < 120:
                    skipped.append({"url": final_url, "reason": "content_too_short"})
                elif _has_challenge(md_body):
                    skipped.append({"url": final_url, "reason": "antibot_challenge"})
                else:
                    filename = make_crawled_filename(final_url)
                    title = (
                        parser.title()
                        or urlsplit(final_url).path.strip("/")
                        or "Artikel"
                    )
                    topic = _resolve_topic(final_url)
                    header = "\n".join(
                        [
                            "---",
                            _front_matter_line("topic", topic),
                            _front_matter_line("source", final_url),
                            _front_matter_line("title", title),
                            "type: crawled",
                            "---",
                        ]
                    )
                    full_md = f"{header}\n\n{md_body}\n"
                    (out_root / filename).write_text(full_md, encoding="utf-8")
                    crawled.append(
                        {
                            "file": filename,
                            "url": final_url,
                            "title": title,
                            "chars": len(full_md),
                        }
                    )
                    seed_count += 1

                for href in parser.links:
                    if href.startswith(("#", "mailto:", "javascript:", "tel:")):
                        continue
                    joined = urljoin(final_url, href)
                    parsed_link = urlsplit(joined)
                    normalized_link = urlunsplit(
                        (
                            parsed_link.scheme.lower(),
                            parsed_link.netloc,
                            parsed_link.path or "/",
                            parsed_link.query,
                            "",
                        )
                    )
                    if normalized_link not in visited and _in_seed_scope(
                        normalized_link, seed_origin, seed_prefix
                    ):
                        queue.append(normalized_link)

    return {"crawled": crawled, "skipped": skipped}
