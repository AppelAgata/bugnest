import { useEffect, useState } from "react";
import { HealthResponse } from "@bugnest/shared";

type Status = { state: "loading" } | { state: "ok"; health: HealthResponse } | { state: "error" };

export function App() {
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((json) => setStatus({ state: "ok", health: HealthResponse.parse(json) }))
      .catch(() => setStatus({ state: "error" }));
  }, []);

  return (
    <main>
      <h1>BugNest</h1>
      <p>Bug reports with an AI assistant. Work in progress.</p>
      <p role="status" data-testid="api-status">
        {status.state === "loading" && "Checking API…"}
        {status.state === "error" && "API: unreachable"}
        {status.state === "ok" &&
          `API: ${status.health.status}, database: ${status.health.database} (v${status.health.version})`}
      </p>
    </main>
  );
}
