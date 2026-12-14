import type { ProductCard } from "@/lib/chat-api";

// "agent" = a human support agent who took over the chat
// "system" = notices like "A support agent joined the chat"
export type MessageRole = "user" | "assistant" | "agent" | "system";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: string;
  products?: ProductCard[];
}
