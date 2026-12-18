import { ArrowUpRight, Check, LoaderCircle, Sparkles } from "lucide-react";
import type { Meeting, Insights } from "../types";
import { formatTime } from "../utils/format";
import { normalizeAction, normalizeDecision, parseTimestamp } from "../utils/meeting";

type Props = {
  insights: Insights | null;
  meeting: Meeting | null;
  fallbackModel: string | null;
  loading: boolean;
  onGenerate: () => void;
  onJump: (time: number) => void;
};

export default function InsightsPanel({
  insights,
  meeting,
  fallbackModel,
  loading,
  onGenerate,
  onJump,
}: Props) {
  const data = insights;
  const decisions = (data?.decisions ?? meeting?.decisions ?? []).map(normalizeDecision).filter((decision) => decision.text);
  const actions = (data?.action_items ?? meeting?.action_items ?? []).map(normalizeAction);
  const topics = data?.topics ?? [];
  const summary = data?.summary ?? meeting?.summary;

  return (
    <div className="insights-layout">
      <section className="insights-hero">
        <div className="insights-hero-top">
          <div className="insights-icon"><Sparkles size={17} /></div>
          <span className="eyebrow">AI-GENERATED MEETING NOTES</span>
          {fallbackModel && <span className="model-fallback-badge">Fallback model used · {fallbackModel}</span>}
        </div>
        <div className="insights-hero-main">
          <div>
            <h2>{data ? "A clear view of what matters." : "Find the signal in the conversation."}</h2>
            <p>{data ? "A structured recap based on the transcript." : "Generate a useful summary, decisions, and action items from this meeting."}</p>
          </div>
          <button className="primary-button" onClick={onGenerate} disabled={loading}>
            {loading ? <><LoaderCircle size={16} className="spin" /> Analyzing…</> : <><Sparkles size={16} /> {data ? "Refresh insights" : "Generate insights"}</>}
          </button>
        </div>
      </section>
      {!data && !meeting?.summary && !meeting?.decisions?.length && !meeting?.action_items?.length ? (
        <div className="insights-empty">
          <div className="empty-icon"><Sparkles size={20} /></div>
          <strong>Insights will appear here</strong>
          <span>They’re generated from your meeting transcript, not sample data.</span>
        </div>
      ) : (
        <>
          <section className="insight-card summary-card">
            <div className="card-heading">
              <div><span className="card-index">01</span><h3>Meeting summary</h3></div>
              <span className="card-badge">OVERVIEW</span>
            </div>
            <p className="insight-summary-text">{summary || "No summary was provided for this meeting."}</p>
          </section>
          <section className="insight-card">
            <div className="card-heading">
              <div><span className="card-index">02</span><h3>Key decisions</h3></div>
              <span className="count-badge">{decisions.length}</span>
            </div>
            {decisions.length ? (
              <div className="decision-list">
                {decisions.map((decision, index) => (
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
                              {decision.timestamp !== undefined && (
                                <button className="time-link" onClick={() => onJump(decision.timestamp!)}>[{formatTime(decision.timestamp)}]</button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="card-empty-copy">No decisions captured yet.</p>}
          </section>
          <section className="insight-card">
            <div className="card-heading">
              <div><span className="card-index">03</span><h3>Action items</h3></div>
              <span className="count-badge">{actions.length}</span>
            </div>
            {actions.length ? (
              <div className="action-table-wrap">
                <table className="action-table">
                  <thead><tr><th>Task</th><th>Owner</th><th>Deadline / context</th><th>Time</th></tr></thead>
                  <tbody>
                    {actions.map((action, index) => (
                      <tr key={`${action.task}-${index}`}>
                        <td><span className="task-marker" />{action.task}</td>
                        <td>{action.owner || <span className="table-muted">Unassigned</span>}</td>
                        <td>{action.deadline || action.context || <span className="table-muted">—</span>}</td>
                        <td>{action.timestamp !== undefined
                          ? <button className="time-link" onClick={() => onJump(action.timestamp!)}>{formatTime(action.timestamp)}</button>
                          : <span className="table-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="card-empty-copy">No action items captured yet.</p>}
          </section>
          <section className="insight-card">
            <div className="card-heading">
              <div><span className="card-index">04</span><h3>Topics discussed</h3></div>
              <span className="count-badge">{topics.length}</span>
            </div>
            {topics.length ? (
              <div className="topic-timeline">
                {topics.map((topic, index) => {
                  const label = typeof topic === "string" ? topic : topic.name || topic.topic || "Topic";
                  const timeValue = typeof topic === "string" ? undefined : topic.timestamp ?? topic.start_time;
                  const time = parseTimestamp(timeValue);
                  const endTime = typeof topic === "string" ? undefined : parseTimestamp(topic.end_time);
                  const timeLabel = time === undefined
                    ? String(index + 1).padStart(2, "0")
                    : `${formatTime(time)}${endTime === undefined ? "" : ` – ${formatTime(endTime)}`}`;
                  return (
                    <button className="topic-item" key={`${label}-${index}`} onClick={() => time !== undefined && onJump(time)}>
                      <span className="topic-time">{timeLabel}</span>
                      <span className="topic-track"><i /></span>
                      <strong>{label}</strong>
                      {time !== undefined && <ArrowUpRight size={14} />}
                    </button>
                  );
                })}
              </div>
            ) : <p className="card-empty-copy">No topics captured yet.</p>}
          </section>
        </>
      )}
    </div>
  );
}
