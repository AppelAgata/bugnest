import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorMessage } from "../components/ErrorMessage";

/** Joining needs a click: a GET (opening a link) never changes anything. */
export function AcceptInvitePage() {
  const { token = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);

  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} replace />;

  return (
    <section className="card narrow stack">
      <h1>Join a workspace</h1>
      <p>
        You were invited to a workspace on BugNest. You are logged in as <strong>{user.email}</strong>; the invite
        works only for the email it was sent to.
      </p>
      <ErrorMessage error={error} />
      <button
        onClick={async () => {
          setError(null);
          try {
            const ws = await api.acceptInvite(token);
            navigate(`/w/${ws.id}`, { replace: true });
          } catch (err) {
            setError(err);
          }
        }}
      >
        Join workspace
      </button>
    </section>
  );
}
