import type { AiDraft, TestCaseInput } from "@bugnest/shared";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api } from "../api";
import { ErrorMessage } from "./ErrorMessage";
import { ReportForm } from "./ReportForm";
import { TestCaseList } from "./TestCases";

/**
 * Step 1: describe the bug in your own words. Step 2: review the AI draft, edit it, and save.
 * Nothing is saved until the user clicks "Create report".
 */
export function AiDraftPanel({ workspaceId, onCancel }: { workspaceId: string; onCancel: () => void }) {
  const navigate = useNavigate();
  const [description, setDescription] = useState("");
  const [appName, setAppName] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<AiDraft | null>(null);
  const [testCases, setTestCases] = useState<TestCaseInput[]>([]);
  const [error, setError] = useState<unknown>(null);

  async function generate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api.createAiDraft(workspaceId, { description, appName: appName.trim() || undefined });
      setDraft(result);
      setTestCases(result.output.testCases);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!draft) {
    return (
      <form className="card stack" onSubmit={generate} aria-label="AI draft">
        <label>
          Describe the bug in your own words
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            minLength={10}
            maxLength={4000}
            rows={5}
            placeholder="e.g. On the checkout page, changing quantity to 0 on my phone makes the total negative"
          />
        </label>
        <label>
          Application (optional)
          <input value={appName} onChange={(e) => setAppName(e.target.value)} maxLength={100} />
        </label>
        <ErrorMessage error={error} />
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? "Generating…" : "Generate draft"}
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  const { output } = draft;
  return (
    <section className="stack" aria-label="Review AI draft">
      <div className="notice" role="status">
        <p>
          Draft written by AI ({draft.model}), confidence: <strong>{output.confidence}</strong>. Check every field
          before saving.
        </p>
      </div>
      {output.missingInfo.length > 0 && (
        <div className="notice warning">
          <p>
            <strong>Questions to answer before saving:</strong>
          </p>
          <ul aria-label="Missing information">
            {output.missingInfo.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </div>
      )}
      <ReportForm
        initial={output.report}
        submitLabel="Create report"
        onCancel={onCancel}
        onSubmit={async (input) => {
          setError(null);
          try {
            const report = await api.createReport(workspaceId, { ...input, testCases, aiDraftId: draft.id });
            navigate(`/reports/${report.id}`);
          } catch (err) {
            setError(err);
          }
        }}
      />
      <ErrorMessage error={error} />
      <section className="card stack" aria-labelledby="draft-tc-heading">
        <h3 id="draft-tc-heading">Suggested test cases ({testCases.length})</h3>
        {testCases.length === 0 ? (
          <p className="muted">All test cases removed. The report will be saved without them.</p>
        ) : (
          <TestCaseList testCases={testCases} onRemove={(i) => setTestCases((tcs) => tcs.filter((_, j) => j !== i))} />
        )}
      </section>
    </section>
  );
}
