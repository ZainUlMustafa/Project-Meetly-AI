"""Supabase accessors for meetings, transcript chunks, and transcript files."""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

from .errors import IntegrationError, NotFoundError


@lru_cache(maxsize=1)
def get_client() -> Any:
    """Create the service-role Supabase client on first use."""
    url = os.getenv("SUPABASE_URL")
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not service_key:
        raise IntegrationError(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured",
            503,
        )
    try:
        from supabase import create_client

        return create_client(url, service_key)
    except Exception as exc:
        raise IntegrationError(f"Unable to initialize Supabase: {exc}", 503) from exc


def _data(response: Any) -> Any:
    return getattr(response, "data", None)


def list_meetings() -> list[dict[str, Any]]:
    try:
        response = (
            get_client()
            .table("meetings")
            .select("*")
            .order("created_at", desc=True)
            .execute()
        )
        return _data(response) or []
    except IntegrationError:
        raise
    except Exception as exc:
        raise IntegrationError(f"Unable to list meetings: {exc}") from exc


def get_meeting(meeting_id: str) -> dict[str, Any]:
    try:
        response = (
            get_client()
            .table("meetings")
            .select("*")
            .eq("id", meeting_id)
            .limit(1)
            .execute()
        )
        rows = _data(response) or []
    except Exception as exc:
        if isinstance(exc, IntegrationError):
            raise
        raise IntegrationError(f"Unable to retrieve meeting: {exc}") from exc
    if not rows:
        raise NotFoundError(f"Meeting '{meeting_id}' was not found")
    return rows[0]


def insert_meeting(meeting: dict[str, Any]) -> dict[str, Any]:
    try:
        response = get_client().table("meetings").insert(meeting).execute()
        rows = _data(response) or []
        if not rows:
            raise RuntimeError("Supabase did not return the inserted meeting")
        return rows[0]
    except Exception as exc:
        if isinstance(exc, IntegrationError):
            raise
        raise IntegrationError(f"Unable to save meeting: {exc}") from exc


def insert_chunks(chunks: list[dict[str, Any]]) -> None:
    if not chunks:
        return
    try:
        get_client().table("transcript_chunks").insert(chunks).execute()
    except Exception as exc:
        raise IntegrationError(f"Unable to save transcript chunks: {exc}") from exc


def update_meeting(meeting_id: str, fields: dict[str, Any]) -> dict[str, Any]:
    try:
        response = (
            get_client()
            .table("meetings")
            .update(fields)
            .eq("id", meeting_id)
            .execute()
        )
        rows = _data(response) or []
        if not rows:
            raise NotFoundError(f"Meeting '{meeting_id}' was not found")
        return rows[0]
    except (IntegrationError, NotFoundError):
        raise
    except Exception as exc:
        raise IntegrationError(f"Unable to update meeting: {exc}") from exc


def download_transcript(file_path: str) -> bytes:
    try:
        return get_client().storage.from_("transcripts").download(file_path)
    except Exception as exc:
        raise IntegrationError(f"Unable to download transcript: {exc}") from exc


def upload_transcript(file_path: str, content: bytes) -> None:
    try:
        get_client().storage.from_("transcripts").upload(
            file_path,
            content,
            file_options={"content-type": "text/plain", "upsert": "false"},
        )
    except Exception as exc:
        raise IntegrationError(f"Unable to upload transcript: {exc}") from exc


def remove_transcript(file_path: str) -> None:
    try:
        get_client().storage.from_("transcripts").remove([file_path])
    except Exception as exc:
        raise IntegrationError(f"Unable to remove transcript: {exc}") from exc


def delete_meeting_rows(meeting_id: str) -> None:
    try:
        client = get_client()
        client.table("transcript_chunks").delete().eq("meeting_id", meeting_id).execute()
        client.table("meetings").delete().eq("id", meeting_id).execute()
    except Exception as exc:
        raise IntegrationError(f"Unable to delete meeting records: {exc}") from exc


def rollback_upload(meeting_id: str, file_path: str) -> list[str]:
    """Best-effort removal of all data written during a failed upload."""
    errors: list[str] = []
    try:
        client = get_client()
        client.table("transcript_chunks").delete().eq("meeting_id", meeting_id).execute()
    except Exception as exc:
        errors.append(f"transcript chunks: {exc}")
    try:
        get_client().table("meetings").delete().eq("id", meeting_id).execute()
    except Exception as exc:
        errors.append(f"meeting row: {exc}")
    try:
        remove_transcript(file_path)
    except Exception as exc:
        errors.append(f"stored transcript: {exc}")
    return errors


def search_transcript_chunks(
    embedding: list[float],
    meeting_id: str | None = None,
    match_threshold: float = 0.35,
    match_count: int = 8,
) -> list[dict[str, Any]]:
    try:
        response = get_client().rpc(
            "match_transcript_chunks",
            {
                "query_embedding": embedding,
                "match_threshold": match_threshold,
                "match_count": match_count,
                "filter_meeting_id": meeting_id,
            },
        ).execute()
        return _data(response) or []
    except Exception as exc:
        if isinstance(exc, IntegrationError):
            raise
        raise IntegrationError(f"Transcript search failed: {exc}") from exc
