"""External book context lookup (Open Library -> Google Books -> Wikipedia summary).

Called once on create_book and cached on `books.blurb` / `books.cover_url`.
IMPORTANT (Rule 3): `blurb` and external summaries must NEVER be passed to the
Review Drafting pipeline (Outliner, Writer, Grounding Critic).
"""

from dataclasses import dataclass, field


@dataclass
class BookMetadata:
    title: str
    author: str | None = None
    cover_url: str | None = None
    blurb: str | None = None
    subjects: list[str] = field(default_factory=list)


async def lookup_book_metadata(title: str, author: str | None = None) -> BookMetadata:
    """Stub for M2 Open Library / Google Books / Wikipedia REST summary lookup."""
    raise NotImplementedError("Book metadata lookup will be implemented in M2.")
