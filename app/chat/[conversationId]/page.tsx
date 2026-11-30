import ChatWindow from "@/components/chat/ChatWindow";

interface ConversationPageProps {
  params: Promise<{ conversationId: string }>;
}

export default async function ConversationChatPage({
  params,
}: ConversationPageProps) {
  const { conversationId } = await params;

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 p-0 sm:p-4 md:p-6">
      <ChatWindow conversationId={conversationId} />
    </main>
  );
}

