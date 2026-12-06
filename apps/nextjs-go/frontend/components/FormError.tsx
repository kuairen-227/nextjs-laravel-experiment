export function FormError({ message, fields }: { message?: string | null; fields?: Record<string, string> }) {
  const items = Object.values(fields ?? {});
  if (!message && items.length === 0) return null;
  return (
    <div className="form-error" data-testid="form-error" role="alert">
      {message && <div>{message}</div>}
      {items.length > 0 && (
        <ul>
          {items.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
