"""Flask API for the Meeting Intelligence System."""

from __future__ import annotations

import os
import uuid
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException
from werkzeug.utils import secure_filename

if __package__:
    from .services import gemini_agent, supabase_client
    from .services.errors import APIError, IntegrationError, NotFoundError, ValidationError
    from .services.parser import (
        TranscriptParseError,
        chunk_transcript,
        parse_transcript,
    )
else:
    from services import gemini_agent, supabase_client
    from services.errors import APIError, IntegrationError, NotFoundError, ValidationError
    from services.parser import (
        TranscriptParseError,
        chunk_transcript,
        parse_transcript,
    )


load_dotenv(Path(__file__).with_name(".env"))

MAX_UPLOAD_BYTES = 50 * 1024 * 1024
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES
CORS(app)


def _json_body() -> dict[str, Any]:
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValidationError("Request body must be a JSON object")
    return body


def _safe_filename(filename: str) -> str:
    cleaned = secure_filename(filename)
    if not cleaned:
        raise ValidationError("Filename must contain at least one safe character")
    if Path(cleaned).suffix.lower() != ".txt":
        raise ValidationError(f"'{filename}' is not a .txt transcript")
    return cleaned


def _upload_one(file_storage: Any) -> dict[str, Any]:
    original_name = file_storage.filename or ""
    try:
        filename = _safe_filename(original_name)
        raw_bytes = file_storage.read()
        if not raw_bytes:
            raise ValidationError(f"'{filename}' is empty")
        try:
            transcript_text = raw_bytes.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValidationError(f"'{filename}' must be UTF-8 text") from exc
        parsed = parse_transcript(transcript_text)
        chunks = chunk_transcript(parsed.utterances)
        embeddings = gemini_agent.embed_documents([chunk.content for chunk in chunks])
        meeting_id = str(uuid.uuid4())
        file_path = f"{meeting_id}/{filename}"
        meeting_row = {
            "id": meeting_id,
            "title": Path(filename).stem,
            "file_path": file_path,
            "duration_seconds": parsed.duration_seconds,
            "speakers": parsed.speakers,
        }

        try:
            supabase_client.upload_transcript(file_path, raw_bytes)
            meeting = supabase_client.insert_meeting(meeting_row)
            chunk_rows = []
            for chunk, embedding in zip(chunks, embeddings, strict=True):
                row = {"meeting_id": meeting_id, **chunk.as_dict(), "embedding": embedding}
                chunk_rows.append(row)
            supabase_client.insert_chunks(chunk_rows)
        except Exception as exc:
            rollback_errors = supabase_client.rollback_upload(meeting_id, file_path)
            message = str(exc)
            if rollback_errors:
                message += "; rollback issues: " + "; ".join(rollback_errors)
            raise RuntimeError(message) from exc

        meeting["filename"] = filename
        return {
            "filename": original_name,
            "status": "success",
            "meeting": meeting,
        }
    except Exception as exc:
        return {
            "filename": original_name,
            "status": "error",
            "meeting": None,
            "error": str(exc) or exc.__class__.__name__,
        }


@app.errorhandler(APIError)
def handle_api_error(error: APIError) -> tuple[Any, int]:
    return jsonify({"error": str(error)}), error.status_code


@app.errorhandler(HTTPException)
def handle_http_error(error: HTTPException) -> tuple[Any, int]:
    return jsonify({"error": error.description}), error.code or 500


@app.errorhandler(Exception)
def handle_unexpected_error(error: Exception) -> tuple[Any, int]:
    if isinstance(error, APIError):
        return handle_api_error(error)
    return jsonify({"error": str(error) or "Internal server error"}), 500


@app.get("/api/meetings")
def api_list_meetings() -> Any:
    return jsonify({"meetings": supabase_client.list_meetings()})


@app.get("/api/meetings/<meeting_id>")
def api_get_meeting(meeting_id: str) -> Any:
    meeting = supabase_client.get_meeting(meeting_id)
    file_path = meeting.get("file_path")
    if not file_path:
        raise IntegrationError("Meeting does not have a transcript file path")
    raw_transcript = supabase_client.download_transcript(file_path)
    try:
        parsed = parse_transcript(raw_transcript.decode("utf-8-sig"))
    except (UnicodeDecodeError, TranscriptParseError) as exc:
        raise IntegrationError(f"Stored transcript is invalid: {exc}") from exc
    return jsonify(
        {
            "meeting": meeting,
            "transcript": [utterance.as_dict() for utterance in parsed.utterances],
        }
    )


@app.post("/api/upload")
def api_upload() -> Any:
    files = request.files.getlist("files")
    if not files:
        raise ValidationError("Upload at least one transcript using multipart key 'files'")
    return jsonify({"results": [_upload_one(file) for file in files]})


@app.post("/api/meetings/<meeting_id>/analyze")
def api_analyze_meeting(meeting_id: str) -> Any:
    meeting = supabase_client.get_meeting(meeting_id)
    file_path = meeting.get("file_path")
    if not file_path:
        raise IntegrationError("Meeting does not have a transcript file path")
    raw_transcript = supabase_client.download_transcript(file_path)
    try:
        transcript_text = raw_transcript.decode("utf-8-sig")
        parsed = parse_transcript(transcript_text)
    except (UnicodeDecodeError, TranscriptParseError) as exc:
        raise IntegrationError(f"Stored transcript is invalid: {exc}") from exc
    insights, model_used, fallback_used = gemini_agent.analyze_transcript(
        "\n".join(item.as_transcript_line() for item in parsed.utterances)
    )
    persisted = supabase_client.update_meeting(
        meeting_id,
        {
            "summary": insights["summary"],
            "decisions": insights["decisions"],
            "action_items": insights["action_items"],
            "topics": insights["topics"],
        },
    )
    return jsonify(
        {
            "meeting": persisted,
            "insights": insights,
            "model_used": model_used,
            "fallback_used": fallback_used,
        }
    )


@app.post("/api/chat")
def api_chat() -> Any:
    body = _json_body()
    message = body.get("message")
    meeting_id = body.get("meeting_id")
    history = body.get("history", [])
    if not isinstance(message, str):
        raise ValidationError("message must be a string")
    if meeting_id is not None and not isinstance(meeting_id, str):
        raise ValidationError("meeting_id must be a UUID string or null")
    if not isinstance(history, list) or any(
        not isinstance(item, dict) for item in history
    ):
        raise ValidationError("history must be an array of message objects")
    return jsonify(gemini_agent.chat(message, meeting_id, history))


@app.delete("/api/meetings/<meeting_id>")
def api_delete_meeting(meeting_id: str) -> Any:
    meeting = supabase_client.get_meeting(meeting_id)
    file_path = meeting.get("file_path")
    transcript_bytes = (
        supabase_client.download_transcript(file_path) if file_path else None
    )

    if file_path:
        supabase_client.remove_transcript(file_path)
    try:
        supabase_client.delete_meeting_rows(meeting_id)
    except Exception as exc:
        if file_path and transcript_bytes is not None:
            try:
                supabase_client.upload_transcript(file_path, transcript_bytes)
            except Exception as restore_exc:
                raise IntegrationError(
                    f"{exc}; transcript restore failed: {restore_exc}"
                ) from exc
        raise
    return jsonify({"deleted": True, "meeting_id": meeting_id})


if __name__ == "__main__":
    app.run(
        host=os.getenv("FLASK_HOST", "127.0.0.1"),
        port=int(os.getenv("FLASK_PORT", "5050")),
        debug=False,
    )
