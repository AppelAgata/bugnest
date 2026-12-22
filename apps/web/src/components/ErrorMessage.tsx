import { errorMessage } from "../api";

export function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="error" role="alert">
      {typeof error === "string" ? error : errorMessage(error)}
    </p>
  );
}
