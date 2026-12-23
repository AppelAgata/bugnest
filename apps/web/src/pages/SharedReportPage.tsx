import { SharedStreamEvent } from "@bugnest/shared";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { api, ApiRequestError } from "../api";
import { ErrorMessage } from "../components/ErrorMessage";
import { PRIORITY_LABEL, SEVERITY_LABEL, StatusBadge } from "../components/Labels";
import { LiveBadge, useEventStream } from "../useEventStream";
import { useLoad } from "../useLoad";

const STREAM_TYPES = ["ready", "report.updated", "comment.created", "link.closed"] as const;

/** Public page for a share link. Works without an account. */
export function SharedReportPage() {
  const { token = "" } = useParams();
  const [state, reload, setState] = useLoad(() => api.shared(token), [token]);
  const [closed, setClosed] = useState(false);

  const live = useEventStream(`/api/shared/${encodeURIComponent(token)}/events`, STREAM_TYPES, SharedStreamEvent, (event) => {
    if (event.type === "link.closed") {
      setClosed(true);
      return "close";
    }
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      if (event.type === "report.updated") return { status: "ready", data: { ...prev.data, report: event.report } };
      if (event.type === "comment.created" && !prev.data.comments.some((c) => c.id === event.comment.id)) {
        return { status: "ready", data: { ...prev.data, comments: [...prev.data.comments, event.comment] } };
      }
      return prev;
    });
  });

  if (state.status === "loading") return <p>Loading…</p>;
  if (closed || state.status === "error") {
    const gone = closed || (state.status === "error" && state.error instanceof ApiRequestError && state.error.status === 404);
    return (
      <section className="card narrow stack">
        <h1>Link not available</h1>
        {gone ? (
          <p role="alert">This link has expired, was revoked, or never existed. Ask the person who sent it for a new one.</p>
        ) : (
          <ErrorMessage error={state.status === "error" ? state.error : null} />
        )}
      </section>
    );
  }

  const { report, comments, permission, expiresAt } = state.data;
  return (
    <article className="stack">
      <p className="notice" role="note">
        You are viewing a shared bug report. This link works until {new Date(expiresAt).toLocaleString()}.
      </p>
      <div className="row spread">
        <h1>{report.title}</h1>
        <span className="row">
          <StatusBadge status={report.status} />
          <LiveBadge status={live} />
        </span>
      </div>
      <dl className="card details">
        <dt>Steps to reproduce</dt>
        <dd>
          <ol aria-label="Steps to reproduce">
            {report.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </dd>
        <dt>Expected result</dt>
        <dd>{report.expected}</dd>
        <dt>Actual result</dt>
        <dd>{report.actual}</dd>
        <dt>Severity</dt>
        <dd>{SEVERITY_LABEL[report.severity]}</dd>
        <dt>Priority</dt>
        <dd>{PRIORITY_LABEL[report.priority]}</dd>
        <dt>Environment</dt>
        <dd>{report.environment ?? "—"}</dd>
      </dl>

      <section className="card stack" aria-labelledby="shared-comments-heading">
        <h2 id="shared-comments-heading">Comments</h2>
        {comments.length === 0 ? (
          <p className="muted">No comments yet.</p>
        ) : (
          <ul className="list" aria-label="Comments">
            {comments.map((c) => (
              <li key={c.id}>
                <strong>{c.authorName}</strong> {c.isGuest && <span className="badge">guest</span>}{" "}
                <span className="muted">{new Date(c.createdAt).toLocaleString()}</span>
                <p className="pre">{c.body}</p>
              </li>
            ))}
          </ul>
        )}
        {permission === "comment" && <GuestCommentForm token={token} onPosted={reload} />}
      </section>
    </article>
  );
}

function GuestCommentForm({ token, onPosted }: { token: string; onPosted: () => void }) {
  const [guestName, setGuestName] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.addGuestComment(token, { guestName, body });
      setBody("");
      onPosted();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form className="stack" onSubmit={submit} aria-label="Guest comment">
      <label>
        Your name
        <input value={guestName} onChange={(e) => setGuestName(e.target.value)} required maxLength={60} />
      </label>
      <label>
        Comment
        <textarea value={body} onChange={(e) => setBody(e.target.value)} required rows={3} maxLength={2000} />
      </label>
      <ErrorMessage error={error} />
      <button type="submit">Post comment</button>
    </form>
  );
}
