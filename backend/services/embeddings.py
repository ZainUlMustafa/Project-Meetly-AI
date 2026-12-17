"""Local transcript embeddings using a Sentence Transformers model."""

from __future__ import annotations

from threading import Lock
from typing import Any

from .errors import IntegrationError


EMBEDDING_MODEL = "sentence-transformers/all-mpnet-base-v2"
EMBEDDING_DIMENSIONS = 768
_BATCH_SIZE = 16
_MODEL: Any = None
_MODEL_LOCK = Lock()


def _get_model() -> Any:
    global _MODEL
    if _MODEL is not None:
        return _MODEL

    with _MODEL_LOCK:
        if _MODEL is not None:
            return _MODEL
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as exc:
            raise IntegrationError(
                "sentence-transformers is not installed; install backend/requirements.txt",
                503,
            ) from exc

        try:
            _MODEL = SentenceTransformer(EMBEDDING_MODEL, device="cpu")
        except Exception as exc:
            raise IntegrationError(
                f"Unable to load local embedding model '{EMBEDDING_MODEL}': {exc}",
                503,
            ) from exc
    return _MODEL


def _encode(contents: list[str]) -> list[list[float]]:
    try:
        encoded = _get_model().encode(
            contents,
            batch_size=_BATCH_SIZE,
            convert_to_numpy=True,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        vectors = encoded.tolist()
    except IntegrationError:
        raise
    except Exception as exc:
        raise IntegrationError(f"Local transcript embedding failed: {exc}") from exc

    if len(vectors) != len(contents):
        raise IntegrationError("Local embedding model returned an incomplete result")
    if any(len(vector) != EMBEDDING_DIMENSIONS for vector in vectors):
        raise IntegrationError(
            f"Local embedding model must return {EMBEDDING_DIMENSIONS}-dimensional vectors"
        )
    return vectors


def embed_documents(contents: list[str]) -> list[list[float]]:
    """Encode transcript chunks locally for storage in pgvector."""
    if not contents:
        return []
    return _encode(contents)


def embed_query(query: str) -> list[float]:
    """Encode a search query with the same model used for transcript chunks."""
    if not query.strip():
        raise IntegrationError("Cannot embed an empty search query", 400)
    return _encode([query])[0]
