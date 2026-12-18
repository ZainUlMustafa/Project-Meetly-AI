import {
  AlignLeft,
  ArrowUpRight,
  CircleAlert,
  Clock3,
  FileAudio2,
  LoaderCircle,
  MessageCircle,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { MutableRefObject, RefObject } from "react";
import type {
  ChatSession,
  Citation,
  Insights,
  Meeting,
  MeetingDetail,
  WorkspaceTab,
} from "../types";
import { formatDuration } from "../utils/format";
import ChatPanel from "./ChatPanel";
import InsightsPanel from "./InsightsPanel";
import SpeakerTimeline from "./SpeakerTimeline";
import TranscriptPanel from "./TranscriptPanel";

type Props = {
  meeting: Meeting;
  detail: MeetingDetail | null;
  loadingDetail: boolean;
  detailError: string;
  onClearDetailError: () => void;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  transcriptSearch: string;
  onTranscriptSearch: (value: string) => void;
  transcriptMatches: number[];
  highlightedLine: number | null;
  setHighlightedLine: (line: number | null) => void;
  transcriptRefs: MutableRefObject<Record<number, HTMLElement | null>>;
  insights: Insights | null;
  fallbackModel: string | null;
  analyzing: boolean;
  onGenerateInsights: () => void;
  onJumpToTime: (time: number) => void;
  onJumpToLine: (index: number) => void;
  onDelete: () => void;
  chat: ChatSession;
  onChatInputChange: (input: string) => void;
  onSendChat: () => void;
  onClearChatError: () => void;
  onCitation: (citation: Citation) => void;
  chatEndRef: RefObject<HTMLDivElement>;
};

const tabs: Array<{ id: WorkspaceTab; label: string; icon: typeof AlignLeft }> = [
  { id: "transcript", label: "Transcript", icon: AlignLeft },
  { id: "timeline", label: "Speaker timeline", icon: Clock3 },
  { id: "insights", label: "AI insights", icon: Sparkles },
  { id: "chat", label: "Chat", icon: MessageCircle },
];

export default function MeetingWorkspace({
  meeting,
  detail,
  loadingDetail,
  detailError,
  onClearDetailError,
  activeTab,
  onTabChange,
  transcriptSearch,
  onTranscriptSearch,
  transcriptMatches,
  highlightedLine,
  setHighlightedLine,
  transcriptRefs,
  insights,
  fallbackModel,
  analyzing,
  onGenerateInsights,
  onJumpToTime,
  onJumpToLine,
  onDelete,
  chat,
  onChatInputChange,
  onSendChat,
  onClearChatError,
  onCitation,
  chatEndRef,
}: Props) {
  const transcript = detail?.transcript ?? [];

  return (
    <>
      <div className="meeting-heading">
        <div className="heading-main">
          <div className="meeting-kicker">
            <span className="live-dot" /> MEETING OVERVIEW <span className="heading-divider">/</span>
            {meeting.created_at
              ? new Date(meeting.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
              : "Workspace"}
          </div>
          <h1>{loadingDetail && !detail ? "Loading meeting…" : meeting.title}</h1>
          <div className="meeting-subtitle">
            <span><Clock3 size={14} /> {formatDuration(meeting.duration_seconds)}</span>
            <span><Users size={14} /> {meeting.speakers?.length ?? 0} speakers</span>
            {meeting.file_path && (
              <span className="file-location">
                <FileAudio2 size={14} /> {meeting.file_path.split(/[\\/]/).pop()}
              </span>
            )}
          </div>
        </div>
        <div className="heading-actions">
          <button className="icon-button delete-button" title="Delete meeting" aria-label="Delete meeting" onClick={onDelete}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <section className="summary-strip">
        <div className="summary-strip-icon"><Sparkles size={17} /></div>
        <div className="summary-strip-copy">
          <span className="summary-eyebrow">QUICK SUMMARY</span>
          <p>{meeting.summary || "Generate AI insights to get a concise recap, decisions, and next steps from this conversation."}</p>
        </div>
        <button
          className="summary-action"
          onClick={() => {
            onTabChange("insights");
            if (!insights) onGenerateInsights();
          }}
        >
          {insights ? "View insights" : "Generate insights"} <ArrowUpRight size={15} />
        </button>
      </section>

      <div className="tabs-row">
        <div className="workspace-tabs" role="tablist" aria-label="Meeting workspace">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={activeTab === id}
              className={activeTab === id ? "tab-active" : ""}
              onClick={() => onTabChange(id)}
            >
              <Icon size={15} /> {label} {id === "insights" && <span className="tab-new">AI</span>}
            </button>
          ))}
        </div>
        <div className="tabs-trailing">
          {(activeTab === "transcript" || activeTab === "timeline") && <span>{transcript.length} segments</span>}
        </div>
      </div>

      <div className="tab-content">
        {detailError && (
          <div className="inline-error" role="alert">
            <CircleAlert size={16} /> {detailError}
            <button onClick={onClearDetailError} aria-label="Dismiss error"><X size={15} /></button>
          </div>
        )}
        {loadingDetail ? (
          <div className="loading-panel"><LoaderCircle size={21} className="spin" /><span>Loading meeting details…</span></div>
        ) : activeTab === "transcript" ? (
          <TranscriptPanel
            transcript={transcript}
            search={transcriptSearch}
            setSearch={onTranscriptSearch}
            matches={transcriptMatches}
            highlightedLine={highlightedLine}
            setHighlightedLine={setHighlightedLine}
            refs={transcriptRefs}
            error={detailError}
            speakers={meeting.speakers ?? []}
          />
        ) : activeTab === "timeline" ? (
          <SpeakerTimeline
            transcript={transcript}
            durationSeconds={meeting.duration_seconds}
            onSelectSegment={onJumpToLine}
          />
        ) : activeTab === "insights" ? (
          <InsightsPanel
            insights={insights}
            meeting={meeting}
            fallbackModel={fallbackModel}
            loading={analyzing}
            onGenerate={onGenerateInsights}
            onJump={onJumpToTime}
          />
        ) : (
          <ChatPanel
            scope="meeting"
            messages={chat.messages}
            input={chat.input}
            setInput={onChatInputChange}
            onSend={(event) => {
              event.preventDefault();
              onSendChat();
            }}
            busy={chat.busy}
            error={chat.error}
            clearError={onClearChatError}
            meetingTitle={meeting.title}
            canChat
            onCitation={onCitation}
            endRef={chatEndRef}
          />
        )}
      </div>
    </>
  );
}
