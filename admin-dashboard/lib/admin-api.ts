export interface TenantInfo {
  tenant_id: string;
  tenant_name: string;
  domain?: string | null;
  created_at?: string | null;
}

export interface AdminConversation {
  conversation_id: string;
  visitor_id: string;
  tenant_id?: string | null;
  conversation_name?: string | null;
  created_at?: string | null;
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
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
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

