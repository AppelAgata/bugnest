import { ReportStatus, type Member, type Report, type ReportUpdate } from "@bugnest/shared";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiRequestError } from "../api";
import { ErrorMessage } from "../components/ErrorMessage";
import { PRIORITY_LABEL, SEVERITY_LABEL, STATUS_LABEL, StatusBadge } from "../components/Labels";
import { ReportForm } from "../components/ReportForm";
import { ShareLinks } from "../components/ShareLinks";
import { useLoad } from "../useLoad";

export function ReportPage() {
  const { reportId = "" } = useParams();
  const navigate = useNavigate();
  const [state, reload, setState] = useLoad(async () => {
    const report = await api.report(reportId);
    const [workspace, members] = await Promise.all([
      api.workspace(report.workspaceId),
      api.members(report.workspaceId),
    ]);
    return { report, workspace, members };
  }, [reportId]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);

  if (state.status === "loading") return <p>Loading…</p>;
  if (state.status === "error") return <ErrorMessage error={state.error} />;
  const data = state.data;
  const { report, workspace, members } = data;
  const canEdit = workspace.role !== "viewer";

  async function update(change: Omit<ReportUpdate, "version">) {
    setError(null);
    try {
      const updated = await api.updateReport(report.id, { ...change, version: report.version });
      setState({ status: "ready", data: { ...data, report: updated } });
      setEditing(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "version_conflict") setConflict(true);
      else setError(err);
    }
  }

  return (
    <article className="stack">
      <p>
        <Link to={`/w/${workspace.id}`}>← {workspace.name}</Link>
      </p>
      <div className="row spread">
        <h1>{report.title}</h1>
        <StatusBadge status={report.status} />
      </div>

      {conflict && (
        <div className="notice warning" role="alert">
          <p>Someone else changed this report while you were looking at it. Your change was not saved.</p>
          <button
            onClick={() => {
              setConflict(false);
              reload();
            }}
          >
            Reload report
          </button>
        </div>
      )}
      <ErrorMessage error={error} />

      {canEdit && (
        <div className="card row">
          <label>
            Status
            <select value={report.status} onChange={(e) => update({ status: e.target.value as ReportStatus })}>
              {ReportStatus.options.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <AssigneeSelect report={report} members={members} onChange={(assigneeId) => update({ assigneeId })} />
          {!editing && (
            <button className="secondary" onClick={() => setEditing(true)}>
              Edit report
            </button>
          )}
          {workspace.role === "owner" && (
            <button
              className="danger"
              onClick={async () => {
                if (!window.confirm("Delete this report and its comments?")) return;
                try {
                  await api.deleteReport(report.id);
                  navigate(`/w/${workspace.id}`);
                } catch (err) {
                  setError(err);
                }
              }}
            >
              Delete report
            </button>
          )}
        </div>
      )}

      {editing ? (
        <ReportForm initial={report} submitLabel="Save changes" onCancel={() => setEditing(false)} onSubmit={update} />
      ) : (
        <ReportDetails report={report} />
      )}

      {canEdit && <ShareLinks reportId={report.id} />}
      <Comments reportId={report.id} canComment={canEdit} />
    </article>
  );
}

function AssigneeSelect({
  report,
  members,
  onChange,
}: {
  report: Report;
  members: Member[];
  onChange: (assigneeId: string | null) => void;
}) {
  return (
    <label>
      Assignee
      <select value={report.assignee?.id ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Nobody</option>
        {members
          .filter((m) => m.role !== "viewer")
          .map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
      </select>
    </label>
  );
}

function ReportDetails({ report }: { report: Report }) {
  return (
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
      <dt>Assignee</dt>
      <dd>{report.assignee?.name ?? "Nobody"}</dd>
      <dt>Reported by</dt>
      <dd>
        {report.createdBy.name}, {new Date(report.createdAt).toLocaleString()}
      </dd>
    </dl>
  );
}

function Comments({ reportId, canComment }: { reportId: string; canComment: boolean }) {
  const [state, reload] = useLoad(() => api.comments(reportId), [reportId]);
  const [body, setBody] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.addComment(reportId, { body });
      setBody("");
      reload();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <section className="card stack" aria-labelledby="comments-heading">
      <h2 id="comments-heading">Comments</h2>
      {state.status === "error" && <ErrorMessage error={state.error} />}
      {state.status === "ready" &&
        (state.data.length === 0 ? (
          <p className="muted">No comments yet.</p>
        ) : (
          <ul className="list" aria-label="Comments">
            {state.data.map((c) => (
              <li key={c.id}>
                <strong>{c.author?.name ?? c.guestName ?? "Deleted user"}</strong>{" "}
                {!c.author && c.guestName && <span className="badge">guest</span>}{" "}
                <span className="muted">{new Date(c.createdAt).toLocaleString()}</span>
                <p className="pre">{c.body}</p>
              </li>
            ))}
          </ul>
        ))}
      {canComment && (
        <form className="stack" onSubmit={submit} aria-label="New comment">
          <label>
            Add a comment
            <textarea value={body} onChange={(e) => setBody(e.target.value)} required rows={3} maxLength={5000} />
          </label>
          <ErrorMessage error={error} />
          <button type="submit">Post comment</button>
        </form>
      )}
    </section>
  );
}
