import type { Insights, Meeting, MeetingDetail } from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5050/api").replace(/\/$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error(`Could not connect to the API at ${API_BASE}. Check that the server is running.`);
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      detail = body.error || body.message || detail;
    } catch {
      // Keep the useful HTTP status when the server does not return JSON.
    }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const api = {
  async listMeetings() {
    const data = await request<{ meetings: Meeting[] }>("/meetings");
    return data.meetings || [];
  },
  getMeeting(id: string) {
    return request<MeetingDetail>(`/meetings/${encodeURIComponent(id)}`);
  },
  analyze(id: string) {
    return request<{
      meeting: Meeting;
      insights: Insights;
      model_used?: string;
      fallback_used?: boolean;
    }>(`/meetings/${encodeURIComponent(id)}/analyze`, {
      method: "POST",
    });
  },
  upload(files: File[]) {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    return request<{ results: Array<{ filename: string; status: string; meeting?: Meeting; error?: string }> }>("/upload", {
      method: "POST",
      body: form,
    });
  },
  chat(message: string, meetingId: string | null, history: Array<{ role: string; content: string }>) {
    return request<{
      answer: string;
      citations?: import("./types").Citation[];
      model_used?: string;
      fallback_used?: boolean;
    }>("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, meeting_id: meetingId, history }),
    });
  },
  deleteMeeting(id: string) {
    return request<void>(`/meetings/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};

export function formatTime(seconds?: number) {
  if (seconds === undefined || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
    : `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function formatDuration(seconds?: number) {
  if (seconds === undefined || !Number.isFinite(seconds)) return "Duration unavailable";
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${minutes}m${remainder ? ` ${remainder}s` : ""}`;
}
