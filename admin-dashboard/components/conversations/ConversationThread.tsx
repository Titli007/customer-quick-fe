"use client";

import { useEffect, useState } from "react";
import MarkdownContent from "./MarkdownContent";
import {
  getConversationMessages,
  type AdminConversation,
  type AdminMessage,
} from "@/lib/admin-api";

interface ConversationThreadProps {
  conversation: AdminConversation;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ConversationThread({
  conversation,
}: ConversationThreadProps) {
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getConversationMessages(conversation.conversation_id)
      .then((data) => {
        if (active) setMessages(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load conversation messages.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [conversation.conversation_id]);

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {conversation.conversation_name || "Conversation"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Visitor ID: <span className="font-mono">{conversation.visitor_id}</span>
            {conversation.created_at
              ? ` • Started ${formatDateTime(conversation.created_at)}`
              : ""}
          </p>
        </div>

        <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-600">
          {conversation.conversation_id}
        </span>
      </div>

      {/* Message History */}
      <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-5">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Loading messages...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No messages in this conversation yet.
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.message_id}
                className={`flex flex-col ${
                  isUser ? "items-start" : "items-end"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-2xs ${
                    isUser
                      ? "rounded-bl-md border border-slate-200 bg-white text-slate-800"
                      : "rounded-br-md bg-indigo-600 text-white"
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] opacity-80">
                    <span className="font-semibold">
                      {isUser ? "User" : "AI"}
                    </span>
                    {msg.created_at && (
                      <>
                        <span>•</span>
                        <span>{formatDateTime(msg.created_at)}</span>
                      </>
                    )}
                  </div>
                  {isUser ? (
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  ) : (
                    <MarkdownContent content={msg.content} variant="dark" />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
