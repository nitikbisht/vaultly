export function Message({ children, kind = "error" }: { children: string; kind?: "error" | "success" }) {
  return <div role="status" className={`message ${kind}`}>{children}</div>;
}
