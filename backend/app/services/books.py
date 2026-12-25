"""External book context lookup (Open Library -> Google Books -> Wikipedia summary).

Called once on create_book and cached on `books.blurb` / `books.cover_url`.
IMPORTANT (Rule 3): `blurb` and external summaries must NEVER be passed to the
Review Drafting pipeline (Outliner, Writer, Grounding Critic).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

OPEN_LIBRARY_BASE = "https://openlibrary.org"
GOOGLE_BOOKS_VOLUMES_URL = "https://www.googleapis.com/books/v1/volumes"
WIKIPEDIA_SUMMARY_URL = "https://en.wikipedia.org/api/rest_v1/page/summary"
MAX_SUBJECTS = 8
REQUEST_TIMEOUT_SEC = 8.0


@dataclass
class BookMetadata:
    title: str
    author: str | None = None
    cover_url: str | None = None
    blurb: str | None = None
    subjects: list[str] = field(default_factory=list)


def _extract_description(raw: Any) -> str | None:
    if isinstance(raw, str):
        cleaned = raw.strip()
        return cleaned or None
    if isinstance(raw, dict):
        value = raw.get("value")
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _normalize_subjects(raw: Any) -> list[str]:
    if not isinstance(raw, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        cleaned = item.strip()
        if not cleaned or cleaned.lower() in seen:
            continue
        seen.add(cleaned.lower())
        result.append(cleaned)
        if len(result) >= MAX_SUBJECTS:
            break
    return result


async def _fetch_open_library(
    client: httpx.AsyncClient,
    title: str,
    author: str | None,
    headers: dict[str, str],
) -> BookMetadata | None:
    params: dict[str, Any] = {"title": title, "limit": 1}
    if author:
        params["author"] = author

    resp = await client.get(
        f"{OPEN_LIBRARY_BASE}/search.json",
        params=params,
        headers=headers,
    )
    resp.raise_for_status()
    docs = resp.json().get("docs") or []
    if not docs:
        return None

    doc = docs[0]
    canonical_title = doc.get("title") or title
    author_names = doc.get("author_name") or []
    canonical_author = author_names[0] if author_names else author
    cover_i = doc.get("cover_i")
    cover_url = (
        f"https://covers.openlibrary.org/b/id/{cover_i}-L.jpg" if cover_i else None
    )
    subjects = _normalize_subjects(doc.get("subject"))
    blurb: str | None = None

    work_key = doc.get("key")
    if isinstance(work_key, str) and work_key.startswith("/works/"):
        work_resp = await client.get(
            f"{OPEN_LIBRARY_BASE}{work_key}.json",
            headers=headers,
        )
        if work_resp.status_code == 200:
            work_data = work_resp.json()
            blurb = _extract_description(work_data.get("description"))
            if not subjects:
                subjects = _normalize_subjects(work_data.get("subjects"))
            if not cover_url:
                covers = work_data.get("covers") or []
                if covers:
                    cover_url = f"https://covers.openlibrary.org/b/id/{covers[0]}-L.jpg"

    return BookMetadata(
        title=canonical_title,
        author=canonical_author,
        cover_url=cover_url,
        blurb=blurb,
        subjects=subjects,
    )


async def _fetch_google_books(
    client: httpx.AsyncClient,
    title: str,
    author: str | None,
    headers: dict[str, str],
    api_key: str,
) -> BookMetadata | None:
    query = f"intitle:{title}"
    if author:
        query = f"{query} inauthor:{author}"
    params: dict[str, Any] = {"q": query, "maxResults": 1}
    if api_key:
        params["key"] = api_key

    resp = await client.get(
        GOOGLE_BOOKS_VOLUMES_URL,
        params=params,
        headers=headers,
    )
    resp.raise_for_status()
    items = resp.json().get("items") or []
    if not items:
        return None

    info = items[0].get("volumeInfo") or {}
    authors = info.get("authors") or []
    image_links = info.get("imageLinks") or {}
    cover_url = image_links.get("thumbnail") or image_links.get("smallThumbnail")
    if isinstance(cover_url, str) and cover_url.startswith("http://"):
        cover_url = "https://" + cover_url[len("http://") :]

    return BookMetadata(
        title=info.get("title") or title,
        author=authors[0] if authors else author,
        cover_url=cover_url,
        blurb=_extract_description(info.get("description")),
        subjects=_normalize_subjects(info.get("categories")),
    )


async def _fetch_wikipedia_summary(
    client: httpx.AsyncClient,
    title: str,
    headers: dict[str, str],
) -> str | None:
    """Fetch spoiler-free intro summary ONLY — never scrape full Plot sections."""
    slug = quote(title.strip().replace(" ", "_"), safe="")
    resp = await client.get(f"{WIKIPEDIA_SUMMARY_URL}/{slug}", headers=headers)
    if resp.status_code != 200:
        return None
    data = resp.json()
    if data.get("type") == "disambiguation":
        return None
    return _extract_description(data.get("extract"))


async def lookup_book_metadata(
    title: str,
    author: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> BookMetadata:
    """Resolve canonical title, author, cover_url, subjects, and intro blurb.

    Order:
    1. Open Library (primary, no key)
    2. Google Books (fallback when cover_url or blurb missing)
    3. Wikipedia REST summary intro (fallback when blurb still missing)
    """
    settings = get_settings()
    headers = {"User-Agent": settings.books_user_agent}
    metadata = BookMetadata(title=title.strip(), author=author.strip() if author else None)

    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SEC, follow_redirects=True)
    try:
        # Tier 1: Open Library
        try:
            ol = await _fetch_open_library(http, metadata.title, metadata.author, headers)
            if ol is not None:
                metadata = ol
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Open Library lookup failed for %r: %s", title, exc)

        # Tier 2: Google Books fallback (if blurb or cover missing)
        if not metadata.blurb or not metadata.cover_url:
            try:
                gb = await _fetch_google_books(
                    http,
                    metadata.title,
                    metadata.author,
                    headers,
                    settings.google_books_api_key,
                )
                if gb is not None:
                    if not metadata.author and gb.author:
                        metadata.author = gb.author
                    if not metadata.cover_url and gb.cover_url:
                        metadata.cover_url = gb.cover_url
                    if not metadata.blurb and gb.blurb:
                        metadata.blurb = gb.blurb
                    if not metadata.subjects and gb.subjects:
                        metadata.subjects = gb.subjects
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning("Google Books lookup failed for %r: %s", title, exc)

        # Tier 3: Wikipedia REST Summary intro fallback (spoiler-free intro only)
        if not metadata.blurb:
            try:
                wiki_intro = await _fetch_wikipedia_summary(http, metadata.title, headers)
                if wiki_intro:
                    metadata.blurb = wiki_intro
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning("Wikipedia summary lookup failed for %r: %s", title, exc)
    finally:
        if owns_client:
            await http.aclose()

    return metadata
