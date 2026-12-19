import { createClient } from "npm:@supabase/supabase-js@2";
import { analyzeTranscript, APIError, chat } from "./gemini.ts";
import type { Database, DatabaseClient } from "./database.types.ts";
import { chunkTranscript, parseTranscript, TranscriptParseError } from "./parser.ts";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") || "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Vary": "Origin",
};

class RequestError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function authenticatedClient(request: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = request.headers.get("Authorization");
  if (!supabaseUrl || !anonKey) {
    throw new RequestError("Supabase function environment is not configured", 503);
  }
  if (!authorization?.startsWith("Bearer ")) {
    throw new RequestError("Sign in to access this workspace", 401);
  }

  const supabase = createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await supabase.auth.getUser(authorization.slice("Bearer ".length));
  if (error || !data.user) throw new RequestError("Your session is invalid or expired", 401);
  return { supabase, user: data.user };
}

function requestPath(request: Request): string {
  return new URL(request.url).pathname
    .replace(/^\/functions\/v1\/api/, "")
    .replace(/^\/api(?=\/|$)/, "") || "/";
}

function safeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, "_").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new RequestError("Filename must contain at least one safe character");
  }
  if (!cleaned.toLowerCase().endsWith(".txt")) {
    throw new RequestError(`'${filename}' is not a .txt transcript`);
  }
  return cleaned;
}

async function rollbackUpload(
  supabase: DatabaseClient,
  meetingId: string,
  filePath: string,
  fileUploaded: boolean,
) {
  const errors: string[] = [];
  const { error: chunkError } = await supabase.from("transcript_chunks").delete().eq("meeting_id", meetingId);
  if (chunkError) errors.push(`chunks: ${chunkError.message}`);
  if (fileUploaded) {
    const { error } = await supabase.storage.from("transcripts").remove([filePath]);
    if (error) errors.push(`transcript file: ${error.message}`);
  }
  const { error: meetingError } = await supabase.from("meetings").delete().eq("id", meetingId);
  if (meetingError) errors.push(`meeting: ${meetingError.message}`);
  return errors;
}

async function uploadOne(
  supabase: DatabaseClient,
  userId: string,
  file: File,
) {
  const originalName = file.name;
  let meetingId = "";
  let filePath = "";
  let fileUploaded = false;
  try {
    const filename = safeFilename(originalName);
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new RequestError(`'${filename}' exceeds the 50 MB upload limit`, 413);
    }
    if (!file.size) throw new RequestError(`'${filename}' is empty`);

    let transcriptText: string;
    try {
      transcriptText = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
        .replace(/^\uFEFF/, "");
    } catch {
      throw new RequestError(`'${filename}' must be UTF-8 text`);
    }

    const parsed = parseTranscript(transcriptText);
    const chunks = chunkTranscript(parsed.utterances);
    meetingId = crypto.randomUUID();
    filePath = `${meetingId}/${filename}`;
    const { data: meeting, error: insertError } = await supabase
      .from("meetings")
      .insert({
        id: meetingId,
        user_id: userId,
        title: filename.replace(/\.txt$/i, ""),
        file_path: filePath,
        duration_seconds: parsed.duration_seconds,
        speakers: parsed.speakers,
      })
      .select("*")
      .single();
    if (insertError) throw new Error(`Unable to save meeting: ${insertError.message}`);

    const { error: storageError } = await supabase.storage
      .from("transcripts")
      .upload(filePath, await file.arrayBuffer(), {
        contentType: "text/plain",
        upsert: false,
      });
    if (storageError) throw new Error(`Unable to upload transcript: ${storageError.message}`);
    fileUploaded = true;

    const chunkRows = chunks.map((chunk) => ({ meeting_id: meetingId, ...chunk }));
    const { error: chunkError } = await supabase.from("transcript_chunks").insert(chunkRows);
    if (chunkError) throw new Error(`Unable to save transcript chunks: ${chunkError.message}`);

    return { filename: originalName, status: "success", meeting };
  } catch (error) {
    const rollbackErrors = meetingId
      ? await rollbackUpload(supabase, meetingId, filePath, fileUploaded)
      : [];
    const message = errorMessage(error);
    return {
      filename: originalName,
      status: "error",
      meeting: null,
      error: rollbackErrors.length ? `${message}; rollback issues: ${rollbackErrors.join("; ")}` : message,
    };
  }
}

async function uploadFiles(request: Request, supabase: DatabaseClient, userId: string) {
  const form = await request.formData();
  const files = form.getAll("files").filter((value): value is File => value instanceof File);
  if (!files.length) throw new RequestError("Upload at least one transcript using multipart key 'files'");
  if (files.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_BYTES) {
    throw new RequestError("The combined upload size exceeds the 50 MB limit", 413);
  }

  const results: Array<Awaited<ReturnType<typeof uploadOne>>> = [];
  for (const file of files) results.push(await uploadOne(supabase, userId, file));
  return jsonResponse({ results });
}

async function getMeeting(supabase: DatabaseClient, meetingId: string) {
  const { data, error } = await supabase
    .from("meetings")
    .select("*")
    .eq("id", meetingId)
    .maybeSingle();
  if (error) throw new RequestError(`Unable to retrieve meeting: ${error.message}`, 502);
  if (!data) throw new RequestError(`Meeting '${meetingId}' was not found`, 404);
  return data;
}

async function getMeetingDetail(supabase: DatabaseClient, meetingId: string) {
  const meeting = await getMeeting(supabase, meetingId);
  if (!meeting.file_path) throw new RequestError("Meeting does not have a transcript file path", 502);
  const { data, error } = await supabase.storage.from("transcripts").download(meeting.file_path);
  if (error || !data) throw new RequestError(`Unable to download transcript: ${error?.message ?? "No file returned"}`, 502);
  let parsed: ReturnType<typeof parseTranscript>;
  try {
    parsed = parseTranscript((await data.text()).replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error instanceof TranscriptParseError) {
      throw new RequestError(`Stored transcript is invalid: ${error.message}`, 502);
    }
    throw error;
  }
  return {
    meeting,
    transcript: parsed.utterances.map(({ start_seconds, end_seconds, speaker_id, text }) => ({
      start_time: start_seconds,
      end_time: end_seconds,
      speaker_id,
      text,
    })),
  };
}

async function analyzeMeeting(supabase: DatabaseClient, meetingId: string) {
  const detail = await getMeetingDetail(supabase, meetingId);
  const transcript = detail.transcript.map((line) =>
    `[${formatSeconds(line.start_time)} - ${formatSeconds(line.end_time)}] (${line.speaker_id}): ${line.text}`
  ).join("\n");
  const result = await analyzeTranscript(transcript);
  const { data: meeting, error } = await supabase
    .from("meetings")
    .update({
      summary: result.insights.summary,
      decisions: result.insights.decisions,
      action_items: result.insights.action_items,
      topics: result.insights.topics,
    })
    .eq("id", meetingId)
    .select("*")
    .maybeSingle();
  if (error) throw new RequestError(`Unable to save meeting insights: ${error.message}`, 502);
  if (!meeting) throw new RequestError(`Meeting '${meetingId}' was not found`, 404);
  return { meeting, ...result };
}

function formatSeconds(seconds: number): string {
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

async function deleteMeeting(supabase: DatabaseClient, meetingId: string) {
  const meeting = await getMeeting(supabase, meetingId);
  let transcript: Blob | null = null;
  if (meeting.file_path) {
    const { data, error } = await supabase.storage.from("transcripts").download(meeting.file_path);
    if (error) throw new RequestError(`Unable to download transcript before deletion: ${error.message}`, 502);
    transcript = data;
    const { error: removeError } = await supabase.storage.from("transcripts").remove([meeting.file_path]);
    if (removeError) throw new RequestError(`Unable to remove transcript: ${removeError.message}`, 502);
  }

  const { error } = await supabase.from("meetings").delete().eq("id", meetingId);
  if (error) {
    if (meeting.file_path && transcript) {
      const { error: restoreError } = await supabase.storage.from("transcripts").upload(
        meeting.file_path,
        transcript,
        { contentType: "text/plain", upsert: true },
      );
      if (restoreError) {
        throw new RequestError(`Unable to delete meeting: ${error.message}; transcript restore failed: ${restoreError.message}`, 502);
      }
    }
    throw new RequestError(`Unable to delete meeting: ${error.message}`, 502);
  }
  return { deleted: true, meeting_id: meetingId };
}

async function chatRequest(request: Request, supabase: DatabaseClient, userId: string) {
  const body: unknown = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new RequestError("Request body must be a JSON object");
  }
  const value = body as Record<string, unknown>;
  if (typeof value.message !== "string") throw new RequestError("message must be a string");
  if (value.meeting_id !== null && value.meeting_id !== undefined && typeof value.meeting_id !== "string") {
    throw new RequestError("meeting_id must be a UUID string or null");
  }
  if (!Array.isArray(value.history) || value.history.some((item) => !item || typeof item !== "object")) {
    throw new RequestError("history must be an array of message objects");
  }
  const history = value.history.filter((item): item is { role: string; content: string } =>
    typeof (item as Record<string, unknown>).role === "string" &&
    typeof (item as Record<string, unknown>).content === "string"
  );
  return await chat(
    supabase,
    userId,
    value.message,
    typeof value.meeting_id === "string" ? value.meeting_id : null,
    history,
  );
}

async function handle(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { supabase, user } = await authenticatedClient(request);
    const path = requestPath(request);

    if (request.method === "GET" && path === "/meetings") {
      const { data, error } = await supabase.from("meetings").select("*").order("created_at", { ascending: false });
      if (error) throw new RequestError(`Unable to list meetings: ${error.message}`, 502);
      return jsonResponse({ meetings: data ?? [] });
    }
    if (request.method === "POST" && path === "/upload") {
      return await uploadFiles(request, supabase, user.id);
    }
    if (request.method === "POST" && path === "/chat") {
      return jsonResponse(await chatRequest(request, supabase, user.id));
    }

    const analyzeMatch = path.match(/^\/meetings\/([^/]+)\/analyze$/);
    if (request.method === "POST" && analyzeMatch) {
      return jsonResponse(await analyzeMeeting(supabase, decodeURIComponent(analyzeMatch[1])));
    }
    const meetingMatch = path.match(/^\/meetings\/([^/]+)$/);
    if (meetingMatch) {
      const meetingId = decodeURIComponent(meetingMatch[1]);
      if (request.method === "GET") return jsonResponse(await getMeetingDetail(supabase, meetingId));
      if (request.method === "DELETE") return jsonResponse(await deleteMeeting(supabase, meetingId));
    }
    throw new RequestError("API route not found", 404);
  } catch (error) {
    const status = error instanceof APIError || error instanceof RequestError ? error.status : 500;
    return jsonResponse({ error: errorMessage(error) }, status);
  }
}

Deno.serve(handle);
