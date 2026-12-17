"""Strict parser and chunker for timestamped meeting transcripts."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable


_LINE_PATTERN = re.compile(
    r"^\[(\d{2}):([0-5]\d):([0-5]\d) - "
    r"(\d{2}):([0-5]\d):([0-5]\d)\] "
    r"\(([A-Za-z0-9][A-Za-z0-9_. -]*)\): (.+)$"
)


class TranscriptParseError(ValueError):
    """Raised when a transcript line is not in the required format."""


@dataclass(frozen=True)
class Utterance:
    start_time: str
    end_time: str
    speaker_id: str
    text: str

    @property
    def start_seconds(self) -> int:
        return timestamp_to_seconds(self.start_time)

    @property
    def end_seconds(self) -> int:
        return timestamp_to_seconds(self.end_time)

    def as_dict(self) -> dict[str, str | int]:
        return {
            "start_time": self.start_seconds,
            "end_time": self.end_seconds,
            "speaker_id": self.speaker_id,
            "text": self.text,
        }

    def as_transcript_line(self) -> str:
        return f"[{self.start_time} - {self.end_time}] ({self.speaker_id}): {self.text}"


@dataclass(frozen=True)
class ParsedTranscript:
    utterances: list[Utterance]
    speakers: list[str]
    duration_seconds: int


@dataclass(frozen=True)
class TranscriptChunk:
    chunk_index: int
    start_time: str
    end_time: str
    speakers: list[str]
    content: str
    utterances: list[Utterance]

    def as_dict(self) -> dict[str, object]:
        return {
            "chunk_index": self.chunk_index,
            "start_time": timestamp_to_seconds(self.start_time),
            "end_time": timestamp_to_seconds(self.end_time),
            "speakers": self.speakers,
            "content": self.content,
        }


def timestamp_to_seconds(timestamp: str) -> int:
    """Convert an HH:MM:SS timestamp to integer seconds."""
    hours, minutes, seconds = (int(value) for value in timestamp.split(":"))
    return hours * 3600 + minutes * 60 + seconds


def seconds_to_timestamp(seconds: int) -> str:
    """Format non-negative seconds as HH:MM:SS."""
    if seconds < 0:
        raise ValueError("Timestamp seconds cannot be negative")
    hours, remainder = divmod(seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


def parse_transcript(text: str) -> ParsedTranscript:
    """Parse every non-empty source line, rejecting malformed input."""
    if not isinstance(text, str) or not text.strip():
        raise TranscriptParseError("Transcript is empty")

    utterances: list[Utterance] = []
    speakers: list[str] = []
    previous_start = -1

    for line_number, raw_line in enumerate(text.splitlines(), start=1):
        match = _LINE_PATTERN.fullmatch(raw_line)
        if match is None:
            raise TranscriptParseError(
                f"Line {line_number} does not match "
                "[HH:MM:SS - HH:MM:SS] (SPEAKER): text"
            )

        start = ":".join(match.group(index) for index in (1, 2, 3))
        end = ":".join(match.group(index) for index in (4, 5, 6))
        speaker_id = match.group(7)
        utterance_text = match.group(8)
        start_seconds = timestamp_to_seconds(start)
        end_seconds = timestamp_to_seconds(end)
        if end_seconds < start_seconds:
            raise TranscriptParseError(
                f"Line {line_number} must not end before it starts"
            )
        if start_seconds < previous_start:
            raise TranscriptParseError(
                f"Line {line_number} is out of chronological order"
            )

        previous_start = start_seconds
        utterances.append(Utterance(start, end, speaker_id, utterance_text))
        if speaker_id not in speakers:
            speakers.append(speaker_id)

    if not utterances:
        raise TranscriptParseError("Transcript contains no utterances")

    return ParsedTranscript(
        utterances=utterances,
        speakers=speakers,
        duration_seconds=max(item.end_seconds for item in utterances),
    )


def chunk_transcript(
    utterances: Iterable[Utterance],
    window_size: int = 15,
    overlap: int = 3,
) -> list[TranscriptChunk]:
    """Create overlapping utterance windows with speaker/time context."""
    items = list(utterances)
    if window_size <= 0 or overlap < 0 or overlap >= window_size:
        raise ValueError("Chunk window and overlap sizes are invalid")
    if not items:
        return []

    step = window_size - overlap
    chunks: list[TranscriptChunk] = []
    for start_index in range(0, len(items), step):
        window = items[start_index : start_index + window_size]
        chunks.append(
            TranscriptChunk(
                chunk_index=len(chunks),
                start_time=window[0].start_time,
                end_time=window[-1].end_time,
                speakers=list(dict.fromkeys(item.speaker_id for item in window)),
                content="\n".join(item.as_transcript_line() for item in window),
                utterances=window,
            )
        )
        if start_index + window_size >= len(items):
            break
    return chunks
