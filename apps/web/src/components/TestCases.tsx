import type { TestCaseInput } from "@bugnest/shared";

const TYPE_LABEL = { positive: "Positive", negative: "Negative", edge: "Edge case" } as const;

export function TestCaseList({
  testCases,
  onRemove,
}: {
  testCases: TestCaseInput[];
  onRemove?: (index: number) => void;
}) {
  return (
    <ol className="list test-cases" aria-label="Test cases">
      {testCases.map((tc, i) => (
        <li key={i} className="card">
          <div className="row spread">
            <strong>{tc.title}</strong>
            <span className="row">
              <span className={`badge tc-${tc.type}`}>{TYPE_LABEL[tc.type]}</span>
              {onRemove && (
                <button type="button" className="secondary" onClick={() => onRemove(i)}>
                  Remove <span className="visually-hidden">test case {tc.title}</span>
                </button>
              )}
            </span>
          </div>
          {tc.preconditions && (
            <p>
              <em>Preconditions:</em> {tc.preconditions}
            </p>
          )}
          <ol>
            {tc.steps.map((s, j) => (
              <li key={j}>{s}</li>
            ))}
          </ol>
          <p>
            <em>Expected:</em> {tc.expected}
          </p>
        </li>
      ))}
    </ol>
  );
}
