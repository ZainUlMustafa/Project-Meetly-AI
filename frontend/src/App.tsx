import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  AlignLeft, ArrowDown, ArrowUpRight, AudioLines, Check, CheckCircle2, ChevronDown,
  ChevronRight, CircleAlert, Clock3, FileAudio2, FileText, LoaderCircle, MessageCircle,
  MoreHorizontal, Plus, Search, Send, Sparkles, Trash2, Upload, Users, X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, formatDuration, formatTime } from "./api";
import type { ActionItem, ChatMessage, Citation, Insights, Meeting, MeetingDetail, UploadFileState } from "./types";

type Tab = "transcript" | "timeline" | "insights" | "chat";
type Scope = "meeting" | "corpus";
type ChatSession = {
  messages: ChatMessage[];
  input: string;
  busy: boolean;
  error: string;
};

const speakerPalette = [
  "speaker-blue", "speaker-violet", "speaker-orange", "speaker-green", "speaker-pink", "speaker-cyan",
];

function speakerColor(speaker?: string | null) {
  if (!speaker) return "speaker-muted";
  const hash = [...speaker].reduce((value, char) => value + char.charCodeAt(0), 0);
  return speakerPalette[hash % speakerPalette.length];
}

function speakerName(value?: string | { id?: string; name?: string }) {
  if (!value) return "Speaker";
  return typeof value === "string" ? value : value.name || value.id || "Speaker";
}

function highlightText(text: string, query: string) {
  if (!query.trim()) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return parts.map((part, index) =>
    part.toLowerCase() === query.toLowerCase()
      ? <mark key={`${part}-${index}`}>{part}</mark>
      : part,
  );
}

function parseTimestamp(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return undefined;
  const timestamp = value.match(/^(\d+):([0-5]\d):([0-5]\d)$/);
  if (timestamp) {
    return Number(timestamp[1]) * 3600 + Number(timestamp[2]) * 60 + Number(timestamp[3]);
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

type DecisionInsight = {
  text: string;
  evidence?: string;
  speakerId?: string;
  timestamp?: number;
};

function normalizeDecision(item: unknown): DecisionInsight {
  if (typeof item === "string") return { text: item };
  const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
  return {
    text: String(row.decision ?? row.text ?? row.description ?? row.title ?? ""),
    evidence: row.evidence ? String(row.evidence) : undefined,
    speakerId: row.speaker_id ? String(row.speaker_id) : row.speaker ? String(row.speaker) : undefined,
    timestamp: parseTimestamp(row.timestamp ?? row.start_time),
  };
}

function normalizeAction(item: unknown): ActionItem {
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

function App() {
  const createChatSession = (): ChatSession => ({ messages: [], input: "", busy: false, error: "" });
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MeetingDetail | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [analysisFallbackModel, setAnalysisFallbackModel] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("transcript");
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
  const [dragging, setDragging] = useState(false);
  const [meetingChat, setMeetingChat] = useState<ChatSession>(createChatSession);
  const [allMeetingsChat, setAllMeetingsChat] = useState<ChatSession>(createChatSession);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const transcriptRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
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
    void loadMeetings(false);
  }, [loadMeetings]);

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
    if (allMeetingsChatOpen || activeTab === "chat") chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeTab, allMeetingsChatOpen, meetingChat.messages, meetingChat.busy, allMeetingsChat.messages, allMeetingsChat.busy]);

  useEffect(() => {
    if (activeTab === "transcript" && highlightedLine !== null) {
      requestAnimationFrame(() => transcriptRefs.current[highlightedLine]?.scrollIntoView({ behavior: "smooth", block: "center" }));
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

  function onFileInput(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) addUploadFiles(event.target.files);
    event.target.value = "";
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
        const succeeded = result && result.status.toLowerCase() !== "error" && result.status.toLowerCase() !== "failed";
        return succeeded
          ? { ...item, status: "done", message: result.meeting?.title || "Upload complete" }
          : { ...item, status: "error", message: result?.error || "No upload result returned for this file." };
      }));
      const uploadedMeetings = results.flatMap((result) => result.meeting && result.status.toLowerCase() !== "error" && result.status.toLowerCase() !== "failed" ? [result.meeting] : []);
      if (uploadedMeetings.length) setSelectedId(uploadedMeetings[0].id);
      if (results.some((result) => result.status.toLowerCase() !== "error" && result.status.toLowerCase() !== "failed")) {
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

  async function sendChat(event: FormEvent, acrossAllMeetings: boolean) {
    event.preventDefault();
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
          if (Math.abs(line.start_time - target) < Math.abs(found.transcript[closestIndex]?.start_time - target)) closestIndex = index;
        });
        setHighlightedLine(closestIndex);
      }
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "Unable to open the cited transcript.");
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files) addUploadFiles(event.dataTransfer.files);
  }

  const meetingName = selectedMeeting?.title || "Select a meeting";

  return (
    <div className="app-shell">
      {mobileSidebar && <button className="sidebar-scrim" aria-label="Close meeting explorer" onClick={() => setMobileSidebar(false)} />}
      <aside className={`sidebar ${mobileSidebar ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><AudioLines size={19} strokeWidth={2.5} /></div>
          <span>meetly<span className="brand-period">.</span></span>
          <button className="icon-button sidebar-close" aria-label="Close menu" onClick={() => setMobileSidebar(false)}><X size={17} /></button>
        </div>
        <button className="new-meeting-button" onClick={() => setUploadOpen(true)}>
          <Plus size={17} /> New meeting <span className="shortcut">⌘ U</span>
        </button>
        <div className="side-label-row">
          <span className="side-label">Workspace</span>
          <ChevronDown size={14} className="muted" />
        </div>
        <button
          className={`all-meetings-chat-link ${allMeetingsChatOpen ? "all-meetings-chat-link-active" : ""}`}
          aria-current={allMeetingsChatOpen ? "page" : undefined}
          onClick={openAllMeetingsChat}
        >
          <span className="all-meetings-chat-icon"><MessageCircle size={16} /></span>
          <span className="all-meetings-chat-copy"><strong>All meetings chat</strong><small>Ask across transcripts</small></span>
          <ArrowUpRight size={14} className="all-meetings-chat-arrow" />
        </button>
        <div className="meeting-list-heading">
          <span className="side-label">Your meetings</span>
          <button className="icon-button small-icon" onClick={() => void loadMeetings()} aria-label="Refresh meetings"><ArrowDown size={14} className="refresh-icon" /></button>
        </div>
        <label className="sidebar-search">
          <Search size={15} />
          <input value={meetingSearch} onChange={(event) => setMeetingSearch(event.target.value)} placeholder="Search meetings" />
          <kbd>⌘ K</kbd>
        </label>
        <div className="meeting-list">
          {loadingList && meetings.length === 0 ? (
            <div className="sidebar-state"><LoaderCircle size={16} className="spin" /> Loading meetings</div>
          ) : filteredMeetings.length ? filteredMeetings.map((meeting) => (
            <button
              className={`meeting-item ${selectedId === meeting.id ? "meeting-selected" : ""}`}
              key={meeting.id}
              onClick={() => chooseMeeting(meeting.id)}
            >
              <span className="meeting-item-icon"><FileAudio2 size={16} /></span>
              <span className="meeting-item-copy">
                <span className="meeting-item-title">{meeting.title}</span>
                <span className="meeting-item-meta">
                  <span>{formatDuration(meeting.duration_seconds)}</span>
                  {meeting.speakers?.length ? <><i />{meeting.speakers.length} speakers</> : null}
                </span>
              </span>
              <ChevronRight className="meeting-chevron" size={14} />
            </button>
          )) : (
            <div className="sidebar-empty">{meetingSearch ? "No meetings match your search." : "Your meetings will appear here after upload."}</div>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="storage-card">
            <div className="storage-icon"><Sparkles size={15} /></div>
            <div><strong>Meeting intelligence</strong><span>Turn conversations into clarity.</span></div>
          </div>
          <button className="profile-button">
            <span className="profile-avatar">M</span><span className="profile-name">My workspace</span><MoreHorizontal size={17} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open meeting explorer" onClick={() => setMobileSidebar(true)}><AlignLeft size={20} /></button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{allMeetingsChatOpen ? "All meetings chat" : "Meetings"}</strong></div>
          <div className="topbar-actions">
            <button className="topbar-upload" onClick={() => setUploadOpen(true)}><Upload size={15} /> <span>Upload files</span></button>
            <button className="user-avatar" aria-label="Workspace profile">M</button>
          </div>
        </header>

        <div className="workspace-scroll">
          {pageError && <div className="error-banner" role="alert"><CircleAlert size={17} /><span>{pageError}</span><button onClick={() => setPageError("")} aria-label="Dismiss error"><X size={16} /></button></div>}
          <div className="workspace-content">
            {allMeetingsChatOpen ? (
              <section className="all-meetings-chat-view">
                <div className="all-meetings-chat-heading">
                  <span className="eyebrow">WORKSPACE CHAT</span>
                  <h1>Chat with all meetings</h1>
                  <p>Ask questions across every uploaded transcript, with cited speakers and timestamps.</p>
                </div>
                <div className="all-meetings-chat-card">
                  <ChatPanel
                    scope="corpus"
                    messages={allMeetingsChat.messages}
                    input={allMeetingsChat.input}
                    setInput={(input) => setAllMeetingsChat((current) => ({ ...current, input }))}
                    onSend={(event) => void sendChat(event, true)}
                    busy={allMeetingsChat.busy}
                    error={allMeetingsChat.error}
                    clearError={() => setAllMeetingsChat((current) => ({ ...current, error: "" }))}
                    meetingTitle=""
                    canChat
                    onCitation={(citation) => void openCitation(citation)}
                    endRef={chatEndRef}
                  />
                </div>
              </section>
            ) : !selectedMeeting && !loadingList ? (
              <div className="welcome-panel">
                <div className="welcome-icon"><AudioLines size={27} /></div>
                <span className="eyebrow">YOUR MEETING WORKSPACE</span>
                <h1>Make every meeting<br />move work forward.</h1>
                <p>Upload a timestamped transcript to get useful insights and a conversation you can search.</p>
                <button className="primary-button" onClick={() => setUploadOpen(true)}><Upload size={16} /> Upload your first meeting</button>
              </div>
            ) : (
              <>
                <div className="meeting-heading">
                  <div className="heading-main">
                    <div className="meeting-kicker"><span className="live-dot" /> MEETING OVERVIEW <span className="heading-divider">/</span> {selectedMeeting?.created_at ? new Date(selectedMeeting.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Workspace"}</div>
                    <h1>{loadingDetail && !detail ? "Loading meeting…" : meetingName}</h1>
                    <div className="meeting-subtitle">
                      <span><Clock3 size={14} /> {formatDuration(selectedMeeting?.duration_seconds)}</span>
                      <span><Users size={14} /> {selectedMeeting?.speakers?.length ?? 0} speakers</span>
                      {selectedMeeting?.file_path && <span className="file-location"><FileAudio2 size={14} /> {selectedMeeting.file_path.split(/[\\/]/).pop()}</span>}
                    </div>
                  </div>
                  <div className="heading-actions">
                    <button className="secondary-button" onClick={() => setUploadOpen(true)}><Plus size={16} /> Add transcript</button>
                    <button className="icon-button delete-button" title="Delete meeting" aria-label="Delete meeting" onClick={() => void removeMeeting()}><Trash2 size={16} /></button>
                  </div>
                </div>

                <section className="summary-strip">
                  <div className="summary-strip-icon"><Sparkles size={17} /></div>
                  <div className="summary-strip-copy">
                    <span className="summary-eyebrow">QUICK SUMMARY</span>
                    <p>{selectedMeeting?.summary || "Generate AI insights to get a concise recap, decisions, and next steps from this conversation."}</p>
                  </div>
                  <button className="summary-action" onClick={() => { setActiveTab("insights"); if (!insights) void runAnalysis(); }}>
                    {insights ? "View insights" : "Generate insights"} <ArrowUpRight size={15} />
                  </button>
                </section>

                <div className="tabs-row">
                  <div className="workspace-tabs" role="tablist" aria-label="Meeting workspace">
                    <button role="tab" aria-selected={activeTab === "transcript"} className={activeTab === "transcript" ? "tab-active" : ""} onClick={() => setActiveTab("transcript")}><AlignLeft size={15} /> Transcript</button>
                    <button role="tab" aria-selected={activeTab === "timeline"} className={activeTab === "timeline" ? "tab-active" : ""} onClick={() => setActiveTab("timeline")}><Clock3 size={15} /> Speaker timeline</button>
                    <button role="tab" aria-selected={activeTab === "insights"} className={activeTab === "insights" ? "tab-active" : ""} onClick={() => setActiveTab("insights")}><Sparkles size={15} /> AI insights <span className="tab-new">AI</span></button>
                    <button role="tab" aria-selected={activeTab === "chat"} className={activeTab === "chat" ? "tab-active" : ""} onClick={() => setActiveTab("chat")}><MessageCircle size={15} /> Chat</button>
                  </div>
                  <div className="tabs-trailing">{(activeTab === "transcript" || activeTab === "timeline") && <span>{transcript.length} segments</span>}</div>
                </div>

                <div className="tab-content">
                  {detailError && <div className="inline-error" role="alert"><CircleAlert size={16} /> {detailError}<button onClick={() => setDetailError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
                  {loadingDetail ? (
                    <div className="loading-panel"><LoaderCircle size={21} className="spin" /><span>Loading meeting details…</span></div>
                  ) : activeTab === "transcript" ? (
                    <TranscriptPanel
                      transcript={transcript}
                      search={transcriptSearch}
                      setSearch={setTranscriptSearch}
                      matches={transcriptMatches}
                      highlightedLine={highlightedLine}
                      setHighlightedLine={setHighlightedLine}
                      refs={transcriptRefs}
                      error={detailError}
                      speakers={selectedMeeting?.speakers ?? []}
                    />
                  ) : activeTab === "timeline" ? (
                    <SpeakerTimeline
                      transcript={transcript}
                      durationSeconds={selectedMeeting?.duration_seconds}
                      onSelectSegment={jumpToTranscript}
                    />
                  ) : activeTab === "insights" ? (
                    <InsightsPanel
                      insights={insights}
                      meeting={selectedMeeting}
                      fallbackModel={analysisFallbackModel}
                      loading={analyzing}
                      onGenerate={() => void runAnalysis()}
                      onJump={(time) => {
                        const nearest = transcript.reduce((best, line, index) =>
                          Math.abs(line.start_time - time) < Math.abs(transcript[best]?.start_time - time) ? index : best, 0);
                        setHighlightedLine(nearest);
                        setActiveTab("transcript");
                      }}
                    />
                  ) : (
                    <ChatPanel
                      scope="meeting"
                      messages={meetingChat.messages}
                      input={meetingChat.input}
                      setInput={(input) => setMeetingChat((current) => ({ ...current, input }))}
                      onSend={(event) => void sendChat(event, false)}
                      busy={meetingChat.busy}
                      error={meetingChat.error}
                      clearError={() => setMeetingChat((current) => ({ ...current, error: "" }))}
                      meetingTitle={meetingName}
                      canChat={Boolean(selectedId)}
                      onCitation={(citation) => void openCitation(citation)}
                      endRef={chatEndRef}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {uploadOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !uploading) setUploadOpen(false); }}>
          <section className="upload-modal" role="dialog" aria-modal="true" aria-labelledby="upload-title">
            <div className="modal-header">
              <div><div className="modal-icon"><Upload size={19} /></div></div>
              <button className="icon-button" onClick={() => setUploadOpen(false)} disabled={uploading} aria-label="Close upload"><X size={18} /></button>
            </div>
            <h2 id="upload-title">Upload transcripts</h2>
            <p className="modal-description">Choose one or more timestamped .txt transcript files to add to your workspace.</p>
            <div
              className={`drop-zone ${dragging ? "drop-zone-active" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click(); }}
            >
              <div className="drop-icon"><Upload size={19} /></div>
              <strong>Drop transcript files here, or <span>browse</span></strong>
              <small>UTF-8 .txt files · Multiple files supported</small>
              <input ref={fileInputRef} type="file" multiple accept=".txt,text/plain" onChange={onFileInput} hidden />
            </div>
            {uploadFiles.length > 0 && (
              <div className="upload-queue">
                <div className="queue-heading"><span>Upload queue <b>{uploadFiles.length}</b></span><button onClick={() => !uploading && setUploadFiles([])} disabled={uploading}>Clear all</button></div>
                <div className="queue-list">
                  {uploadFiles.map((item) => (
                    <div className="queue-file" key={item.id}>
                      <div className={`queue-file-icon queue-${item.status}`}><FileAudio2 size={16} /></div>
                      <div className="queue-file-copy"><strong>{item.file.name}</strong><span>{item.message || `${(item.file.size / (1024 * 1024)).toFixed(1)} MB · ${item.status}`}</span></div>
                      <UploadStatus status={item.status} />
                      {!uploading && item.status !== "uploading" && <button className="queue-remove" onClick={() => setUploadFiles((current) => current.filter((file) => file.id !== item.id))} aria-label={`Remove ${item.file.name}`}><X size={15} /></button>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="modal-footer">
              <span className="secure-note"><Check size={14} /> Your files stay in your workspace</span>
              <button className="primary-button" disabled={!uploadFiles.some((file) => file.status === "queued" || file.status === "error") || uploading} onClick={() => void startUpload()}>
                {uploading ? <><LoaderCircle size={16} className="spin" /> Uploading…</> : <>Upload {uploadFiles.filter((file) => file.status === "queued" || file.status === "error").length || ""} files <ArrowUpRight size={15} /></>}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function UploadStatus({ status }: { status: UploadFileState["status"] }) {
  if (status === "uploading") return <LoaderCircle size={16} className="spin status-icon status-uploading" />;
  if (status === "done") return <CheckCircle2 size={17} className="status-icon status-done" />;
  if (status === "error") return <CircleAlert size={17} className="status-icon status-error" />;
  return <span className="status-queued" />;
}

function TranscriptPanel({
  transcript, search, setSearch, matches, highlightedLine, setHighlightedLine, refs, error, speakers,
}: {
  transcript: MeetingDetail["transcript"];
  search: string;
  setSearch: (value: string) => void;
  matches: number[];
  highlightedLine: number | null;
  setHighlightedLine: (value: number | null) => void;
  refs: React.MutableRefObject<Record<number, HTMLElement | null>>;
  error: string;
  speakers: Meeting["speakers"];
}) {
  const speakerIds = new Set(transcript.map((line) => line.speaker_id).filter(Boolean));
  const getName = (id?: string | null) => {
    if (!id) return "Speaker";
    const found = speakers?.find((speaker) => typeof speaker === "string" ? speaker === id : speaker.id === id || speaker.name === id);
    return found ? speakerName(found) : id;
  };
  if (error) return <div className="empty-panel"><div className="empty-icon"><FileText size={21} /></div><h3>Transcript unavailable</h3><p>We couldn’t load this meeting’s transcript. Try selecting it again.</p></div>;
  if (!transcript.length) return (
    <div className="empty-panel">
      <div className="empty-icon"><AlignLeft size={21} /></div>
      <h3>No transcript yet</h3>
      <p>The transcript will appear here after the .txt file has been uploaded.</p>
    </div>
  );
  return (
    <section className="transcript-card">
      <div className="transcript-toolbar">
        <div className="transcript-title"><h2>Full transcript</h2><span>{transcript.length} segments</span></div>
        <label className="transcript-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find in transcript" />{search && <button onClick={() => setSearch("")} aria-label="Clear transcript search"><X size={14} /></button>}</label>
      </div>
      {search && <div className="search-result-count">{matches.length} {matches.length === 1 ? "match" : "matches"} found</div>}
      <div className="speaker-legend">
        {[...speakerIds].map((id) => <span className={`speaker-chip ${speakerColor(id)}`} key={id}><i />{getName(id)}</span>)}
      </div>
      <div className="transcript-lines">
        {matches.map((index) => {
          const line = transcript[index];
          return (
            <article
              key={`${line.start_time}-${index}`}
              ref={(node) => { refs.current[index] = node; }}
              className={`transcript-line ${highlightedLine === index ? "transcript-line-highlight" : ""}`}
              onClick={() => setHighlightedLine(index)}
            >
              <button className="timestamp-button" onClick={(event) => { event.stopPropagation(); setHighlightedLine(index); }}>{formatTime(line.start_time)}</button>
              <span className={`speaker-chip transcript-speaker ${speakerColor(line.speaker_id)}`}><i />{getName(line.speaker_id)}</span>
              <p>{highlightText(line.text, search)}</p>
            </article>
          );
        })}
        {!matches.length && <div className="no-search-results">No transcript lines contain “{search}”.</div>}
      </div>
      <div className="transcript-end"><span /> End of transcript <span /></div>
    </section>
  );
}

function SpeakerTimeline({
  transcript,
  durationSeconds,
  onSelectSegment,
}: {
  transcript: MeetingDetail["transcript"];
  durationSeconds?: number;
  onSelectSegment: (index: number) => void;
}) {
  if (!transcript.length) {
    return (
      <div className="empty-panel">
        <div className="empty-icon"><Clock3 size={21} /></div>
        <h3>No speaker timeline yet</h3>
        <p>Upload a timestamped transcript to see when each speaker talked.</p>
      </div>
    );
  }

  const speakerIds = [...new Set(transcript.map((line) => line.speaker_id || "Unknown speaker"))];
  const totalDuration = Math.max(
    durationSeconds ?? 0,
    ...transcript.map((line) => line.end_time ?? line.start_time),
    1,
  );
  const pixelsPerSecond = 1.25;
  const trackWidth = Math.max(900, totalDuration * pixelsPerSecond);
  const tickInterval = totalDuration <= 900 ? 60 : totalDuration <= 1800 ? 180 : 300;
  const ticks = Array.from(
    { length: Math.floor(totalDuration / tickInterval) + 1 },
    (_, index) => index * tickInterval,
  );
  if (ticks[ticks.length - 1] < totalDuration) ticks.push(totalDuration);
  const segmentsBySpeaker = new Map(
    speakerIds.map((speakerId) => [
      speakerId,
      transcript.flatMap((line, index) =>
        (line.speaker_id || "Unknown speaker") === speakerId ? [{ line, index }] : [],
      ),
    ]),
  );

  return (
    <section className="transcript-card speaker-timeline-card">
      <div className="transcript-toolbar">
        <div className="transcript-title"><h2>Speaker timeline</h2><span>{speakerIds.length} speakers</span></div>
      </div>
      <p className="timeline-description">Each block is a transcript utterance, arranged by time and speaker. Select a block to jump to that line.</p>
      <div className="timeline-scroll" role="region" aria-label="Speaker activity timeline" tabIndex={0}>
        <div className="speaker-timeline" style={{ width: `${trackWidth + 176}px` }}>
          <div className="timeline-axis-row">
            <div className="timeline-speaker-heading">SPEAKER</div>
            <div className="timeline-axis" style={{ width: `${trackWidth}px` }}>
              {ticks.map((tick, index) => (
                <span
                  className={`timeline-tick ${index === 0 ? "timeline-tick-first" : ""} ${index === ticks.length - 1 ? "timeline-tick-last" : ""}`}
                  key={`${tick}-${index}`}
                  style={{ left: `${tick * pixelsPerSecond}px` }}
                >
                  {formatTime(tick)}
                </span>
              ))}
            </div>
          </div>
          {speakerIds.map((speakerId) => {
            const segments = segmentsBySpeaker.get(speakerId) ?? [];
            const speakingSeconds = segments.reduce(
              (total, { line }) => total + Math.max(0, (line.end_time ?? line.start_time) - line.start_time),
              0,
            );
            return (
              <div className="timeline-lane-row" key={speakerId}>
                <div className="timeline-speaker-label">
                  <span className={`speaker-chip ${speakerColor(speakerId)}`}><i />{speakerId}</span>
                  <small>{segments.length} turns · {formatDuration(speakingSeconds)}</small>
                </div>
                <div className="timeline-track" style={{ width: `${trackWidth}px` }}>
                  {ticks.map((tick, index) => (
                    <span
                      className="timeline-gridline"
                      key={`${tick}-${index}`}
                      style={{ left: `${tick * pixelsPerSecond}px` }}
                    />
                  ))}
                  {segments.map(({ line, index }) => {
                    const start = Math.max(0, line.start_time);
                    const end = Math.max(start, line.end_time ?? start);
                    return (
                      <button
                        className={`timeline-segment ${speakerColor(speakerId)}`}
                        key={`${line.start_time}-${index}`}
                        style={{
                          left: `${start * pixelsPerSecond}px`,
                          width: `${Math.max(8, (end - start) * pixelsPerSecond)}px`,
                        }}
                        title={`${formatTime(line.start_time)}–${formatTime(line.end_time)} · ${speakerId}: ${line.text}`}
                        aria-label={`Jump to ${speakerId} at ${formatTime(line.start_time)}: ${line.text}`}
                        onClick={() => onSelectSegment(index)}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="timeline-footnote"><span /> Timeline is generated directly from transcript timestamps; no AI analysis is used.</div>
    </section>
  );
}

function InsightsPanel({ insights, meeting, fallbackModel, loading, onGenerate, onJump }: {
  insights: Insights | null;
  meeting: Meeting | null;
  fallbackModel: string | null;
  loading: boolean;
  onGenerate: () => void;
  onJump: (time: number) => void;
}) {
  const data = insights;
  const decisions = (data?.decisions ?? meeting?.decisions ?? []).map(normalizeDecision).filter((decision) => decision.text);
  const actions = (data?.action_items ?? meeting?.action_items ?? []).map(normalizeAction);
  const topics = data?.topics ?? [];
  const summary = data?.summary ?? meeting?.summary;
  return (
    <div className="insights-layout">
      <section className="insights-hero">
        <div className="insights-hero-top"><div className="insights-icon"><Sparkles size={17} /></div><span className="eyebrow">AI-GENERATED MEETING NOTES</span>{fallbackModel && <span className="model-fallback-badge">Fallback model used · {fallbackModel}</span>}</div>
        <div className="insights-hero-main">
          <div><h2>{data ? "A clear view of what matters." : "Find the signal in the conversation."}</h2><p>{data ? "A structured recap based on the transcript." : "Generate a useful summary, decisions, and action items from this meeting."}</p></div>
          <button className="primary-button" onClick={onGenerate} disabled={loading}>{loading ? <><LoaderCircle size={16} className="spin" /> Analyzing…</> : <><Sparkles size={16} /> {data ? "Refresh insights" : "Generate insights"}</>}</button>
        </div>
      </section>
      {!data && !meeting?.summary && !meeting?.decisions?.length && !meeting?.action_items?.length ? (
        <div className="insights-empty"><div className="empty-icon"><Sparkles size={20} /></div><strong>Insights will appear here</strong><span>They’re generated from your meeting transcript, not sample data.</span></div>
      ) : (
        <>
          <section className="insight-card summary-card">
            <div className="card-heading"><div><span className="card-index">01</span><h3>Meeting summary</h3></div><span className="card-badge">OVERVIEW</span></div>
            <p className="insight-summary-text">{summary || "No summary was provided for this meeting."}</p>
          </section>
          <section className="insight-card">
            <div className="card-heading"><div><span className="card-index">02</span><h3>Key decisions</h3></div><span className="count-badge">{decisions.length}</span></div>
            {decisions.length ? <div className="decision-list">{decisions.map((decision, index) => (
              <div className="decision-item" key={`${decision.text}-${index}`}>
                <span className="decision-check"><Check size={13} /></span>
                <div className="decision-copy">
                  <p>{decision.text}</p>
                  {(decision.evidence || decision.speakerId || decision.timestamp !== undefined) && (
                    <div className="decision-source">
                      {decision.evidence && <span>“{decision.evidence}”</span>}
                      {(decision.speakerId || decision.timestamp !== undefined) && (
                        <div>
                          {decision.speakerId && <span>({decision.speakerId})</span>}
                          {decision.timestamp !== undefined && <button className="time-link" onClick={() => onJump(decision.timestamp!)}>[{formatTime(decision.timestamp)}]</button>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}</div> : <p className="card-empty-copy">No decisions captured yet.</p>}
          </section>
          <section className="insight-card">
            <div className="card-heading"><div><span className="card-index">03</span><h3>Action items</h3></div><span className="count-badge">{actions.length}</span></div>
            {actions.length ? (
              <div className="action-table-wrap"><table className="action-table"><thead><tr><th>Task</th><th>Owner</th><th>Deadline / context</th><th>Time</th></tr></thead><tbody>
                {actions.map((action, index) => <tr key={`${action.task}-${index}`}><td><span className="task-marker" />{action.task}</td><td>{action.owner || <span className="table-muted">Unassigned</span>}</td><td>{action.deadline || action.context || <span className="table-muted">—</span>}</td><td>{action.timestamp !== undefined ? <button className="time-link" onClick={() => onJump(action.timestamp!)}>{formatTime(action.timestamp)}</button> : <span className="table-muted">—</span>}</td></tr>)}
              </tbody></table></div>
            ) : <p className="card-empty-copy">No action items captured yet.</p>}
          </section>
          <section className="insight-card">
            <div className="card-heading"><div><span className="card-index">04</span><h3>Topics discussed</h3></div><span className="count-badge">{topics.length}</span></div>
            {topics.length ? <div className="topic-timeline">{topics.map((topic, index) => {
              const label = typeof topic === "string" ? topic : topic.name || topic.topic || "Topic";
              const timeValue = typeof topic === "string" ? undefined : topic.timestamp ?? topic.start_time;
              const time = parseTimestamp(timeValue);
              const endTime = typeof topic === "string" ? undefined : parseTimestamp(topic.end_time);
              const timeLabel = time === undefined
                ? String(index + 1).padStart(2, "0")
                : `${formatTime(time)}${endTime === undefined ? "" : ` – ${formatTime(endTime)}`}`;
              return <button className="topic-item" key={`${label}-${index}`} onClick={() => time !== undefined && onJump(time)}><span className="topic-time">{timeLabel}</span><span className="topic-track"><i /></span><strong>{label}</strong>{time !== undefined && <ArrowUpRight size={14} />}</button>;
            })}</div> : <p className="card-empty-copy">No topics captured yet.</p>}
          </section>
        </>
      )}
    </div>
  );
}

function ChatPanel({ messages, input, setInput, onSend, busy, error, clearError, scope, meetingTitle, canChat, onCitation, endRef }: {
  messages: ChatMessage[];
  input: string;
  setInput: (value: string) => void;
  onSend: (event: FormEvent) => void;
  busy: boolean;
  error: string;
  clearError: () => void;
  scope: Scope;
  meetingTitle: string;
  canChat: boolean;
  onCitation: (citation: Citation) => void;
  endRef: React.RefObject<HTMLDivElement>;
}) {
  return (
    <section className="chat-panel">
      <div className="chat-header">
        <div className="chat-heading">
          <div className="chat-title-icon"><MessageCircle size={17} /></div>
          <div><h2>{scope === "corpus" ? "Ask across your meetings" : "Ask about this meeting"}</h2><p>Get answers grounded in your transcripts.</p></div>
        </div>
        <span className={`chat-mode-pill ${scope === "corpus" ? "chat-mode-pill-corpus" : ""}`}>
          <i />{scope === "corpus" ? "All meetings" : meetingTitle}
        </span>
      </div>
      <div className="chat-scroll">
        {messages.length === 0 ? (
          <div className="chat-welcome">
            <div className="chat-welcome-orb"><Sparkles size={21} /></div>
            <h3>What would you like to know?</h3>
            <p>{scope === "corpus" ? "Ask a question across all your meeting transcripts." : canChat ? "Ask a question about this meeting. Answers include links to the transcript." : "Select a meeting to start a conversation."}</p>
            <div className="suggestion-row">
              {["What are the key takeaways?", "List the next steps", "What decisions were made?"].map((suggestion) => <button key={suggestion} onClick={() => setInput(suggestion)}>{suggestion}<ArrowUpRight size={13} /></button>)}
            </div>
          </div>
        ) : messages.map((message, index) => (
          <article className={`chat-message chat-${message.role}`} key={`${message.role}-${index}`}>
            <div className={`chat-avatar ${message.role === "assistant" ? "assistant-avatar" : ""}`}>{message.role === "assistant" ? <Sparkles size={15} /> : "M"}</div>
            <div className="chat-message-content">
              <div className="chat-message-label">{message.role === "assistant" ? "Meetly" : "You"} <span>{message.role === "assistant" ? "AI assistant" : "Just now"}</span>{message.fallbackModel && <span className="model-fallback-badge">Fallback · {message.fallbackModel}</span>}</div>
              <div className={`chat-markdown chat-markdown-${message.role}`}>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
              </div>
              {message.citations && message.citations.length > 0 && <div className="citation-list"><span className="citation-heading">SOURCES</span>{message.citations.map((citation, citationIndex) => <button className="citation-button" key={`${citation.meeting_id}-${citationIndex}`} onClick={() => onCitation(citation)}><span className="citation-time">{formatTime(citation.start_time ?? citation.timestamp)}</span><span className="citation-copy"><strong>{citation.speaker_id || "Transcript excerpt"}</strong><span>{citation.text}</span></span><ArrowUpRight size={14} /></button>)}</div>}
            </div>
          </article>
        ))}
        {busy && <div className="chat-thinking"><div className="chat-avatar assistant-avatar"><Sparkles size={15} /></div><span><i /><i /><i /></span><small>Thinking through your meetings</small></div>}
        <div ref={endRef} />
      </div>
      <div className="chat-compose-area">
        {error && <div className="chat-error" role="alert"><CircleAlert size={15} />{error}<button onClick={clearError} aria-label="Dismiss error"><X size={14} /></button></div>}
        <form className="chat-composer" onSubmit={onSend}>
          <textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder={scope === "corpus" ? "Ask across all your meetings…" : "Ask anything about this meeting…"} rows={1} disabled={!canChat} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
          <div className="composer-footer"><span><span className="composer-scope-dot" /> {scope === "corpus" ? "Searching all meetings" : "Searching this meeting"}</span><button type="submit" disabled={!input.trim() || busy}><Send size={15} /></button></div>
        </form>
        <div className="chat-disclaimer">AI can make mistakes. Check the cited transcript for context.</div>
      </div>
    </section>
  );
}

export default App;
