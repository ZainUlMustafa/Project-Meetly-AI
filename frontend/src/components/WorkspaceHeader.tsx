import { AlignLeft, ChevronRight, Upload } from "lucide-react";

type Props = {
  allMeetingsChatOpen: boolean;
  onOpenSidebar: () => void;
  onUpload: () => void;
};

export default function WorkspaceHeader({ allMeetingsChatOpen, onOpenSidebar, onUpload }: Props) {
  return (
    <header className="topbar">
      <button className="icon-button mobile-menu" aria-label="Open meeting explorer" onClick={onOpenSidebar}>
        <AlignLeft size={20} />
      </button>
      <div className="breadcrumbs">
        <span>Workspace</span><ChevronRight size={14} />
        <strong>{allMeetingsChatOpen ? "All meetings chat" : "Meetings"}</strong>
      </div>
      <div className="topbar-actions">
        <button className="topbar-upload" onClick={onUpload} aria-label="Upload transcripts" title="Upload transcripts">
          <Upload size={15} /> <span>Upload transcripts</span>
        </button>
      </div>
    </header>
  );
}
