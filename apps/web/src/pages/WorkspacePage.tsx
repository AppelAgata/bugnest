import { InviteRole, ReportStatus, Role, type CreatedInvite, type Workspace } from "@bugnest/shared";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorMessage } from "../components/ErrorMessage";
import { SEVERITY_LABEL, STATUS_LABEL, StatusBadge } from "../components/Labels";
import { AiDraftPanel } from "../components/AiDraftPanel";
import { ReportForm } from "../components/ReportForm";
import { useLoad } from "../useLoad";

export function WorkspacePage() {
  const { workspaceId = "" } = useParams();
  const [state] = useLoad(() => api.workspace(workspaceId), [workspaceId]);

  if (state.status === "loading") return <p>Loading…</p>;
  if (state.status === "error") return <ErrorMessage error={state.error} />;
  const ws = state.data;

  return (
    <section className="stack">
      <p>
        <Link to="/">← All workspaces</Link>
      </p>
      <h1>
        {ws.name} <span className="muted">({ws.role})</span>
      </h1>
      <Reports workspace={ws} />
      <Members workspace={ws} />
    </section>
  );
}

function Reports({ workspace }: { workspace: Workspace }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<ReportStatus | "">("");
  const [creating, setCreating] = useState<null | "manual" | "ai">(null);
  const [error, setError] = useState<unknown>(null);
  const [state] = useLoad(() => api.reports(workspace.id, status || undefined), [workspace.id, status]);
  const canEdit = workspace.role !== "viewer";

  return (
    <section className="card stack" aria-labelledby="reports-heading">
      <div className="row spread">
        <h2 id="reports-heading">Bug reports</h2>
        <label className="inline">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as ReportStatus | "")}>
            <option value="">All</option>
            {ReportStatus.options.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        {canEdit && !creating && (
          <span className="actions">
            <button onClick={() => setCreating("manual")}>New report</button>
            <button className="secondary" onClick={() => setCreating("ai")}>
              Draft with AI
            </button>
          </span>
        )}
      </div>

      {creating === "ai" && <AiDraftPanel workspaceId={workspace.id} onCancel={() => setCreating(null)} />}
      {creating === "manual" && (
        <>
          <ReportForm
            submitLabel="Create report"
            onCancel={() => setCreating(null)}
            onSubmit={async (input) => {
              setError(null);
              try {
                const report = await api.createReport(workspace.id, input);
                navigate(`/reports/${report.id}`);
              } catch (err) {
                setError(err);
              }
            }}
          />
          <ErrorMessage error={error} />
        </>
      )}

      {state.status === "loading" && <p>Loading…</p>}
      {state.status === "error" && <ErrorMessage error={state.error} />}
      {state.status === "ready" &&
        (state.data.length === 0 ? (
          <p>No reports{status ? " with this status" : " yet"}.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Status</th>
                <th scope="col">Severity</th>
                <th scope="col">Assignee</th>
              </tr>
            </thead>
            <tbody>
              {state.data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/reports/${r.id}`}>{r.title}</Link>
                  </td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td>{SEVERITY_LABEL[r.severity]}</td>
                  <td>{r.assignee?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
    </section>
  );
}

function Members({ workspace }: { workspace: Workspace }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [state, reload] = useLoad(() => api.members(workspace.id), [workspace.id]);
  const [error, setError] = useState<unknown>(null);
  const isOwner = workspace.role === "owner";

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      reload();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <section className="card stack" aria-labelledby="members-heading">
      <h2 id="members-heading">Members</h2>
      {state.status === "error" && <ErrorMessage error={state.error} />}
      {state.status === "ready" && (
        <ul className="list" aria-label="Members">
          {state.data.map((m) => (
            <li key={m.userId} className="row">
              <span>
                {m.name} <span className="muted">{m.email}</span>
              </span>
              {isOwner ? (
                <label className="inline">
                  <span className="visually-hidden">Role of {m.name}</span>
                  <select
                    value={m.role}
                    onChange={(e) => run(() => api.changeRole(workspace.id, m.userId, e.target.value as Role))}
                  >
                    {Role.options.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="badge">{m.role}</span>
              )}
              {isOwner && m.userId !== user?.id && (
                <button className="secondary" onClick={() => run(() => api.removeMember(workspace.id, m.userId))}>
                  Remove {m.name}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ErrorMessage error={error} />
      {isOwner && <InviteForm workspaceId={workspace.id} />}
      {!isOwner && user && (
        <button
          className="secondary"
          onClick={async () => {
            await run(() => api.removeMember(workspace.id, user.id));
            navigate("/");
          }}
        >
          Leave workspace
        </button>
      )}
    </section>
  );
}

function InviteForm({ workspaceId }: { workspaceId: string }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("member");
  const [invite, setInvite] = useState<CreatedInvite | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setInvite(await api.invite(workspaceId, { email, role }));
      setEmail("");
    } catch (err) {
      setError(err);
    }
  }

  const link = invite ? `${window.location.origin}/invite/${invite.token}` : "";

  return (
    <div className="stack">
      <form className="row" onSubmit={submit} aria-label="Invite">
        <label>
          Invite by email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as InviteRole)}>
            {InviteRole.options.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Create invite</button>
      </form>
      <ErrorMessage error={error} />
      {invite && (
        <div className="notice" role="status">
          <p>
            Send this link to {invite.email}. It works once, only for that email, until{" "}
            {new Date(invite.expiresAt).toLocaleDateString()}.
          </p>
          <input aria-label="Invite link" readOnly value={link} onFocus={(e) => e.target.select()} />
        </div>
      )}
    </div>
  );
}
