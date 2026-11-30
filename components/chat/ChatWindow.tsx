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
  DEFAULT_TENANT_ID,
  getOrCreateVisitorId,
} from "@/lib/chat-storage";

interface ChatWindowProps {
  conversationId: string;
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
  const role: MessageRole = msg.role === "user" ? "user" : "assistant";
  return {
    id: msg.message_id,
    role,
    content: msg.content,
    timestamp: formatTimestamp(msg.created_at),
    products: role === "assistant" && products?.length ? products : undefined,
  };
}

export default function ChatWindow({ conversationId }: ChatWindowProps) {
  const router = useRouter();
  const [visitorId, setVisitorId] = useState<string>("");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSending, setIsSending] = useState<boolean>(false);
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
        getVisitorConversations(DEFAULT_TENANT_ID, currentVisitorId),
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
  }, [conversationId]);

  const handleNewConversation = async () => {
    if (isCreatingConvo) return;
    setIsCreatingConvo(true);
    setError(null);

    try {
      const activeVisitorId = visitorId || getOrCreateVisitorId();
      const created = await createConversation(
        DEFAULT_TENANT_ID,
        activeVisitorId,
      );
      router.push(`/chat/${created.conversation_id}`);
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
      const savedUser = mapApiMessage(response.user_message);
      const savedAssistant = mapApiMessage(
        response.ai_response,
        response.products,
      );

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        savedUser,
        savedAssistant,
      ]);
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
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Online
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Tenant: {DEFAULT_TENANT_ID}
              {visitorId ? ` • Visitor: ${visitorId.slice(0, 8)}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {conversations.length > 1 && (
            <select
              aria-label="Select conversation"
              value={conversationId}
              onChange={(e) => router.push(`/chat/${e.target.value}`)}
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
        isSending={isSending}
      />

      {/* Input Bar */}
      <MessageInput
        onSend={handleSend}
        disabled={isLoading || isSending || isCreatingConvo}
      />
    </section>
  );
}
