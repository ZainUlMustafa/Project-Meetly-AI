import type { Insights, Meeting, MeetingDetail } from "../types";
import { supabase, supabaseAnonKeyValue, supabaseFunctionBaseUrl } from "./supabase";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!supabase || !supabaseFunctionBaseUrl) {
    throw new Error("Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.local.");
  }
  const { data, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error(`Unable to read your session: ${sessionError.message}`);
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Sign in to access your meeting workspace.");

  const headers = new Headers(init?.headers);
  headers.set("apikey", supabaseAnonKeyValue);
  headers.set("Authorization", `Bearer ${accessToken}`);

  let response: Response;
  try {
    response = await fetch(`${supabaseFunctionBaseUrl}${path}`, { ...init, headers });
  } catch {
    throw new Error("Could not connect to the Supabase API. Check the Edge Function deployment and network.");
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
      citations?: import("../types").Citation[];
      model_used?: string;
      fallback_used?: boolean;
      cache_status: "hit" | "miss" | "store_failed";
      cache_warning?: string;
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

