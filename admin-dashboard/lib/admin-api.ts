export type TenantStatus = "processing" | "ready" | "failed";

export interface TenantInfo {
  tenant_id: string;
  tenant_name: string;
  domain?: string | null;
  created_at?: string | null;
  description?: string | null;
  status?: TenantStatus;
  ingestion_error?: string | null;
  ready_at?: string | null;
}

export interface IngestionStatus {
  tenant_id: string;
  status: TenantStatus;
  total: number;
  processed: number;
  chunks: number;
  error?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface TenantRegistration {
  tenant: TenantInfo;
  ingestion: IngestionStatus;
  embed_url: string;
  iframe_snippet: string;
}

export interface AdminConversation {
  conversation_id: string;
  visitor_id: string;
  tenant_id?: string | null;
  conversation_name?: string | null;
  created_at?: string | null;
  /** "ai" = AI answers the customer, "human" = an admin has taken over */
  handled_by?: string;
}

export interface AdminMessage {
  message_id: string;
  conversation_id: string;
  role: string;
  content: string;
  created_at?: string | null;
}

export interface AdminKnowledgeDoc {
  knowledge_id: string;
  tenant_id: string;
  title: string;
  content: string;
  created_at?: string | null;
}

export interface AdminTool {
  tool_id: string;
  tenant_id: string;
  tool_name: string;
  description?: string | null;
  enabled: boolean;
  created_at?: string | null;
}

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  // FormData bodies need the browser to set the multipart boundary itself
  const isFormData =
    typeof FormData !== "undefined" && init?.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (typeof errBody?.detail === "string") {
        detail = errBody.detail;
      } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
        detail = errBody.detail[0].msg;
      }
    } catch {
      // Ignore non-JSON error responses
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export async function getTenant(tenantId: string): Promise<TenantInfo> {
  return requestJson<TenantInfo>(`/tenants/${encodeURIComponent(tenantId)}`);
}

export async function listTenants(): Promise<TenantInfo[]> {
  return requestJson<TenantInfo[]>("/tenants");
}

export async function registerTenant(payload: {
  tenant_name: string;
  domain?: string;
  description?: string;
  tenant_id?: string;
  knowledge_file: File;
}): Promise<TenantRegistration> {
  const form = new FormData();
  form.append("tenant_name", payload.tenant_name);
  if (payload.domain) form.append("domain", payload.domain);
  if (payload.description) form.append("description", payload.description);
  if (payload.tenant_id) form.append("tenant_id", payload.tenant_id);
  form.append("knowledge_file", payload.knowledge_file);
  return requestJson<TenantRegistration>("/tenants/register", {
    method: "POST",
    body: form,
  });
}

export async function getIngestionStatus(
  tenantId: string,
): Promise<IngestionStatus> {
  return requestJson<IngestionStatus>(
    `/tenants/${encodeURIComponent(tenantId)}/ingestion-status`,
  );
}

export async function retryIngestion(
  tenantId: string,
): Promise<IngestionStatus> {
  return requestJson<IngestionStatus>(
    `/tenants/${encodeURIComponent(tenantId)}/ingestion/retry`,
    { method: "POST" },
  );
}

/** Chat widget URL for a tenant (same as the backend's CHAT_WIDGET_URL). */
export const CHAT_WIDGET_URL = (
  process.env.NEXT_PUBLIC_CHAT_WIDGET_URL || "http://localhost:3000"
).replace(/\/+$/, "");

export function tenantIframeSnippet(tenantId: string): string {
  return `<iframe src="${CHAT_WIDGET_URL}/chat?tenant=${encodeURIComponent(tenantId)}" title="CustomerQuick Chat" style="width:380px;height:600px;border:0"></iframe>`;
}

export async function getTenantConversations(
  tenantId: string,
): Promise<AdminConversation[]> {
  return requestJson<AdminConversation[]>(
    `/tenants/${encodeURIComponent(tenantId)}/conversations`,
  );
}

export async function getConversationMessages(
  conversationId: string,
): Promise<AdminMessage[]> {
  return requestJson<AdminMessage[]>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
  );
}

export interface HandlerUpdate {
  conversation_id: string;
  handled_by: string;
}

/** Admin presses "Take over": the AI stops answering this conversation. */
export async function takeOverConversation(
  tenantId: string,
  conversationId: string,
): Promise<HandlerUpdate> {
  return requestJson<HandlerUpdate>(
    `/tenants/${encodeURIComponent(tenantId)}/conversations/${encodeURIComponent(conversationId)}/takeover`,
    { method: "POST" },
  );
}

/** Admin presses "Leave": the AI answers again. */
export async function releaseConversation(
  tenantId: string,
  conversationId: string,
): Promise<HandlerUpdate> {
  return requestJson<HandlerUpdate>(
    `/tenants/${encodeURIComponent(tenantId)}/conversations/${encodeURIComponent(conversationId)}/release`,
    { method: "POST" },
  );
}

/** Admin's own reply to the customer (saved with role "agent" by the backend). */
export async function sendAgentMessage(
  tenantId: string,
  conversationId: string,
  message: string,
): Promise<AdminMessage> {
  return requestJson<AdminMessage>(
    `/tenants/${encodeURIComponent(tenantId)}/conversations/${encodeURIComponent(conversationId)}/agent-messages`,
    { method: "POST", body: JSON.stringify({ message }) },
  );
}

export async function getTenantKnowledge(
  tenantId: string,
): Promise<AdminKnowledgeDoc[]> {
  return requestJson<AdminKnowledgeDoc[]>(
    `/tenants/${encodeURIComponent(tenantId)}/knowledge`,
  );
}

export async function addTenantKnowledge(
  tenantId: string,
  payload: { title: string; content: string },
): Promise<AdminKnowledgeDoc> {
  return requestJson<AdminKnowledgeDoc>(
    `/tenants/${encodeURIComponent(tenantId)}/knowledge`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function getTenantTools(tenantId: string): Promise<AdminTool[]> {
  return requestJson<AdminTool[]>(
    `/tenants/${encodeURIComponent(tenantId)}/tools`,
  );
}

export async function createTenantTool(
  tenantId: string,
  payload: { tool_name: string; description?: string; enabled?: boolean },
): Promise<AdminTool> {
  return requestJson<AdminTool>(
    `/tenants/${encodeURIComponent(tenantId)}/tools`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function updateTenantTool(
  tenantId: string,
  toolId: string,
  payload: { tool_name?: string; description?: string; enabled?: boolean },
): Promise<AdminTool> {
  return requestJson<AdminTool>(
    `/tenants/${encodeURIComponent(tenantId)}/tools/${encodeURIComponent(toolId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteTenantTool(
  tenantId: string,
  toolId: string,
): Promise<void> {
  await requestJson<{ message: string }>(
    `/tenants/${encodeURIComponent(tenantId)}/tools/${encodeURIComponent(toolId)}`,
    { method: "DELETE" },
  );
}

