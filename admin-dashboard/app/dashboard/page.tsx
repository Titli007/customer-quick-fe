"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import StatCard from "@/components/dashboard/StatCard";
import {
  getTenant,
  getTenantConversations,
  getTenantKnowledge,
  getTenantTools,
  type AdminConversation,
  type TenantInfo,
} from "@/lib/admin-api";
import { getActiveTenantId } from "@/lib/admin-storage";
import { createAdminWebSocketClient } from "@/lib/admin-ws";

function formatShortDate(iso?: string | null): string {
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

export default function DashboardOverviewPage() {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [conversations, setConversations] = useState<AdminConversation[]>([]);
  const [knowledgeCount, setKnowledgeCount] = useState(0);
  const [toolsCount, setToolsCount] = useState(0);
  const [enabledToolsCount, setEnabledToolsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const tenantId = getActiveTenantId();

    Promise.all([
      getTenant(tenantId),
      getTenantConversations(tenantId),
      getTenantKnowledge(tenantId),
      getTenantTools(tenantId),
    ])
      .then(([tenantData, convData, knowledgeData, toolsData]) => {
        if (!active) return;
        setTenant(tenantData);
        setConversations(convData);
        setKnowledgeCount(knowledgeData.length);
        setToolsCount(toolsData.length);
        setEnabledToolsCount(toolsData.filter((t) => t.enabled).length);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to connect to CustomerQuick API.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const tenantId = getActiveTenantId();

    const client = createAdminWebSocketClient({
      tenantId,
      onConversationCreated: (payload) => {
        if (!active) return;
        const created = payload.conversation;
        setConversations((prev) => {
          if (prev.some((c) => c.conversation_id === created.conversation_id)) {
            return prev;
          }
          return [created, ...prev];
        });
      },
      onReconnect: () => {
        getTenantConversations(tenantId)
          .then((data) => {
            if (active) setConversations(data);
          })
          .catch(() => {
            // Keep existing dashboard conversations on transient error
          });
      },
    });

    return () => {
      active = false;
      client.close();
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {tenant
              ? `${tenant.tenant_name} (${tenant.tenant_id})`
              : "Overview of your store conversations, knowledge, and tools."}
          </p>
        </div>

        <Link
          href="/dashboard/conversations"
          className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          View All Conversations
        </Link>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Real Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Conversations"
          value={loading ? "—" : String(conversations.length)}
          change={tenant?.tenant_id || "Tenant"}
          tone="indigo"
        />
        <StatCard
          label="Knowledge Docs"
          value={loading ? "—" : String(knowledgeCount)}
          change="Saved"
          tone="emerald"
        />
        <StatCard
          label="AI Tools"
          value={loading ? "—" : `${enabledToolsCount} / ${toolsCount}`}
          change="Enabled"
          tone="slate"
        />
      </div>

      {/* Recent Conversations */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Conversations
          </h2>
          <Link
            href="/dashboard/conversations"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Open Conversations →
          </Link>
        </div>

        <div className="divide-y divide-slate-100">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">
              Loading conversations...
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">
              No conversations yet for this tenant.
            </div>
          ) : (
            conversations.slice(0, 6).map((conv) => (
              <Link
                key={conv.conversation_id}
                href={`/dashboard/conversations/${conv.conversation_id}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {conv.conversation_name ||
                      `Chat-${conv.visitor_id.slice(0, 8)}`}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                    Visitor: {conv.visitor_id}
                  </p>
                </div>

                <span className="shrink-0 text-xs text-slate-400">
                  {formatShortDate(conv.created_at)}
                </span>
              </Link>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
