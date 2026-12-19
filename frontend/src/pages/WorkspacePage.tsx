import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, X } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import AllMeetingsChatView from "../components/AllMeetingsChatView";
import MeetingSidebar from "../components/MeetingSidebar";
import MeetingWorkspace from "../components/MeetingWorkspace";
import UploadDialog from "../components/UploadDialog";
import WelcomePanel from "../components/WelcomePanel";
import WorkspaceHeader from "../components/WorkspaceHeader";
import { api } from "../services/api";
import { supabase } from "../services/supabase";
import type { ChatSession, Citation, Insights, Meeting, MeetingDetail, UploadFileState, WorkspaceTab } from "../types";
import { speakerName } from "../utils/meeting";

type Props = {
  user: User;
};

function createChatSession(): ChatSession {
  return { messages: [], input: "", busy: false, error: "" };
}

function isSuccessfulUpload(status: string) {
  return status.toLowerCase() !== "error" && status.toLowerCase() !== "failed";
}

export default function WorkspacePage({ user }: Props) {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MeetingDetail | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [analysisFallbackModel, setAnalysisFallbackModel] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("transcript");
  const [allMeetingsChatOpen, setAllMeetingsChatOpen] = useState(false);
  const [meetingSearch, setMeetingSearch] = useState("");
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [pageError, setPageError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<UploadFileState[]>([]);
  const [uploading, setUploading] = useState(false);
  const [meetingChat, setMeetingChat] = useState<ChatSession>(createChatSession);
  const [allMeetingsChat, setAllMeetingsChat] = useState<ChatSession>(createChatSession);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const transcriptRefs = useRef<Record<number, HTMLElement | null>>({});
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadMeetings = useCallback(async (keepSelection = true) => {
    setLoadingList(true);
    setPageError("");
    try {
      const result = await api.listMeetings();
      setMeetings(result);
      setSelectedId((current) => {
        if (keepSelection && current && result.some((meeting) => meeting.id === current)) return current;
        return result[0]?.id ?? null;
      });
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to load meetings.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    setMeetings([]);
    setSelectedId(null);
    setMeetingChat(createChatSession());
    setAllMeetingsChat(createChatSession());
    setAllMeetingsChatOpen(false);
    setPageError("");
    void loadMeetings(false);
  }, [loadMeetings, user.id]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setInsights(null);
      setAnalysisFallbackModel(null);
      return;
    }

    let active = true;
    setLoadingDetail(true);
    setDetailError("");
    setInsights(null);
    setAnalysisFallbackModel(null);
    api.getMeeting(selectedId)
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setDetail(null);
          setDetailError(error instanceof Error ? error.message : "Unable to load this meeting.");
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    if (allMeetingsChatOpen || activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [
    activeTab,
    allMeetingsChatOpen,
    meetingChat.messages,
    meetingChat.busy,
    allMeetingsChat.messages,
    allMeetingsChat.busy,
  ]);

  useEffect(() => {
    if (activeTab === "transcript" && highlightedLine !== null) {
      requestAnimationFrame(() =>
        transcriptRefs.current[highlightedLine]?.scrollIntoView({ behavior: "smooth", block: "center" })
      );
    }
  }, [activeTab, highlightedLine, detail]);

  const selectedMeeting = meetings.find((meeting) => meeting.id === selectedId) ?? detail?.meeting ?? null;
  const filteredMeetings = useMemo(() => {
    const query = meetingSearch.trim().toLowerCase();
    return meetings.filter((meeting) => {
      if (!query) return true;
      return `${meeting.title} ${meeting.speakers?.map(speakerName).join(" ") ?? ""}`.toLowerCase().includes(query);
    });
  }, [meetings, meetingSearch]);
  const transcript = detail?.transcript ?? [];
  const transcriptMatches = useMemo(() => {
    const query = transcriptSearch.trim().toLowerCase();
    if (!query) return transcript.map((_, index) => index);
    return transcript.flatMap((line, index) => line.text.toLowerCase().includes(query) ? [index] : []);
  }, [transcript, transcriptSearch]);

  function chooseMeeting(id: string) {
    if (id !== selectedId) setMeetingChat(createChatSession());
    setSelectedId(id);
    setAllMeetingsChatOpen(false);
    setMobileSidebar(false);
    setActiveTab("transcript");
    setHighlightedLine(null);
    setTranscriptSearch("");
  }

  function openAllMeetingsChat() {
    setAllMeetingsChatOpen(true);
    setMobileSidebar(false);
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setPageError(`Unable to sign out: ${error.message}`);
  }

  function jumpToTranscript(index: number) {
    setTranscriptSearch("");
    setHighlightedLine(index);
    setActiveTab("transcript");
  }

  async function runAnalysis() {
    if (!selectedId) return;
    setAnalyzing(true);
    setPageError("");
    try {
      const result = await api.analyze(selectedId);
      setInsights(result.insights);
      setAnalysisFallbackModel(
        result.fallback_used ? result.model_used || "Fallback model" : null,
      );
      setMeetings((current) => current.map((meeting) => meeting.id === selectedId ? result.meeting : meeting));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to generate insights.");
    } finally {
      setAnalyzing(false);
    }
  }

  function addUploadFiles(files: FileList | File[]) {
    const selected = Array.from(files);
    const list = selected.filter((file) => file.name.toLowerCase().endsWith(".txt"));
    if (list.length !== selected.length) {
      setPageError("Only .txt transcript files can be uploaded.");
    }
    if (!list.length) return;
    setUploadFiles((current) => [
      ...current,
      ...list.map((file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        status: "queued" as const,
      })),
    ]);
  }

  async function startUpload() {
    const queued = uploadFiles.filter((item) => item.status === "queued" || item.status === "error");
    if (!queued.length) return;
    setUploading(true);
    setUploadFiles((current) => current.map((item) => queued.some((file) => file.id === item.id)
      ? { ...item, status: "uploading", message: undefined }
      : item));
    try {
      const response = await api.upload(queued.map((item) => item.file));
      const results = response.results ?? [];
      const remaining = [...results];
      const resultById = new Map<string, (typeof results)[number]>();
      queued.forEach((item) => {
        const index = remaining.findIndex((result) => result.filename === item.file.name);
        if (index >= 0) resultById.set(item.id, remaining.splice(index, 1)[0]);
      });
      setUploadFiles((current) => current.map((item) => {
        if (!queued.some((file) => file.id === item.id)) return item;
        const result = resultById.get(item.id);
        const succeeded = result && isSuccessfulUpload(result.status);
        return succeeded
          ? { ...item, status: "done", message: result.meeting?.title || "Upload complete" }
          : { ...item, status: "error", message: result?.error || "No upload result returned for this file." };
      }));
      const uploadedMeetings = results.flatMap((result) =>
        result.meeting && isSuccessfulUpload(result.status) ? [result.meeting] : []
      );
      if (uploadedMeetings.length) setSelectedId(uploadedMeetings[0].id);
      if (results.some((result) => isSuccessfulUpload(result.status))) {
        await loadMeetings(false);
        if (uploadedMeetings.length) setSelectedId(uploadedMeetings[0].id);
      }
      if (results.length === 0) setPageError("The upload completed without any per-file results.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      setUploadFiles((current) => current.map((item) => queued.some((file) => file.id === item.id)
        ? { ...item, status: "error", message }
        : item));
    } finally {
      setUploading(false);
    }
  }

  async function removeMeeting() {
    if (!selectedMeeting || !window.confirm(`Delete “${selectedMeeting.title}”? This cannot be undone.`)) return;
    setPageError("");
    try {
      await api.deleteMeeting(selectedMeeting.id);
      const next = meetings.filter((meeting) => meeting.id !== selectedMeeting.id);
      setMeetings(next);
      setSelectedId(next[0]?.id ?? null);
      setMeetingChat(createChatSession());
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to delete this meeting.");
    }
  }

  async function sendChat(acrossAllMeetings: boolean) {
    const session = acrossAllMeetings ? allMeetingsChat : meetingChat;
    const setSession = acrossAllMeetings ? setAllMeetingsChat : setMeetingChat;
    const message = session.input.trim();
    if (!message || session.busy || (!acrossAllMeetings && !selectedId)) return;
    setSession((current) => ({
      ...current,
      input: "",
      error: "",
      messages: [...current.messages, { role: "user", content: message }],
      busy: true,
    }));
    try {
      const result = await api.chat(
        message,
        acrossAllMeetings ? null : selectedId,
        session.messages.map(({ role, content }) => ({ role, content })),
      );
      setSession((current) => ({
        ...current,
        messages: [...current.messages, {
          role: "assistant",
          content: result.answer,
          citations: result.citations ?? [],
          fallbackModel: result.fallback_used ? result.model_used || "Fallback model" : undefined,
          cacheStatus: result.cache_status,
          cacheWarning: result.cache_warning,
        }],
      }));
    } catch (error) {
      setSession((current) => ({
        ...current,
        error: error instanceof Error ? error.message : "Unable to send your message.",
      }));
    } finally {
      setSession((current) => ({ ...current, busy: false }));
    }
  }

  async function openCitation(citation: Citation) {
    if (!meetings.some((meeting) => meeting.id === citation.meeting_id)) {
      setPageError(`The cited meeting (${citation.meeting_id}) is not in the current meeting list.`);
      return;
    }
    setSelectedId(citation.meeting_id);
    setAllMeetingsChatOpen(false);
    setActiveTab("transcript");
    setHighlightedLine(null);
    try {
      const found = await api.getMeeting(citation.meeting_id);
      setDetail(found);
      const target = citation.start_time ?? citation.timestamp;
      if (target !== undefined) {
        let closestIndex = 0;
        found.transcript.forEach((line, index) => {
          if (Math.abs(line.start_time - target) < Math.abs(found.transcript[closestIndex]?.start_time - target)) {
            closestIndex = index;
          }
        });
        setHighlightedLine(closestIndex);
      }
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "Unable to open the cited transcript.");
    }
  }

  function jumpToTime(time: number) {
    const nearest = transcript.reduce((best, line, index) =>
      Math.abs(line.start_time - time) < Math.abs(transcript[best]?.start_time - time) ? index : best, 0);
    setHighlightedLine(nearest);
    setActiveTab("transcript");
  }

  return (
    <div className="app-shell">
      <MeetingSidebar
        accountEmail={user.email ?? null}
        meetings={meetings}
        filteredMeetings={filteredMeetings}
        selectedId={selectedId}
        meetingSearch={meetingSearch}
        loadingList={loadingList}
        mobileOpen={mobileSidebar}
        allMeetingsChatOpen={allMeetingsChatOpen}
        onClose={() => setMobileSidebar(false)}
        onOpenAllMeetingsChat={openAllMeetingsChat}
        onRefresh={() => void loadMeetings()}
        onSearchChange={setMeetingSearch}
        onChooseMeeting={chooseMeeting}
        onSignOut={() => void signOut()}
      />

      <main className="main-area">
        <WorkspaceHeader
          allMeetingsChatOpen={allMeetingsChatOpen}
          onOpenSidebar={() => setMobileSidebar(true)}
          onUpload={() => setUploadOpen(true)}
        />
        <div className="workspace-scroll">
          {pageError && (
            <div className="error-banner" role="alert">
              <CircleAlert size={17} /><span>{pageError}</span>
              <button onClick={() => setPageError("")} aria-label="Dismiss error"><X size={16} /></button>
            </div>
          )}
          <div className="workspace-content">
            {allMeetingsChatOpen ? (
              <AllMeetingsChatView
                chat={allMeetingsChat}
                endRef={chatEndRef}
                onInputChange={(input) => setAllMeetingsChat((current) => ({ ...current, input }))}
                onSend={() => void sendChat(true)}
                onClearError={() => setAllMeetingsChat((current) => ({ ...current, error: "" }))}
                onCitation={(citation) => void openCitation(citation)}
              />
            ) : selectedMeeting ? (
              <MeetingWorkspace
                meeting={selectedMeeting}
                detail={detail}
                loadingDetail={loadingDetail}
                detailError={detailError}
                onClearDetailError={() => setDetailError("")}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                transcriptSearch={transcriptSearch}
                onTranscriptSearch={setTranscriptSearch}
                transcriptMatches={transcriptMatches}
                highlightedLine={highlightedLine}
                setHighlightedLine={setHighlightedLine}
                transcriptRefs={transcriptRefs}
                insights={insights}
                fallbackModel={analysisFallbackModel}
                analyzing={analyzing}
                onGenerateInsights={() => void runAnalysis()}
                onJumpToTime={jumpToTime}
                onJumpToLine={jumpToTranscript}
                onDelete={() => void removeMeeting()}
                chat={meetingChat}
                onChatInputChange={(input) => setMeetingChat((current) => ({ ...current, input }))}
                onSendChat={() => void sendChat(false)}
                onClearChatError={() => setMeetingChat((current) => ({ ...current, error: "" }))}
                onCitation={(citation) => void openCitation(citation)}
                chatEndRef={chatEndRef}
              />
            ) : loadingList ? (
              <div className="loading-panel"><LoaderCircle size={21} className="spin" /><span>Loading meetings…</span></div>
            ) : (
              <WelcomePanel onUpload={() => setUploadOpen(true)} />
            )}
          </div>
        </div>
      </main>

      <UploadDialog
        open={uploadOpen}
        files={uploadFiles}
        uploading={uploading}
        onClose={() => setUploadOpen(false)}
        onAddFiles={addUploadFiles}
        onClear={() => setUploadFiles([])}
        onRemove={(id) => setUploadFiles((current) => current.filter((file) => file.id !== id))}
        onUpload={() => void startUpload()}
      />
    </div>
  );
}
