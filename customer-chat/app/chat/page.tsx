"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createConversation,
  getVisitorConversations,
} from "@/lib/chat-api";
import {
  chatPath,
  getOrCreateVisitorId,
  getStoredVisitorId,
  resolveTenantId,
} from "@/lib/chat-storage";

const inflightInit = new Map<string, Promise<string>>();

async function resolveOrCreateConversation(
  tenantId: string,
  visitorId: string,
  checkExisting: boolean,
): Promise<string> {
  const key = `${tenantId}:${visitorId}`;
  const pending = inflightInit.get(key);
  if (pending) return pending;

  const task = (async () => {
    if (checkExisting) {
      const existingConversations = await getVisitorConversations(
        tenantId,
        visitorId,
      );
      if (existingConversations.length > 0) {
        return existingConversations[0].conversation_id;
      }
    }

    const created = await createConversation(tenantId, visitorId);
    return created.conversation_id;
  })().finally(() => {
    inflightInit.delete(key);
  });

  inflightInit.set(key, task);
  return task;
}

export default function ChatIndexPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function initSession() {
      try {
        setError(null);
        const tenantId = resolveTenantId(
          new URLSearchParams(window.location.search).get("tenant"),
        );
        const existingVisitorId = getStoredVisitorId();
        const visitorId = existingVisitorId || getOrCreateVisitorId();
        const conversationId = await resolveOrCreateConversation(
          tenantId,
          visitorId,
          Boolean(existingVisitorId),
        );
        if (active) {
          router.replace(chatPath(conversationId, tenantId));
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to connect to the CustomerQuick backend.",
          );
        }
      }
    }

    initSession();
    return () => {
      active = false;
    };
  }, [router, attempt]);

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm">
          CQ
        </div>
        <h1 className="text-lg font-semibold text-slate-900">CustomerQuick</h1>

        {error ? (
          <div className="mt-3 space-y-4">
            <p className="text-sm text-rose-600">{error}</p>
            <button
              type="button"
              onClick={() => setAttempt((prev) => prev + 1)}
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              Retry
            </button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            Starting your support chat session...
          </p>
        )}
      </div>
    </main>
  );
}
