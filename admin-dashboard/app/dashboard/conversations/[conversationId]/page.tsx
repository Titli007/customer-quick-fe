"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import ConversationsWorkspace from "@/components/conversations/ConversationsWorkspace";

function ConversationDetailInner() {
  const params = useParams<{ conversationId: string }>();
  const conversationId =
    typeof params?.conversationId === "string"
      ? params.conversationId
      : undefined;

  return <ConversationsWorkspace activeConversationId={conversationId} />;
}

export default function ConversationDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading conversation...
        </div>
      }
    >
      <ConversationDetailInner />
    </Suspense>
  );
}

