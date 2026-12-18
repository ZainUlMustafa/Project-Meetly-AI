import {
  ArrowDown,
  ArrowUpRight,
  AudioLines,
  ChevronDown,
  ChevronRight,
  FileAudio2,
  LoaderCircle,
  LogOut,
  MessageCircle,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { Meeting } from "../types";
import { formatDuration } from "../utils/format";

type Props = {
  accountEmail: string | null;
  meetings: Meeting[];
  filteredMeetings: Meeting[];
  selectedId: string | null;
  meetingSearch: string;
  loadingList: boolean;
  mobileOpen: boolean;
  allMeetingsChatOpen: boolean;
  onClose: () => void;
  onOpenAllMeetingsChat: () => void;
  onRefresh: () => void;
  onSearchChange: (value: string) => void;
  onChooseMeeting: (id: string) => void;
  onSignOut: () => void;
};

export default function MeetingSidebar({
  accountEmail,
  meetings,
  filteredMeetings,
  selectedId,
  meetingSearch,
  loadingList,
  mobileOpen,
  allMeetingsChatOpen,
  onClose,
  onOpenAllMeetingsChat,
  onRefresh,
  onSearchChange,
  onChooseMeeting,
  onSignOut,
}: Props) {
  return (
    <>
      {mobileOpen && <button className="sidebar-scrim" aria-label="Close meeting explorer" onClick={onClose} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><AudioLines size={19} strokeWidth={2.5} /></div>
          <span>meetly<span className="brand-period">.</span></span>
          <button className="icon-button sidebar-close" aria-label="Close menu" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="side-label-row">
          <span className="side-label">Workspace</span>
          <ChevronDown size={14} className="muted" />
        </div>
        <button
          className={`all-meetings-chat-link ${allMeetingsChatOpen ? "all-meetings-chat-link-active" : ""}`}
          aria-current={allMeetingsChatOpen ? "page" : undefined}
          onClick={onOpenAllMeetingsChat}
        >
          <span className="all-meetings-chat-icon"><MessageCircle size={16} /></span>
          <span className="all-meetings-chat-copy">
            <strong>All meetings chat</strong><small>Ask across transcripts</small>
          </span>
          <ArrowUpRight size={14} className="all-meetings-chat-arrow" />
        </button>
        <div className="meeting-list-heading">
          <span className="side-label">Your meetings</span>
          <button className="icon-button small-icon" onClick={onRefresh} aria-label="Refresh meetings">
            <ArrowDown size={14} className="refresh-icon" />
          </button>
        </div>
        <label className="sidebar-search">
          <Search size={15} />
          <input
            value={meetingSearch}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search meetings"
          />
          <kbd>⌘ K</kbd>
        </label>
        <div className="meeting-list">
          {loadingList && meetings.length === 0 ? (
            <div className="sidebar-state"><LoaderCircle size={16} className="spin" /> Loading meetings</div>
          ) : filteredMeetings.length ? filteredMeetings.map((meeting) => (
            <button
              className={`meeting-item ${selectedId === meeting.id ? "meeting-selected" : ""}`}
              key={meeting.id}
              onClick={() => onChooseMeeting(meeting.id)}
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
            <div className="sidebar-empty">
              {meetingSearch ? "No meetings match your search." : "Your meetings will appear here after upload."}
            </div>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="storage-card">
            <div className="storage-icon"><Sparkles size={15} /></div>
            <div><strong>Meeting intelligence</strong><span>Turn conversations into clarity.</span></div>
          </div>
          <button
            className="profile-button"
            onClick={onSignOut}
            aria-label={`Sign out ${accountEmail || "of your account"}`}
            title="Sign out"
          >
            <span className="profile-avatar">{accountEmail?.slice(0, 1).toUpperCase() || "U"}</span>
            <span className="profile-name">{accountEmail || "Account"}</span>
            <LogOut size={15} />
          </button>
        </div>
      </aside>
    </>
  );
}
