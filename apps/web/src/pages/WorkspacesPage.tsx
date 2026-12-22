import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api";
import { ErrorMessage } from "../components/ErrorMessage";
import { useLoad } from "../useLoad";

export function WorkspacesPage() {
  const navigate = useNavigate();
  const [state] = useLoad(() => api.workspaces(), []);
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const ws = await api.createWorkspace(name);
      navigate(`/w/${ws.id}`);
    } catch (err) {
      setError(err);
    }
  }

  return (
    <section className="stack">
      <h1>Your workspaces</h1>
      {state.status === "loading" && <p>Loading…</p>}
      {state.status === "error" && <ErrorMessage error={state.error} />}
      {state.status === "ready" &&
        (state.data.length === 0 ? (
          <p>You are not in any workspace yet. Create one, or open an invite link.</p>
        ) : (
          <ul className="list" aria-label="Workspaces">
            {state.data.map((w) => (
              <li key={w.id}>
                <Link to={`/w/${w.id}`}>{w.name}</Link> <span className="muted">{w.role}</span>
              </li>
            ))}
          </ul>
        ))}

      <form className="card row" onSubmit={create} aria-label="New workspace">
        <label>
          Workspace name
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        </label>
        <button type="submit">Create workspace</button>
      </form>
      <ErrorMessage error={error} />
    </section>
  );
}
