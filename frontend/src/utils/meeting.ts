import type { ActionItem } from "../types";

const speakerPalette = [
  "speaker-blue", "speaker-violet", "speaker-orange", "speaker-green", "speaker-pink", "speaker-cyan",
];

export function speakerColor(speaker?: string | null) {
  if (!speaker) return "speaker-muted";
  const hash = [...speaker].reduce((value, char) => value + char.charCodeAt(0), 0);
  return speakerPalette[hash % speakerPalette.length];
}

export function speakerName(value?: string | { id?: string; name?: string }) {
  if (!value) return "Speaker";
  return typeof value === "string" ? value : value.name || value.id || "Speaker";
}

export function parseTimestamp(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return undefined;
  const timestamp = value.match(/^(\d+):([0-5]\d):([0-5]\d)$/);
  if (timestamp) {
    return Number(timestamp[1]) * 3600 + Number(timestamp[2]) * 60 + Number(timestamp[3]);
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

export type DecisionInsight = {
  text: string;
  evidence?: string;
  speakerId?: string;
  timestamp?: number;
};

export function normalizeDecision(item: unknown): DecisionInsight {
  if (typeof item === "string") return { text: item };
  const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
  return {
    text: String(row.decision ?? row.text ?? row.description ?? row.title ?? ""),
    evidence: row.evidence ? String(row.evidence) : undefined,
    speakerId: row.speaker_id ? String(row.speaker_id) : row.speaker ? String(row.speaker) : undefined,
    timestamp: parseTimestamp(row.timestamp ?? row.start_time),
  };
}

export function normalizeAction(item: unknown): ActionItem {
  if (typeof item === "string") return { task: item };
  const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
  return {
    task: String(row.task ?? row.action ?? row.text ?? row.description ?? "Action item"),
    owner: row.owner ? String(row.owner) : row.assignee ? String(row.assignee) : undefined,
    deadline: row.deadline ? String(row.deadline) : row.due_date ? String(row.due_date) : undefined,
    context: row.context ? String(row.context) : row.notes ? String(row.notes) : undefined,
    timestamp: parseTimestamp(row.timestamp ?? row.start_time),
  };
}
