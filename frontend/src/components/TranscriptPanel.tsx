import { useMemo } from "react";
import { AlignLeft, FileText, Search, X } from "lucide-react";
import type { MutableRefObject } from "react";
import type { Meeting, MeetingDetail } from "../types";
import { formatTime } from "../utils/format";
import { speakerColor, speakerName } from "../utils/meeting";

function highlightText(text: string, query: string) {
  if (!query.trim()) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return parts.map((part, index) =>
    part.toLowerCase() === query.toLowerCase()
      ? <mark key={`${part}-${index}`}>{part}</mark>
      : part,
  );
}

type Props = {
  transcript: MeetingDetail["transcript"];
  search: string;
  setSearch: (value: string) => void;
  matches: number[];
  highlightedLine: number | null;
  setHighlightedLine: (value: number | null) => void;
  refs: MutableRefObject<Record<number, HTMLElement | null>>;
  error: string;
  speakers: Meeting["speakers"];
};

export default function TranscriptPanel({
  transcript,
  search,
  setSearch,
  matches,
  highlightedLine,
  setHighlightedLine,
  refs,
  error,
  speakers,
}: Props) {
  const speakerIds = useMemo(
    () => new Set(transcript.map((line) => line.speaker_id).filter(Boolean)),
    [transcript],
  );

  const getName = (id?: string | null) => {
    if (!id) return "Speaker";
    const found = speakers?.find((speaker) =>
      typeof speaker === "string" ? speaker === id : speaker.id === id || speaker.name === id
    );
    return found ? speakerName(found) : id;
  };

  if (error) {
    return (
      <div className="empty-panel">
        <div className="empty-icon"><FileText size={21} /></div>
        <h3>Transcript unavailable</h3>
        <p>We couldn’t load this meeting’s transcript. Try selecting it again.</p>
      </div>
    );
  }

  if (!transcript.length) {
    return (
      <div className="empty-panel">
        <div className="empty-icon"><AlignLeft size={21} /></div>
        <h3>No transcript yet</h3>
        <p>The transcript will appear here after the .txt file has been uploaded.</p>
      </div>
    );
  }

  return (
    <section className="transcript-card">
      <div className="transcript-toolbar">
        <div className="transcript-title"><h2>Full transcript</h2><span>{transcript.length} segments</span></div>
        <label className="transcript-search">
          <Search size={15} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find in transcript" />
          {search && <button onClick={() => setSearch("")} aria-label="Clear transcript search"><X size={14} /></button>}
        </label>
      </div>
      {search && <div className="search-result-count">{matches.length} {matches.length === 1 ? "match" : "matches"} found</div>}
      <div className="speaker-legend">
        {[...speakerIds].map((id) => (
          <span className={`speaker-chip ${speakerColor(id)}`} key={id}><i />{getName(id)}</span>
        ))}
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
              <button
                className="timestamp-button"
                onClick={(event) => { event.stopPropagation(); setHighlightedLine(index); }}
              >
                {formatTime(line.start_time)}
              </button>
              <span className={`speaker-chip transcript-speaker ${speakerColor(line.speaker_id)}`}>
                <i />{getName(line.speaker_id)}
              </span>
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
