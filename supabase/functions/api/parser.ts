export type Utterance = {
  start_time: string;
  end_time: string;
  start_seconds: number;
  end_seconds: number;
  speaker_id: string;
  text: string;
};

export type TranscriptChunk = {
  chunk_index: number;
  start_time: number;
  end_time: number;
  speakers: string[];
  content: string;
};

export type ParsedTranscript = {
  utterances: Utterance[];
  speakers: string[];
  duration_seconds: number;
};

const LINE_PATTERN =
  /^\[(\d{2}):([0-5]\d):([0-5]\d) - (\d{2}):([0-5]\d):([0-5]\d)\] \(([A-Za-z0-9][A-Za-z0-9_. -]*)\): (.+)$/;

export class TranscriptParseError extends Error {}

export function timestampToSeconds(timestamp: string): number {
  const [hours, minutes, seconds] = timestamp.split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function secondsToTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new Error("Timestamp seconds must be a non-negative finite number");
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function parseTranscript(text: string): ParsedTranscript {
  const normalized = text.replace(/^\uFEFF/, "");
  if (!normalized.trim()) throw new TranscriptParseError("Transcript is empty");

  const utterances: Utterance[] = [];
  const speakers = new Set<string>();
  let previousStart = -1;
  const lines = normalized.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();

  for (const [index, rawLine] of lines.entries()) {
    const match = LINE_PATTERN.exec(rawLine);
    if (!match) {
      throw new TranscriptParseError(
        `Line ${index + 1} does not match [HH:MM:SS - HH:MM:SS] (SPEAKER): text`,
      );
    }

    const start_time = `${match[1]}:${match[2]}:${match[3]}`;
    const end_time = `${match[4]}:${match[5]}:${match[6]}`;
    const start_seconds = timestampToSeconds(start_time);
    const end_seconds = timestampToSeconds(end_time);
    if (end_seconds < start_seconds) {
      throw new TranscriptParseError(`Line ${index + 1} must not end before it starts`);
    }
    if (start_seconds < previousStart) {
      throw new TranscriptParseError(`Line ${index + 1} is out of chronological order`);
    }

    const speaker_id = match[7];
    utterances.push({
      start_time,
      end_time,
      start_seconds,
      end_seconds,
      speaker_id,
      text: match[8],
    });
    speakers.add(speaker_id);
    previousStart = start_seconds;
  }

  if (!utterances.length) throw new TranscriptParseError("Transcript contains no utterances");
  return {
    utterances,
    speakers: [...speakers],
    duration_seconds: Math.max(...utterances.map((item) => item.end_seconds)),
  };
}

export function chunkTranscript(
  utterances: Utterance[],
  windowSize = 15,
  overlap = 3,
): TranscriptChunk[] {
  if (windowSize <= 0 || overlap < 0 || overlap >= windowSize) {
    throw new Error("Chunk window and overlap sizes are invalid");
  }
  if (!utterances.length) return [];

  const chunks: TranscriptChunk[] = [];
  const step = windowSize - overlap;
  for (let start = 0; start < utterances.length; start += step) {
    const window = utterances.slice(start, start + windowSize);
    chunks.push({
      chunk_index: chunks.length,
      start_time: window[0].start_seconds,
      end_time: window[window.length - 1].end_seconds,
      speakers: [...new Set(window.map((item) => item.speaker_id))],
      content: window
        .map((item) => `[${item.start_time} - ${item.end_time}] (${item.speaker_id}): ${item.text}`)
        .join("\n"),
    });
    if (start + windowSize >= utterances.length) break;
  }
  return chunks;
}
