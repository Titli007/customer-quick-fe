import type { ApiMessage, ConversationSummary, ProductCard } from "./chat-api";

export type WsConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export type ConversationLiveStatus = "active" | "ai_responding" | "resolved";

export interface WsMessageCreatedData {
  message: ApiMessage;
  products?: ProductCard[];
  routing?: {
    route?: string;
    reason?: string;
    confidence?: number;
    action?: string | null;
  } | null;
}

export interface WsConversationCreatedData {
  conversation: ConversationSummary;
  status?: ConversationLiveStatus;
}

export interface WsConversationStatusData {
  conversation_id: string;
  status: ConversationLiveStatus;
  updated_at?: string;
}

export interface ChatWsEventEnvelope {
  event: string;
  tenant_id?: string;
  conversation_id?: string;
  timestamp?: string;
  code?: number;
  detail?: string;
  data?: Record<string, unknown>;
}

export interface ChatWebSocketOptions {
  tenantId: string;
  visitorId: string;
  conversationId: string;
  onStatusChange?: (status: WsConnectionStatus) => void;
  onReady?: (initialStatuses: Record<string, ConversationLiveStatus>) => void;
  onMessageCreated?: (
    conversationId: string,
    payload: WsMessageCreatedData,
  ) => void;
  onConversationCreated?: (payload: WsConversationCreatedData) => void;
  onConversationStatusUpdated?: (payload: WsConversationStatusData) => void;
  onError?: (detail: string) => void;
  onReconnect?: () => void;
}

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const WS_AUTH_TOKEN = (process.env.NEXT_PUBLIC_WS_AUTH_TOKEN || "").trim();

const TERMINAL_CLOSE_CODES = new Set([1000, 4001, 4003, 4004]);

// Heartbeat: send a ping every PING_INTERVAL_MS; if nothing comes back from
// the server within PONG_TIMEOUT_MS, treat the connection as dead and reconnect.
const PING_INTERVAL_MS = 25000;
const PONG_TIMEOUT_MS = 10000;

export function buildChatWebSocketUrl(params: {
  tenantId: string;
  visitorId: string;
  conversationId: string;
}): string {
  const wsBase = API_BASE_URL.replace(/^http:/i, "ws:").replace(
    /^https:/i,
    "wss:",
  );
  const query = new URLSearchParams({
    client_type: "visitor",
    tenant_id: params.tenantId,
    visitor_id: params.visitorId,
    conversation_id: params.conversationId,
  });
  if (WS_AUTH_TOKEN) {
    query.set("token", WS_AUTH_TOKEN);
  }
  return `${wsBase}/ws?${query.toString()}`;
}

export interface ChatWebSocketClient {
  close: () => void;
}

export function createChatWebSocketClient(
  options: ChatWebSocketOptions,
): ChatWebSocketClient {
  let ws: WebSocket | null = null;
  let closedByClient = false;
  let reconnectAttempts = 0;
  let hasConnectedOnce = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pongTimer: ReturnType<typeof setTimeout> | null = null;

  const clearPongTimer = () => {
    if (pongTimer) {
      clearTimeout(pongTimer);
      pongTimer = null;
    }
  };

  const clearTimers = () => {
    clearPongTimer();
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closedByClient) return;
    const baseDelay = Math.min(1000 * 2 ** reconnectAttempts, 15000);
    const jitter = Math.floor(Math.random() * 400);
    reconnectAttempts += 1;
    options.onStatusChange?.("reconnecting");
    reconnectTimer = setTimeout(() => {
      connect();
    }, baseDelay + jitter);
  };

  const connect = () => {
    if (closedByClient || typeof window === "undefined") return;
    clearTimers();
    options.onStatusChange?.(hasConnectedOnce ? "reconnecting" : "connecting");

    const url = buildChatWebSocketUrl({
      tenantId: options.tenantId,
      visitorId: options.visitorId,
      conversationId: options.conversationId,
    });

    const socket = new WebSocket(url);
    ws = socket;

    // Called when a ping got no reply in time. A half-dead socket may never
    // fire onclose on its own, so detach its handlers, close it, and reconnect
    // ourselves instead of waiting.
    const handleHeartbeatTimeout = () => {
      if (ws !== socket) return;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      clearTimers();
      ws = null;
      try {
        socket.close(4000, "Heartbeat timeout");
      } catch {
        // Ignore close errors
      }
      scheduleReconnect();
    };

    socket.onopen = () => {
      if (closedByClient) {
        socket.close(1000);
        return;
      }
      const wasReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      reconnectAttempts = 0;
      options.onStatusChange?.("connected");

      pingTimer = setInterval(() => {
        if (socket.readyState !== WebSocket.OPEN) return;
        socket.send(JSON.stringify({ action: "ping" }));
        if (!pongTimer) {
          pongTimer = setTimeout(handleHeartbeatTimeout, PONG_TIMEOUT_MS);
        }
      }, PING_INTERVAL_MS);

      if (wasReconnect) {
        options.onReconnect?.();
      }
    };

    socket.onmessage = (event) => {
      // Any message from the server (pong or otherwise) proves the line is alive.
      clearPongTimer();
      try {
        const msg = JSON.parse(event.data) as ChatWsEventEnvelope;
        const data = msg.data || {};

        switch (msg.event) {
          case "connection.ready": {
            const statuses = (data.conversation_statuses || {}) as Record<
              string,
              ConversationLiveStatus
            >;
            options.onReady?.(statuses);
            break;
          }
          case "message.created": {
            const convId = msg.conversation_id;
            if (convId && data.message) {
              options.onMessageCreated?.(convId, {
                message: data.message as ApiMessage,
                products: Array.isArray(data.products)
                  ? (data.products as ProductCard[])
                  : [],
                routing:
                  (data.routing as WsMessageCreatedData["routing"]) ?? null,
              });
            }
            break;
          }
          case "conversation.created": {
            if (data.conversation) {
              options.onConversationCreated?.({
                conversation: data.conversation as ConversationSummary,
                status:
                  (data.status as ConversationLiveStatus | undefined) ||
                  "active",
              });
            }
            break;
          }
          case "conversation.status_updated": {
            if (data.conversation_id && data.status) {
              options.onConversationStatusUpdated?.({
                conversation_id: String(data.conversation_id),
                status: data.status as ConversationLiveStatus,
                updated_at: data.updated_at
                  ? String(data.updated_at)
                  : undefined,
              });
            }
            break;
          }
          case "error": {
            if (msg.detail) {
              options.onError?.(msg.detail);
            }
            break;
          }
          default:
            break;
        }
      } catch {
        // Ignore malformed frames
      }
    };

    socket.onclose = (event) => {
      clearTimers();
      if (ws === socket) {
        ws = null;
      }
      if (closedByClient || TERMINAL_CLOSE_CODES.has(event.code)) {
        options.onStatusChange?.("disconnected");
        return;
      }
      scheduleReconnect();
    };

    socket.onerror = () => {
      // Browser fires onclose immediately after onerror; reconnect handled in onclose
    };
  };

  connect();

  return {
    close: () => {
      closedByClient = true;
      clearTimers();
      if (ws) {
        try {
          ws.close(1000, "Component unmounted");
        } catch {
          // Ignore close errors
        }
        ws = null;
      }
    },
  };
}

