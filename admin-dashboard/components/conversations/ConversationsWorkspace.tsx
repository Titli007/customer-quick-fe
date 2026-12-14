"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import ConversationThread from "./ConversationThread";
import {
  getTenantConversations,
  listTenants,
  type AdminConversation,
  type TenantInfo,
} from "@/lib/admin-api";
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
  const [statusByConversation, setStatusByConversation] = useState<
    Record<string, ConversationLiveStatus>
  >({});
  const [liveEventsByConv, setLiveEventsByConv] = useState<
    Record<string, AdminWsMessageCreatedData[]>
  >({});
  const [reconnectTick, setReconnectTick] = useState(0);
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [tenantFilter, setTenantFilter] = useState<string>("all");
  const [wsStatusByTenant, setWsStatusByTenant] = useState<
    Record<string, WsConnectionStatus>
  >({});

  // One admin socket per tenant (the backend scopes admin sockets by tenant)
  const wsClientsRef = useRef<Record<string, AdminWebSocketClient>>({});
  const prevSubscribedRef = useRef<
    { conversationId: string; tenantId: string } | undefined
  >(undefined);
  const conversationsRef = useRef<AdminConversation[]>([]);
  conversationsRef.current = conversations;

  useEffect(() => {
    let active = true;

    const sortNewestFirst = (list: AdminConversation[]) =>
      [...list].sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() -
          new Date(a.created_at || 0).getTime(),
      );

    // Load the conversations of every tenant and merge them into one list
    const loadConversations = (tenantIds: string[]) => {
      Promise.allSettled(tenantIds.map((id) => getTenantConversations(id)))
        .then((results) => {
          if (!active) return;
          const merged: AdminConversation[] = [];
          results.forEach((r, idx) => {
            if (r.status === "fulfilled") {
              merged.push(
                ...r.value.map((c) => ({
                  ...c,
                  tenant_id: c.tenant_id || tenantIds[idx],
                })),
              );
            }
          });
          setConversations(sortNewestFirst(merged));
          if (results.every((r) => r.status === "rejected") && tenantIds.length) {
            setError("Failed to load conversations.");
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    const connectTenant = (tenantId: string, allTenantIds: string[]) =>
      createAdminWebSocketClient({
        tenantId,
        onStatusChange: (status) => {
          if (active) {
            setWsStatusByTenant((prev) => ({ ...prev, [tenantId]: status }));
          }
        },
        onReady: (initialStatuses) => {
          if (!active) return;
          setStatusByConversation((prev) => ({ ...initialStatuses, ...prev }));
        },
        onConversationCreated: (payload) => {
          if (!active) return;
          const created = {
            ...payload.conversation,
            tenant_id: payload.conversation.tenant_id || tenantId,
          };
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
            return { ...prev, [convId]: [...existing, payload] };
          });
          if (
            !conversationsRef.current.some((c) => c.conversation_id === convId)
          ) {
            loadConversations(allTenantIds);
          }
        },
        onReconnect: () => {
          if (!active) return;
          setReconnectTick((t) => t + 1);
          loadConversations(allTenantIds);
        },
        onError: (detail) => {
          if (active) setError(detail);
        },
      });

    listTenants()
      .then((list) => {
        if (!active) return;
        setTenants(list);
        const ids = list.map((t) => t.tenant_id);
        loadConversations(ids);
        for (const id of ids) {
          wsClientsRef.current[id] = connectTenant(id, ids);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load tenants.");
        setLoading(false);
      });

    return () => {
      active = false;
      for (const client of Object.values(wsClientsRef.current)) client.close();
      wsClientsRef.current = {};
    };
  }, []);

  // Subscribe the open chat on the socket of the tenant it belongs to
  const activeTenantId = conversations.find(
    (c) => c.conversation_id === activeConversationId,
  )?.tenant_id;

  useEffect(() => {
    const prev = prevSubscribedRef.current;
    const next =
      activeConversationId && activeTenantId
        ? { conversationId: activeConversationId, tenantId: activeTenantId }
        : undefined;
    if (
      prev?.conversationId === next?.conversationId &&
      prev?.tenantId === next?.tenantId
    ) {
      return;
    }
    if (prev) wsClientsRef.current[prev.tenantId]?.unsubscribe(prev.conversationId);
    if (next) wsClientsRef.current[next.tenantId]?.subscribe(next.conversationId);
    prevSubscribedRef.current = next;
  }, [activeConversationId, activeTenantId, tenants]);

  // One badge for all sockets: Live only when every tenant socket is connected
  const wsStatus: WsConnectionStatus = useMemo(() => {
    const values = Object.values(wsStatusByTenant);
    if (values.length === 0) return "connecting";
    if (values.every((v) => v === "connected")) return "connected";
    if (values.some((v) => v === "reconnecting")) return "reconnecting";
    if (values.some((v) => v === "connecting")) return "connecting";
    return values.some((v) => v === "connected") ? "connected" : values[0];
  }, [wsStatusByTenant]);

  const tenantNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of tenants) map[t.tenant_id] = t.tenant_name || t.tenant_id;
    return map;
  }, [tenants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byTenant =
      tenantFilter === "all"
        ? conversations
        : conversations.filter((c) => c.tenant_id === tenantFilter);
    if (!q) return byTenant;
    return byTenant.filter(
      (conv) =>
        (tenantNameById[conv.tenant_id || ""] || "").toLowerCase().includes(q) ||
        (conv.conversation_name || "").toLowerCase().includes(q) ||
        conv.visitor_id.toLowerCase().includes(q) ||
        conv.conversation_id.toLowerCase().includes(q),
    );
  }, [conversations, search, tenantFilter, tenantNameById]);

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

          {/* Tenant filter: all stores in one inbox, no switching */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[{ id: "all", name: "All stores" }, ...tenants.map((t) => ({
              id: t.tenant_id,
              name: t.tenant_name || t.tenant_id,
            }))].map((t) => {
              const count =
                t.id === "all"
                  ? conversations.length
                  : conversations.filter((c) => c.tenant_id === t.id).length;
              const selected = tenantFilter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTenantFilter(t.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    selected
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t.name}
                  <span className={selected ? "ml-1 text-indigo-100" : "ml-1 text-slate-400"}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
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
                        ) : conv.handled_by === "human" ? (
                          <span className="shrink-0 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                            Human
                          </span>
                        ) : liveStatus === "resolved" ? (
                          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            Resolved
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {tenantNameById[conv.tenant_id || ""] || conv.tenant_id || "Unknown store"}
                        </span>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {conv.visitor_id}
                        </p>
                      </div>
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
              onHandledByChange={(handledBy) => {
                const convId = activeConversation.conversation_id;
                setConversations((prev) =>
                  prev.map((c) =>
                    c.conversation_id === convId
                      ? { ...c, handled_by: handledBy }
                      : c,
                  ),
                );
              }}
              onUpdateStatus={(status) => {
                const tid = activeConversation.tenant_id || "";
                wsClientsRef.current[tid]?.updateConversationStatus(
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
