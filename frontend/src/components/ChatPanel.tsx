import type { FormEvent, RefObject } from "react";
import { ArrowUpRight, CircleAlert, MessageCircle, Send, Sparkles, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage, Citation } from "../types";
import { formatTime } from "../utils/format";

type Props = {
  messages: ChatMessage[];
  input: string;
  setInput: (value: string) => void;
  onSend: (event: FormEvent) => void;
  busy: boolean;
  error: string;
  clearError: () => void;
  scope: "meeting" | "corpus";
  meetingTitle: string;
  canChat: boolean;
  onCitation: (citation: Citation) => void;
  endRef: RefObject<HTMLDivElement>;
};

export default function ChatPanel({
  messages,
  input,
  setInput,
  onSend,
  busy,
  error,
  clearError,
  scope,
  meetingTitle,
  canChat,
  onCitation,
  endRef,
}: Props) {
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
            <p>{scope === "corpus"
              ? "Ask a question across all your meeting transcripts."
              : canChat
              ? "Ask a question about this meeting. Answers include links to the transcript."
              : "Select a meeting to start a conversation."}</p>
            <div className="suggestion-row">
              {["What are the key takeaways?", "List the next steps", "What decisions were made?"].map((suggestion) => (
                <button key={suggestion} onClick={() => setInput(suggestion)}>{suggestion}<ArrowUpRight size={13} /></button>
              ))}
            </div>
          </div>
        ) : messages.map((message, index) => (
          <article className={`chat-message chat-${message.role}`} key={`${message.role}-${index}`}>
            <div className={`chat-avatar ${message.role === "assistant" ? "assistant-avatar" : ""}`}>
              {message.role === "assistant" ? <Sparkles size={15} /> : "M"}
            </div>
            <div className="chat-message-content">
              <div className="chat-message-label">
                {message.role === "assistant" ? "Meetly" : "You"}
                <span>{message.role === "assistant" ? "AI assistant" : "Just now"}</span>
                {message.fallbackModel && <span className="model-fallback-badge">Fallback · {message.fallbackModel}</span>}
                {message.cacheStatus === "hit" && <span className="chat-cache-badge">Cached response</span>}
              </div>
              <div className={`chat-markdown chat-markdown-${message.role}`}>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
              </div>
              {message.cacheWarning && (
                <p className="chat-cache-warning" role="status">
                  Response generated, but caching failed: {message.cacheWarning}
                </p>
              )}
              {message.citations && message.citations.length > 0 && (
                <div className="citation-list">
                  <span className="citation-heading">SOURCES</span>
                  {message.citations.map((citation, citationIndex) => (
                    <button
                      className="citation-button"
                      key={`${citation.meeting_id}-${citationIndex}`}
                      onClick={() => onCitation(citation)}
                    >
                      <span className="citation-time">{formatTime(citation.start_time ?? citation.timestamp)}</span>
                      <span className="citation-copy">
                        <strong>{citation.speaker_id || "Transcript excerpt"}</strong>
                        <span>{citation.text}</span>
                      </span>
                      <ArrowUpRight size={14} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </article>
        ))}
        {busy && (
          <div className="chat-thinking">
            <div className="chat-avatar assistant-avatar"><Sparkles size={15} /></div>
            <span><i /><i /><i /></span>
            <small>Thinking through your meetings</small>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div className="chat-compose-area">
        {error && (
          <div className="chat-error" role="alert">
            <CircleAlert size={15} />{error}
            <button onClick={clearError} aria-label="Dismiss error"><X size={14} /></button>
          </div>
        )}
        <form className="chat-composer" onSubmit={onSend}>
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={scope === "corpus" ? "Ask across all your meetings…" : "Ask anything about this meeting…"}
            rows={1}
            disabled={!canChat}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="composer-footer">
            <span><span className="composer-scope-dot" /> {scope === "corpus" ? "Searching all meetings" : "Searching this meeting"}</span>
            <button type="submit" disabled={!input.trim() || busy}><Send size={15} /></button>
          </div>
        </form>
        <div className="chat-disclaimer">AI can make mistakes. Check the cited transcript for context.</div>
      </div>
    </section>
  );
}
