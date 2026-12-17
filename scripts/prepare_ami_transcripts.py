"""Export AMI meeting transcripts as timestamped text files.

Install the dependency with ``pip install datasets``, then run:
``python scripts/prepare_ami_transcripts.py --max-meetings 10``.
Transcript files are written to ``./sample_transcripts`` by default.
"""

import argparse
import os
import re
from collections import defaultdict
from pathlib import Path


def format_timestamp(seconds):
    total_seconds = int(float(seconds))
    hours, remainder = divmod(total_seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02}"


def clean_text(text):
    cleaned = re.sub(r"\s+", " ", str(text)).strip()
    if cleaned and cleaned.isupper() and any(character.isalpha() for character in cleaned):
        cleaned = cleaned[0].upper() + cleaned[1:].lower()
        cleaned = re.sub(r"\bi\b", "I", cleaned)
    return cleaned


def parse_args():
    parser = argparse.ArgumentParser(description="Export AMI meeting transcripts.")
    parser.add_argument("--output-dir", default="./sample_transcripts")
    parser.add_argument("--max-meetings", type=int, default=10)
    parser.add_argument("--split", default="train")
    parser.add_argument("--config", default="ihm")
    args = parser.parse_args()
    if args.max_meetings < 1:
        parser.error("--max-meetings must be at least 1")
    return args


def main():
    args = parse_args()
    from datasets import load_dataset

    print(
        f"Loading edinburghcstr/ami ({args.config}/{args.split}) in streaming mode...",
        flush=True,
    )
    dataset = load_dataset(
        "edinburghcstr/ami",
        args.config,
        split=args.split,
        streaming=True,
    ).select_columns(
        ["meeting_id", "speaker_id", "begin_time", "end_time", "text"]
    )

    meetings = defaultdict(list)
    selected_meetings = set()
    for row in dataset:
        meeting_id = row["meeting_id"]
        if meeting_id not in selected_meetings:
            if len(selected_meetings) >= args.max_meetings:
                break
            selected_meetings.add(meeting_id)
            print(
                f"Collecting meeting {len(selected_meetings)}/"
                f"{args.max_meetings}: {meeting_id}",
                flush=True,
            )

        text = clean_text(row["text"])
        if not text:
            continue
        meetings[meeting_id].append(
            (
                float(row["begin_time"]),
                float(row["end_time"]),
                row["speaker_id"],
                text,
            )
        )

    output_dir = Path(os.path.expanduser(args.output_dir))
    output_dir.mkdir(parents=True, exist_ok=True)

    total_lines = 0
    for meeting_id, segments in meetings.items():
        segments.sort(key=lambda segment: (segment[0], segment[1]))
        output_path = output_dir / f"{meeting_id}.txt"
        with output_path.open("w", encoding="utf-8") as transcript_file:
            for begin_time, end_time, speaker_id, text in segments:
                transcript_file.write(
                    f"[{format_timestamp(begin_time)} - "
                    f"{format_timestamp(end_time)}] ({speaker_id}): {text}\n"
                )
        total_lines += len(segments)

    print(
        f"Wrote {len(meetings)} meeting(s) and {total_lines} line(s) "
        f"to {output_dir.resolve()}"
    )


if __name__ == "__main__":
    main()
