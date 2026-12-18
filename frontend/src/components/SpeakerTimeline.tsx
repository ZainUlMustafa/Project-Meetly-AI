import { Clock3 } from "lucide-react";
import type { MeetingDetail } from "../types";
import { formatDuration, formatTime } from "../utils/format";
import { speakerColor } from "../utils/meeting";

type Props = {
  transcript: MeetingDetail["transcript"];
  durationSeconds?: number;
  onSelectSegment: (index: number) => void;
};

export default function SpeakerTimeline({ transcript, durationSeconds, onSelectSegment }: Props) {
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
      <p className="timeline-description">
        Each block is a transcript utterance, arranged by time and speaker. Select a block to jump to that line.
      </p>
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
      <div className="timeline-footnote">
        <span /> Timeline is generated directly from transcript timestamps; no AI analysis is used.
      </div>
    </section>
  );
}
