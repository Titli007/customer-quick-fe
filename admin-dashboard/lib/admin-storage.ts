export const DEFAULT_TENANT_ID =
  process.env.NEXT_PUBLIC_DEFAULT_TENANT_ID || "t-02";

const TENANT_ID_KEY = "cq_admin_tenant_id";

export function getActiveTenantId(): string {
  if (typeof window === "undefined") return DEFAULT_TENANT_ID;
  const saved = window.localStorage.getItem(TENANT_ID_KEY);
  return saved && saved.trim() ? saved.trim() : DEFAULT_TENANT_ID;
}

export function setActiveTenantId(tenantId: string): void {
  if (typeof window === "undefined") return;
  const trimmed = tenantId.trim();
  if (trimmed) {
    window.localStorage.setItem(TENANT_ID_KEY, trimmed);
  }
}

