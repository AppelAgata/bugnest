import { Priority, Severity, type ReportInput } from "@bugnest/shared";
import { useState, type FormEvent } from "react";
import { PRIORITY_LABEL, SEVERITY_LABEL } from "./Labels";

type Props = {
  initial?: Partial<ReportInput>;
  submitLabel: string;
  onSubmit: (input: ReportInput) => Promise<void>;
  onCancel?: () => void;
};

/** Steps are edited as one textarea, one step per line. */
export function ReportForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [steps, setSteps] = useState((initial?.steps ?? []).join("\n"));
  const [expected, setExpected] = useState(initial?.expected ?? "");
  const [actual, setActual] = useState(initial?.actual ?? "");
  const [severity, setSeverity] = useState<Severity>(initial?.severity ?? "major");
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? "medium");
  const [environment, setEnvironment] = useState(initial?.environment ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit({
        title,
        steps: steps
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        expected,
        actual,
        severity,
        priority,
        environment: environment.trim() || null,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} aria-label="Bug report">
      <label>
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={200} />
      </label>
      <label>
        Steps to reproduce (one per line)
        <textarea value={steps} onChange={(e) => setSteps(e.target.value)} required rows={4} />
      </label>
      <div className="row">
        <label>
          Expected result
          <textarea value={expected} onChange={(e) => setExpected(e.target.value)} required rows={2} />
        </label>
        <label>
          Actual result
          <textarea value={actual} onChange={(e) => setActual(e.target.value)} required rows={2} />
        </label>
      </div>
      <div className="row">
        <label>
          Severity
          <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            {Severity.options.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {Priority.options.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Environment
          <input value={environment} onChange={(e) => setEnvironment(e.target.value)} maxLength={200} />
        </label>
      </div>
      <div className="actions">
        <button type="submit" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
