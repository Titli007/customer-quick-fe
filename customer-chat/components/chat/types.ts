import type { ProductCard } from "@/lib/chat-api";

export type MessageRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: string;
  products?: ProductCard[];
}
