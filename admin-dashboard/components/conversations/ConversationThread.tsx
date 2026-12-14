"use client";

import { useEffect, useRef, useState } from "react";
import MarkdownContent from "./MarkdownContent";
import {
  getConversationMessages,
  releaseConversation,
  sendAgentMessage,
  takeOverConversation,
  type AdminConversation,
  type AdminMessage,
} from "@/lib/admin-api";
import { getActiveTenantId } from "@/lib/admin-storage";
import type {
  AdminWsMessageCreatedData,
  ConversationLiveStatus,
} from "@/lib/admin-ws";

interface ConversationThreadProps {
  conversation: AdminConversation;
  liveEvents?: AdminWsMessageCreatedData[];
  liveStatus?: ConversationLiveStatus;
  reconnectTick?: number;
  onUpdateStatus?: (status: "active" | "resolved") => void;
  /** Called after Take over / Leave succeeds, so the list can show it too */
  onHandledByChange?: (handledBy: string) => void;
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

function mergeAdminMessages(
  prev: AdminMessage[],
  incomingList: AdminMessage[],
): AdminMessage[] {
  if (incomingList.length === 0) return prev;
  const next = [...prev];
  const indexById = new Map<string, number>();
  next.forEach((m, idx) => indexById.set(m.message_id, idx));

  for (const incoming of incomingList) {
    const existingIdx = indexById.get(incoming.message_id);
    if (existingIdx !== undefined) {
      next[existingIdx] = incoming;
    } else {
      indexById.set(incoming.message_id, next.length);
      next.push(incoming);
    }
  }
  return next;
}

export default function ConversationThread({
  conversation,
  liveEvents = [],
  liveStatus = "active",
  reconnectTick = 0,
  onUpdateStatus,
  onHandledByChange,
}: ConversationThreadProps) {
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [productsByMessageId, setProductsByMessageId] = useState<
    Record<string, Array<Record<string, unknown>>>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // --- Human takeover ---
  const isHumanHandling = conversation.handled_by === "human";
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);

  const tenantId = conversation.tenant_id || getActiveTenantId();

  const handleTakeOver = async () => {
    setHandoffBusy(true);
    setHandoffError(null);
    console.log("[handoff] take over clicked", conversation.conversation_id);
    try {
      const res = await takeOverConversation(tenantId, conversation.conversation_id);
      console.log("[handoff] take over response", res);
      onHandledByChange?.("human");
    } catch (err) {
      console.error("[handoff] take over failed", err);
      setHandoffError(err instanceof Error ? err.message : "Take over failed.");
    } finally {
      setHandoffBusy(false);
    }
  };

  const handleLeave = async () => {
    setHandoffBusy(true);
    setHandoffError(null);
    console.log("[handoff] leave clicked", conversation.conversation_id);
    try {
      const res = await releaseConversation(tenantId, conversation.conversation_id);
      console.log("[handoff] leave response", res);
      onHandledByChange?.("ai");
    } catch (err) {
      console.error("[handoff] leave failed", err);
      setHandoffError(err instanceof Error ? err.message : "Leave failed.");
    } finally {
      setHandoffBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = reply.trim();
    if (!text) return;
    setSendingReply(true);
    setHandoffError(null);
    try {
      const saved = await sendAgentMessage(tenantId, conversation.conversation_id, text);
      console.log("[handoff] agent reply saved", saved);
      setMessages((prev) => mergeAdminMessages(prev, [saved]));
      setReply("");
    } catch (err) {
      console.error("[handoff] agent reply failed", err);
      setHandoffError(err instanceof Error ? err.message : "Failed to send reply.");
    } finally {
      setSendingReply(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getConversationMessages(conversation.conversation_id)
      .then((data) => {
        if (active) {
          setMessages((prev) => mergeAdminMessages(data, prev));
        }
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
  }, [conversation.conversation_id, reconnectTick]);

  useEffect(() => {
    if (liveEvents.length === 0) return;

    const incomingMessages = liveEvents
      .map((ev) => ev.message)
      .filter((m) => m.conversation_id === conversation.conversation_id);

    if (incomingMessages.length > 0) {
      setMessages((prev) => mergeAdminMessages(prev, incomingMessages));
    }

    const withProducts = liveEvents.filter(
      (ev) =>
        ev.message.conversation_id === conversation.conversation_id &&
        ev.products &&
        ev.products.length > 0,
    );
    if (withProducts.length > 0) {
      setProductsByMessageId((prev) => {
        const next = { ...prev };
        for (const ev of withProducts) {
          if (ev.products) {
            next[ev.message.message_id] = ev.products;
          }
        }
        return next;
      });
    }
  }, [liveEvents, conversation.conversation_id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, liveStatus]);

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              {conversation.conversation_name || "Conversation"}
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                liveStatus === "ai_responding"
                  ? "bg-amber-50 text-amber-700"
                  : liveStatus === "resolved"
                    ? "bg-slate-100 text-slate-600"
                    : "bg-emerald-50 text-emerald-700"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  liveStatus === "ai_responding"
                    ? "animate-pulse bg-amber-500"
                    : liveStatus === "resolved"
                      ? "bg-slate-400"
                      : "bg-emerald-500"
                }`}
              />
              {liveStatus === "ai_responding"
                ? "AI responding..."
                : liveStatus === "resolved"
                  ? "Resolved"
                  : "Active"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Visitor ID: <span className="font-mono">{conversation.visitor_id}</span>
            {conversation.created_at
              ? ` • Started ${formatDateTime(conversation.created_at)}`
              : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isHumanHandling ? (
            <button
              type="button"
              disabled={handoffBusy}
              onClick={handleLeave}
              className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 transition hover:bg-violet-100 disabled:opacity-50"
            >
              {handoffBusy ? "Leaving..." : "Leave (back to AI)"}
            </button>
          ) : (
            <button
              type="button"
              disabled={handoffBusy}
              onClick={handleTakeOver}
              className="rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-violet-700 disabled:opacity-50"
            >
              {handoffBusy ? "Taking over..." : "Take over"}
            </button>
          )}
          {onUpdateStatus && (
            <button
              type="button"
              onClick={() =>
                onUpdateStatus(liveStatus === "resolved" ? "active" : "resolved")
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {liveStatus === "resolved" ? "Reopen" : "Mark Resolved"}
            </button>
          )}
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-600">
            {conversation.conversation_id}
          </span>
        </div>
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
            if (msg.role === "system") {
              return (
                <div key={msg.message_id} className="flex justify-center">
                  <span className="rounded-full bg-slate-200/70 px-3 py-1 text-[11px] font-medium text-slate-600">
                    {msg.content}
                  </span>
                </div>
              );
            }
            const isUser = msg.role === "user";
            const isAgent = msg.role === "agent";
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
                      : isAgent
                        ? "rounded-br-md bg-violet-600 text-white"
                        : "rounded-br-md bg-indigo-600 text-white"
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] opacity-80">
                    <span className="font-semibold">
                      {isUser ? "User" : isAgent ? "Agent" : "AI"}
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
                    <>
                      <MarkdownContent content={msg.content} variant="dark" />
                      {productsByMessageId[msg.message_id]?.length ? (
                        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-indigo-400/40 pt-2">
                          {productsByMessageId[msg.message_id].map((prod, idx) => (
                            <span
                              key={`${msg.message_id}-prod-${idx}`}
                              className="rounded-md bg-indigo-500/70 px-2 py-0.5 text-[11px] font-medium text-white"
                            >
                              {String(prod.title || "Product")}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
        {!loading && liveStatus === "ai_responding" && (
          <div className="flex flex-col items-end">
            <div className="rounded-2xl rounded-br-md bg-indigo-500/80 px-4 py-2.5 text-xs font-medium text-white shadow-2xs">
              AI is generating a response...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Human takeover reply box (only while this admin has taken over) */}
      {handoffError && (
        <div className="border-t border-rose-200 bg-rose-50 px-5 py-2 text-xs text-rose-700">
          {handoffError}
        </div>
      )}
      {isHumanHandling ? (
        <form
          onSubmit={handleSendReply}
          className="flex items-center gap-2 border-t border-slate-200 bg-white px-5 py-3"
        >
          <input
            type="text"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply to the customer as a human agent..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
          />
          <button
            type="submit"
            disabled={sendingReply || !reply.trim()}
            className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-700 disabled:opacity-50"
          >
            {sendingReply ? "Sending..." : "Send"}
          </button>
          <button
            type="button"
            disabled={handoffBusy}
            onClick={handleLeave}
            className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-medium text-violet-700 transition hover:bg-violet-100 disabled:opacity-50"
          >
            {handoffBusy ? "Leaving..." : "Leave"}
          </button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-2.5">
          <span className="text-xs text-slate-500">
            The AI is answering this chat.
          </span>
          <button
            type="button"
            disabled={handoffBusy}
            onClick={handleTakeOver}
            className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-violet-700 disabled:opacity-50"
          >
            {handoffBusy ? "Taking over..." : "Take over"}
          </button>
        </div>
      )}
    </div>
  );
}
