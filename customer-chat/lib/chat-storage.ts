export const DEFAULT_TENANT_ID =
  process.env.NEXT_PUBLIC_DEFAULT_TENANT_ID || "t-02";

const VISITOR_ID_KEY = "cq_visitor_id";

function generateVisitorId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `vis-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getStoredVisitorId(): string | null {
  if (typeof window === "undefined") return null;
  const existing = window.localStorage.getItem(VISITOR_ID_KEY);
  return existing && existing.trim() ? existing.trim() : null;
}

export function getOrCreateVisitorId(): string {
  const existing = getStoredVisitorId();
  if (existing) return existing;

  const created = generateVisitorId();
  if (typeof window !== "undefined") {
    window.localStorage.setItem(VISITOR_ID_KEY, created);
  }
  return created;
}

