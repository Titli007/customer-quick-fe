export const DEFAULT_TENANT_ID =
  process.env.NEXT_PUBLIC_DEFAULT_TENANT_ID || "t-02";

/** Tenant from the `?tenant=` query param (set by the iframe embed), else the default. */
export function resolveTenantId(raw?: string | string[] | null): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && value.trim() ? value.trim() : DEFAULT_TENANT_ID;
}

/** Conversation URL that keeps the tenant, so it survives navigation inside the iframe. */
export function chatPath(conversationId: string, tenantId: string): string {
  return `/chat/${encodeURIComponent(conversationId)}?tenant=${encodeURIComponent(tenantId)}`;
}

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

