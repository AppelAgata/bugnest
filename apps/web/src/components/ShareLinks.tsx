import { ShareExpiry, SharePermission, type CreatedShareLink, type ShareLinkState } from "@bugnest/shared";
import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useLoad } from "../useLoad";
import { ErrorMessage } from "./ErrorMessage";

const EXPIRY_LABEL: Record<ShareExpiry, string> = { "1h": "1 hour", "1d": "1 day", "7d": "7 days" };
const PERMISSION_LABEL: Record<SharePermission, string> = { view: "View only", comment: "View and comment" };
const STATE_LABEL: Record<ShareLinkState, string> = { active: "Active", expired: "Expired", revoked: "Revoked" };

export function ShareLinks({ reportId }: { reportId: string }) {
  const [state, reload] = useLoad(() => api.shareLinks(reportId), [reportId]);
  const [permission, setPermission] = useState<SharePermission>("view");
  const [expiresIn, setExpiresIn] = useState<ShareExpiry>("1d");
  const [created, setCreated] = useState<CreatedShareLink | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setCreated(await api.createShareLink(reportId, { permission, expiresIn }));
      reload();
    } catch (err) {
      setError(err);
    }
  }

  async function revoke(linkId: string) {
    setError(null);
    try {
      await api.revokeShareLink(reportId, linkId);
      if (created?.id === linkId) setCreated(null);
      reload();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <section className="card stack" aria-labelledby="share-heading">
      <h2 id="share-heading">Share with people outside the workspace</h2>
      <form className="row" onSubmit={create} aria-label="New share link">
        <label>
          Access
          <select value={permission} onChange={(e) => setPermission(e.target.value as SharePermission)}>
            {SharePermission.options.map((p) => (
              <option key={p} value={p}>
                {PERMISSION_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Expires after
          <select value={expiresIn} onChange={(e) => setExpiresIn(e.target.value as ShareExpiry)}>
            {ShareExpiry.options.map((x) => (
              <option key={x} value={x}>
                {EXPIRY_LABEL[x]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Create link</button>
      </form>
      <ErrorMessage error={error} />

      {created && (
        <div className="notice" role="status">
          <p>Anyone with this link can {created.permission === "comment" ? "view and comment on" : "view"} this report. It is shown only once.</p>
          <input
            aria-label="Share link"
            readOnly
            value={`${window.location.origin}/s/${created.token}`}
            onFocus={(e) => e.target.select()}
          />
        </div>
      )}

      {state.status === "ready" && state.data.length > 0 && (
        <table aria-label="Share links">
          <thead>
            <tr>
              <th scope="col">Access</th>
              <th scope="col">State</th>
              <th scope="col">Expires</th>
              <th scope="col">Created by</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {state.data.map((l) => (
              <tr key={l.id}>
                <td>{PERMISSION_LABEL[l.permission]}</td>
                <td>
                  <span className={`badge link-${l.state}`}>{STATE_LABEL[l.state]}</span>
                </td>
                <td>{new Date(l.expiresAt).toLocaleString()}</td>
                <td>{l.createdBy.name}</td>
                <td>
                  {l.state === "active" && (
                    <button className="secondary" onClick={() => revoke(l.id)}>
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
