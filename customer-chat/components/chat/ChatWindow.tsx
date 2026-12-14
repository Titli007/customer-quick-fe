"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import MessageInput from "./MessageInput";
import MessageList from "./MessageList";
import type { ChatMessage, MessageRole } from "./types";
import {
  createConversation,
  getConversationMessages,
  getVisitorConversations,
  sendConversationMessage,
  type ApiMessage,
  type ConversationSummary,
  type ProductCard,
} from "@/lib/chat-api";
import {
  chatPath,
  getOrCreateVisitorId,
} from "@/lib/chat-storage";
import {
  createChatWebSocketClient,
  type ConversationLiveStatus,
  type WsConnectionStatus,
} from "@/lib/chat-ws";

interface ChatWindowProps {
  conversationId: string;
  tenantId: string;
}

function formatTimestamp(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mapApiMessage(
  msg: ApiMessage,
  products?: ProductCard[],
): ChatMessage {
  const role: MessageRole =
    msg.role === "user" || msg.role === "agent" || msg.role === "system"
      ? msg.role
      : "assistant";
  return {
    id: msg.message_id,
    role,
    content: msg.content,
    timestamp: formatTimestamp(msg.created_at),
    products: role === "assistant" && products?.length ? products : undefined,
  };
}

function upsertChatMessage(
  prev: ChatMessage[],
  incoming: ChatMessage,
): ChatMessage[] {
  const existingIdx = prev.findIndex((m) => m.id === incoming.id);
  if (existingIdx !== -1) {
    const next = [...prev];
    const existing = next[existingIdx];
    next[existingIdx] = {
      ...existing,
      ...incoming,
      products: incoming.products?.length ? incoming.products : existing.products,
    };
    return next;
  }

  if (incoming.role === "user") {
    const tempIdx = prev.findIndex(
      (m) => m.id.startsWith("temp-user-") && m.content === incoming.content,
    );
    if (tempIdx !== -1) {
      const next = [...prev];
      next[tempIdx] = incoming;
      return next;
    }
  }

  return [...prev, incoming];
}

export default function ChatWindow({
  conversationId,
  tenantId,
}: ChatWindowProps) {
  const router = useRouter();
  const [visitorId, setVisitorId] = useState<string>("");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isRemoteAiResponding, setIsRemoteAiResponding] =
    useState<boolean>(false);
  const [conversationStatus, setConversationStatus] =
    useState<ConversationLiveStatus>("active");
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>("connecting");
  const [isCreatingConvo, setIsCreatingConvo] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadConversationData() {
      setIsLoading(true);
      setError(null);

      const currentVisitorId = getOrCreateVisitorId();
      if (active) {
        setVisitorId(currentVisitorId);
      }

      const [messagesResult, convosResult] = await Promise.allSettled([
        getConversationMessages(conversationId),
        getVisitorConversations(tenantId, currentVisitorId),
      ]);

      if (!active) return;

      if (messagesResult.status === "fulfilled") {
        setMessages(messagesResult.value.map((m) => mapApiMessage(m)));
      } else {
        setMessages([]);
        setError(
          messagesResult.reason instanceof Error
            ? messagesResult.reason.message
            : "Failed to load conversation messages.",
        );
      }

      if (convosResult.status === "fulfilled") {
        setConversations(convosResult.value);
      }

      setIsLoading(false);
    }

    loadConversationData();
    return () => {
      active = false;
    };
  }, [conversationId, tenantId]);

  useEffect(() => {
    if (!visitorId || !conversationId) return;

    const client = createChatWebSocketClient({
      tenantId,
      visitorId,
      conversationId,
      onStatusChange: setWsStatus,
      onReady: (initialStatuses) => {
        const status = initialStatuses[conversationId] || "active";
        setConversationStatus(status);
        setIsRemoteAiResponding(status === "ai_responding");
      },
      onMessageCreated: (eventConvId, payload) => {
        if (eventConvId !== conversationId) return;
        const incoming = mapApiMessage(payload.message, payload.products);
        setMessages((prev) => upsertChatMessage(prev, incoming));
        if (incoming.role === "assistant") {
          setIsRemoteAiResponding(false);
        }
      },
      onConversationCreated: (payload) => {
        const created = payload.conversation;
        setConversations((prev) => {
          if (
            prev.some((c) => c.conversation_id === created.conversation_id)
          ) {
            return prev;
          }
          return [created, ...prev];
        });
      },
      onConversationStatusUpdated: (payload) => {
        if (payload.conversation_id !== conversationId) return;
        setConversationStatus(payload.status);
        setIsRemoteAiResponding(payload.status === "ai_responding");
      },
      onReconnect: () => {
        getConversationMessages(conversationId)
          .then((latest) => {
            setMessages((prev) => {
              let merged = prev;
              for (const m of latest) {
                merged = upsertChatMessage(merged, mapApiMessage(m));
              }
              return merged;
            });
          })
          .catch(() => {
            // Keep existing messages if reconnect sync fails
          });
      },
      onError: (detail) => {
        setError(detail);
      },
    });

    return () => {
      client.close();
    };
  }, [visitorId, conversationId, tenantId]);

  const handleNewConversation = async () => {
    if (isCreatingConvo) return;
    setIsCreatingConvo(true);
    setError(null);

    try {
      const activeVisitorId = visitorId || getOrCreateVisitorId();
      const created = await createConversation(
        tenantId,
        activeVisitorId,
      );
      router.push(chatPath(created.conversation_id, tenantId));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create a new conversation.",
      );
    } finally {
      setIsCreatingConvo(false);
    }
  };

  const handleSend = async (content: string) => {
    const tempId = `temp-user-${Date.now()}`;
    const optimisticUserMessage: ChatMessage = {
      id: tempId,
      role: "user",
      content,
      timestamp: formatTimestamp(),
    };

    setError(null);
    setMessages((prev) => [...prev, optimisticUserMessage]);
    setIsSending(true);

    try {
      const response = await sendConversationMessage(conversationId, content);
      console.log("this this this", response)
      const savedUser = mapApiMessage(response.user_message);
      const aiResponse = response.ai_response;
      if (!aiResponse) {
        // A human agent has the chat: their reply will arrive over the WebSocket
        console.log("[handoff] no AI reply, a human agent is handling this chat");
      }

      setMessages((prev) => {
        let next = upsertChatMessage(prev, savedUser);
        if (aiResponse) {
          next = upsertChatMessage(
            next,
            mapApiMessage(aiResponse, response.products),
          );
        }
        return next;
      });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setError(
        err instanceof Error
          ? err.message
          : "Failed to send message. Please try again.",
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section
      aria-label="CustomerQuick Chat"
      className="flex h-screen w-full flex-col overflow-hidden bg-white shadow-xl sm:h-[700px] sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-slate-200"
    >
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm">
            CQ
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-slate-900">
                CustomerQuick
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  wsStatus === "connected"
                    ? "bg-emerald-50 text-emerald-700"
                    : wsStatus === "reconnecting" || wsStatus === "connecting"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsStatus === "connected"
                      ? "bg-emerald-500"
                      : wsStatus === "reconnecting" ||
                          wsStatus === "connecting"
                        ? "animate-pulse bg-amber-500"
                        : "bg-slate-400"
                  }`}
                />
                {wsStatus === "connected"
                  ? "Live"
                  : wsStatus === "reconnecting"
                    ? "Reconnecting..."
                    : wsStatus === "connecting"
                      ? "Connecting..."
                      : "Offline"}
              </span>
              {conversationStatus === "resolved" && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  Resolved
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Tenant: {tenantId}
              {visitorId ? ` • Visitor: ${visitorId.slice(0, 8)}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {conversations.length > 1 && (
            <select
              aria-label="Select conversation"
              value={conversationId}
              onChange={(e) => router.push(chatPath(e.target.value, tenantId))}
              className="max-w-[160px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              {conversations.map((conv, idx) => (
                <option key={conv.conversation_id} value={conv.conversation_id}>
                  {conv.conversation_name || `Chat ${idx + 1}`} (
                  {conv.conversation_id.slice(0, 6)})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleNewConversation}
            disabled={isCreatingConvo}
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCreatingConvo ? "Creating..." : "+ New Chat"}
          </button>
        </div>
      </header>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 sm:px-6"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-medium underline hover:text-rose-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Scrollable Messages */}
      <MessageList
        messages={messages}
        isLoading={isLoading}
        isSending={isSending || isRemoteAiResponding}
      />

      {/* Input Bar */}
      <MessageInput
        onSend={handleSend}
        disabled={isLoading || isSending || isCreatingConvo}
      />
    </section>
  );
}
