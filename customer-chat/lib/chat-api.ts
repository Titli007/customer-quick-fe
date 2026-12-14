export interface ConversationSummary {
  conversation_id: string;
  visitor_id: string;
  tenant_id: string | null;
  conversation_name?: string | null;
  created_at?: string | null;
}

export interface CreateChatResponse {
  conversation_id: string;
  tenant_id: string;
  visitor_id: string;
  message: string;
}

export interface ApiMessage {
  message_id: string;
  conversation_id: string;
  role: string;
  content: string;
  created_at?: string | null;
}

export interface ProductVariantCard {
  variant_id: string;
  title: string;
  sku?: string | null;
  price?: number | null;
  compare_at_price?: number | null;
  currency_code?: string;
  available_for_sale?: boolean;
  image_url?: string | null;
}

export interface ProductCard {
  product_id: string;
  title: string;
  brand?: string | null;
  category?: string | null;
  currency_code?: string;
  min_price?: number | null;
  max_price?: number | null;
  image_url?: string | null;
  online_store_url?: string | null;
  variants?: ProductVariantCard[];
}

export interface SendMessageApiResponse {
  user_message: ApiMessage;
  /** null while a human agent has taken over (the AI did not reply) */
  ai_response: ApiMessage | null;
  routing?: {
    route?: string;
    reason?: string;
    confidence?: number;
    action?: string | null;
  } | null;
  products?: ProductCard[];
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

export async function getVisitorConversations(
  tenantId: string,
  visitorId: string,
): Promise<ConversationSummary[]> {
  const data = await requestJson<ConversationSummary[]>(
    `/tenants/${encodeURIComponent(tenantId)}/visitors/${encodeURIComponent(visitorId)}/conversations`,
  );

  return [...data].sort((a, b) => {
    const timeA = a.created_at ? Date.parse(a.created_at) : 0;
    const timeB = b.created_at ? Date.parse(b.created_at) : 0;
    return timeB - timeA;
  });
}

export async function createConversation(
  tenantId: string,
  visitorId: string,
): Promise<CreateChatResponse> {
  return requestJson<CreateChatResponse>("/chat/create", {
    method: "POST",
    body: JSON.stringify({
      tenant_id: tenantId,
      visitor_id: visitorId,
    }),
  });
}

export async function getConversationMessages(
  conversationId: string,
): Promise<ApiMessage[]> {
  return requestJson<ApiMessage[]>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
  );
}

export async function sendConversationMessage(
  conversationId: string,
  message: string,
): Promise<SendMessageApiResponse> {
  return requestJson<SendMessageApiResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        message,
        role: "user",
      }),
    },
  );
}

