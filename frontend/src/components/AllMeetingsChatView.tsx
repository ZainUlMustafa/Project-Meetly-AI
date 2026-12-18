import type { RefObject } from "react";
import ChatPanel from "./ChatPanel";
import type { ChatSession, Citation } from "../types";

type Props = {
  chat: ChatSession;
  endRef: RefObject<HTMLDivElement>;
  onInputChange: (input: string) => void;
  onSend: () => void;
  onClearError: () => void;
  onCitation: (citation: Citation) => void;
};

export default function AllMeetingsChatView({
  chat,
  endRef,
  onInputChange,
  onSend,
  onClearError,
  onCitation,
}: Props) {
  return (
    <section className="all-meetings-chat-view">
      <div className="all-meetings-chat-heading">
        <span className="eyebrow">WORKSPACE CHAT</span>
        <h1>Chat with all meetings</h1>
        <p>Ask questions across every uploaded transcript, with cited speakers and timestamps.</p>
      </div>
      <div className="all-meetings-chat-card">
        <ChatPanel
          scope="corpus"
          messages={chat.messages}
          input={chat.input}
          setInput={onInputChange}
          onSend={(event) => {
            event.preventDefault();
            onSend();
          }}
          busy={chat.busy}
          error={chat.error}
          clearError={onClearError}
          meetingTitle=""
          canChat
          onCitation={onCitation}
          endRef={endRef}
        />
      </div>
    </section>
  );
}
