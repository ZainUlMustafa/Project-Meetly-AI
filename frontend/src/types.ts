export type Meeting = {
  id: string;
  title: string;
  file_path?: string;
  duration_seconds?: number;
  speakers?: Array<string | { id?: string; name?: string }>;
  summary?: string | null;
  decisions?: unknown[];
  action_items?: unknown[];
  created_at?: string;
};

export type TranscriptLine = {
  start_time: number;
  end_time?: number;
  speaker_id?: string | null;
  text: string;
};

export type MeetingDetail = {
  meeting: Meeting;
  transcript: TranscriptLine[];
};

export type ActionItem = {
  task: string;
  owner?: string;
  deadline?: string;
  context?: string;
  timestamp?: number;
};

export type Topic = string | {
  name?: string;
  topic?: string;
  timestamp?: number | string;
  start_time?: number | string;
  end_time?: number | string;
};

export type Insights = {
  summary?: string;
  decisions?: unknown[];
  action_items?: unknown[];
  topics?: Topic[];
};

export type Citation = {
  meeting_id: string;
  timestamp?: number;
  speaker_id?: string;
  text: string;
  start_time?: number;
  end_time?: number;
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  fallbackModel?: string;
  cacheStatus?: "hit" | "miss" | "store_failed";
  cacheWarning?: string;
};

export type UploadFileState = {
  id: string;
  file: File;
  status: "queued" | "uploading" | "done" | "error";
  message?: string;
};

export type WorkspaceTab = "transcript" | "timeline" | "insights" | "chat";

export type ChatSession = {
  messages: ChatMessage[];
  input: string;
  busy: boolean;
  error: string;
};
