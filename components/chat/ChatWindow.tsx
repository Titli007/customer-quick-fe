"use client";

import { useState } from "react";
import MessageInput from "./MessageInput";
import MessageList from "./MessageList";
import type { ChatMessage } from "./types";

const INITIAL_MOCK_MESSAGES: ChatMessage[] = [
  {
    id: "mock-1",
    role: "assistant",
    content: "Hello! Welcome to CustomerQuick support. How can I help you today?",
    timestamp: "10:00 AM",
  },
  {
    id: "mock-2",
    role: "user",
    content: "Hi, can you tell me about your glass storage containers?",
    timestamp: "10:01 AM",
  },
  {
    id: "mock-3",
    role: "assistant",
    content:
      "Sure! Our borosilicate glass containers come with airtight lids and protective silicone sleeves in multiple sizes. Let me know what size or color you are looking for.",
    timestamp: "10:01 AM",
  },
];

function formatCurrentTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ChatWindow() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MOCK_MESSAGES);

  const handleSend = (content: string) => {
    const timestamp = formatCurrentTime();

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content,
      timestamp,
    };

    const mockAssistantReply: ChatMessage = {
      id: `assistant-${Date.now() + 1}`,
      role: "assistant",
      content:
        "Thanks for your message! This is a temporary UI preview — live support replies will appear here once connected.",
      timestamp,
    };

    setMessages((prev) => [...prev, userMessage, mockAssistantReply]);
  };

  return (
    <section
      aria-label="CustomerQuick Chat"
      className="flex h-screen w-full flex-col overflow-hidden bg-white shadow-xl sm:h-[680px] sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-slate-200"
    >
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm">
            CQ
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900">
              CustomerQuick
            </h1>
            <p className="text-xs text-slate-500">Customer Support</p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Online
        </span>
      </header>

      {/* Scrollable Messages */}
      <MessageList messages={messages} />

      {/* Input Bar */}
      <MessageInput onSend={handleSend} />
    </section>
  );
}

