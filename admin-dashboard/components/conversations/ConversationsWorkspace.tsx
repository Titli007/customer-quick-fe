"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import ConversationThread from "./ConversationThread";
import {
  getTenantConversations,
  type AdminConversation,
} from "@/lib/admin-api";
import { getActiveTenantId } from "@/lib/admin-storage";
import {
  createAdminWebSocketClient,
  type AdminWebSocketClient,
  type AdminWsMessageCreatedData,
  type ConversationLiveStatus,
  type WsConnectionStatus,
} from "@/lib/admin-ws";

interface ConversationsWorkspaceProps {
  activeConversationId?: string;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export default function ConversationsWorkspace({
  activeConversationId,
}: ConversationsWorkspaceProps) {
  const [conversations, setConversations] = useState<AdminConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>("connecting");
  const [statusByConversation, setStatusByConversation] = useState<
    Record<string, ConversationLiveStatus>
  >({});
  const [liveEventsByConv, setLiveEventsByConv] = useState<
    Record<string, AdminWsMessageCreatedData[]>
  >({});
  const [reconnectTick, setReconnectTick] = useState(0);

  const wsClientRef = useRef<AdminWebSocketClient | null>(null);
  const prevSubscribedRef = useRef<string | undefined>(undefined);
  const conversationsRef = useRef<AdminConversation[]>([]);
  conversationsRef.current = conversations;

  useEffect(() => {
    let active = true;
    const tenantId = getActiveTenantId();

    const loadConversations = () => {
      getTenantConversations(tenantId)
        .then((data) => {
          if (active) setConversations(data);
        })
        .catch((err) => {
          if (active) {
            setError(
              err instanceof Error
                ? err.message
                : "Failed to load conversations.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    loadConversations();

    const client = createAdminWebSocketClient({
      tenantId,
      conversationId: activeConversationId,
      onStatusChange: (status) => {
        if (active) setWsStatus(status);
      },
      onReady: (initialStatuses) => {
        if (!active) return;
        setStatusByConversation((prev) => ({ ...initialStatuses, ...prev }));
      },
      onConversationCreated: (payload) => {
        if (!active) return;
        const created = payload.conversation;
        setConversations((prev) => {
          if (prev.some((c) => c.conversation_id === created.conversation_id)) {
            return prev;
          }
          return [created, ...prev];
        });
        setStatusByConversation((prev) => ({
          ...prev,
          [created.conversation_id]: payload.status || "active",
        }));
      },
      onConversationStatusUpdated: (payload) => {
        if (!active) return;
        setStatusByConversation((prev) => ({
          ...prev,
          [payload.conversation_id]: payload.status,
        }));
      },
      onMessageCreated: (convId, payload) => {
        if (!active) return;
        setLiveEventsByConv((prev) => {
          const existing = prev[convId] || [];
          if (
            existing.some(
              (ev) => ev.message.message_id === payload.message.message_id,
            )
          ) {
            return prev;
          }
          return {
            ...prev,
            [convId]: [...existing, payload],
          };
        });

        // If message arrived for a conversation created just before WS attached, refresh list
        if (
          !conversationsRef.current.some((c) => c.conversation_id === convId)
        ) {
          loadConversations();
        }
      },
      onReconnect: () => {
        if (!active) return;
        setReconnectTick((t) => t + 1);
        loadConversations();
      },
      onError: (detail) => {
        if (active) setError(detail);
      },
    });

    wsClientRef.current = client;
    prevSubscribedRef.current = activeConversationId;

    return () => {
      active = false;
      wsClientRef.current = null;
      client.close();
    };
  }, []);

  useEffect(() => {
    const client = wsClientRef.current;
    if (!client) return;

    const prevId = prevSubscribedRef.current;
    if (prevId && prevId !== activeConversationId) {
      client.unsubscribe(prevId);
    }
    if (activeConversationId && activeConversationId !== prevId) {
      client.subscribe(activeConversationId);
    }
    prevSubscribedRef.current = activeConversationId;
  }, [activeConversationId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (conv) =>
        (conv.conversation_name || "").toLowerCase().includes(q) ||
        conv.visitor_id.toLowerCase().includes(q) ||
        conv.conversation_id.toLowerCase().includes(q),
    );
  }, [conversations, search]);

  const activeConversation = conversations.find(
    (c) => c.conversation_id === activeConversationId,
  );

  return (
    <div className="grid min-h-[calc(100vh-8.5rem)] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs lg:grid-cols-12">
      {/* Left Pane: Conversation List */}
      <div
        className={`flex flex-col border-b border-slate-200 lg:col-span-4 lg:border-b-0 lg:border-r ${
          activeConversationId ? "hidden lg:flex" : "flex"
        }`}
      >
        <div className="border-b border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-slate-900">
                Conversations
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  wsStatus === "connected"
                    ? "bg-emerald-50 text-emerald-700"
                    : wsStatus === "reconnecting" || wsStatus === "connecting"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-slate-100 text-slate-500"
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
                    ? "Reconnecting"
                    : wsStatus === "connecting"
                      ? "Connecting"
                      : "Offline"}
              </span>
            </div>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              {filtered.length}
            </span>
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">
              Loading conversations...
            </div>
          ) : error ? (
            <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {error}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">
              No conversations found.
            </div>
          ) : (
            filtered.map((conv) => {
              const isSelected = conv.conversation_id === activeConversationId;
              const title =
                conv.conversation_name ||
                `Chat-${conv.visitor_id.slice(0, 8)}`;
              const liveStatus =
                statusByConversation[conv.conversation_id] || "active";

              return (
                <Link
                  key={conv.conversation_id}
                  href={`/dashboard/conversations/${conv.conversation_id}`}
                  className={`block p-4 transition ${
                    isSelected ? "bg-indigo-50/70" : "hover:bg-slate-50/90"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {title}
                        </p>
                        {liveStatus === "ai_responding" ? (
                          <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                            AI replying
                          </span>
                        ) : liveStatus === "resolved" ? (
                          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            Resolved
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                        Visitor: {conv.visitor_id}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatShortDate(conv.created_at)}
                    </span>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: Selected Thread */}
      <div className="flex flex-col lg:col-span-8">
        {activeConversation ? (
          <>
            <div className="border-b border-slate-200 px-4 py-2 lg:hidden">
              <Link
                href="/dashboard/conversations"
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                ← Back to conversations
              </Link>
            </div>
            <ConversationThread
              key={activeConversation.conversation_id}
              conversation={activeConversation}
              liveEvents={
                liveEventsByConv[activeConversation.conversation_id] || []
              }
              liveStatus={
                statusByConversation[activeConversation.conversation_id] ||
                "active"
              }
              reconnectTick={reconnectTick}
              onUpdateStatus={(status) => {
                wsClientRef.current?.updateConversationStatus(
                  activeConversation.conversation_id,
                  status,
                );
              }}
            />
          </>
        ) : activeConversationId && !loading ? (
          <div className="flex h-full min-h-[360px] flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              Conversation not found for this tenant.
            </p>
            <Link
              href="/dashboard/conversations"
              className="mt-3 text-xs font-medium text-indigo-600 hover:underline"
            >
              View all conversations
            </Link>
          </div>
        ) : (
          <div className="flex h-full min-h-[360px] flex-col items-center justify-center p-8 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              Select a conversation
            </h2>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              Choose a conversation from the left list to view all user and AI
              messages.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
