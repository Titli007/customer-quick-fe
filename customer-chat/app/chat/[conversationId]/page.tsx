import ChatWindow from "@/components/chat/ChatWindow";
import { resolveTenantId } from "@/lib/chat-storage";

interface ConversationPageProps {
  params: Promise<{ conversationId: string }>;
  searchParams: Promise<{ tenant?: string | string[] }>;
}

export default async function ConversationChatPage({
  params,
  searchParams,
}: ConversationPageProps) {
  const { conversationId } = await params;
  const { tenant } = await searchParams;
  const tenantId = resolveTenantId(tenant);

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 p-0 sm:p-4 md:p-6">
      <ChatWindow conversationId={conversationId} tenantId={tenantId} />
    </main>
  );
}

