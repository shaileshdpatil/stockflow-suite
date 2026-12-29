"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCcw, Send, Trash2 } from "lucide-react";
import { MarkdownMessage } from "@/components/ai/markdown-message";
import { Button } from "@/components/ui/button";
import styles from "@/app/assistant/assistant.module.scss";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface StoredChatPayload {
  messages: ChatMessage[];
  updatedAt: number;
}

interface AssistantChatProps {
  companyId: string;
  userId: string;
}

const STREAM_ERROR_MARKER = "__STREAM_ERROR__:";
const MAX_STORED_MESSAGES = 20;
const CHAT_TTL_MS = 24 * 60 * 60 * 1000;

const SUGGESTED_PROMPTS = [
  "Which products are out of stock or running low?",
  "Show pending orders above $200",
  "What are our top 5 selling products?",
];

function getStorageKey(companyId: string, userId: string): string {
  return `stockflow:assistant:${companyId}:${userId}`;
}

function readStoredMessages(storageKey: string): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredChatPayload>;
    if (
      typeof parsed.updatedAt !== "number" ||
      Date.now() - parsed.updatedAt > CHAT_TTL_MS ||
      !Array.isArray(parsed.messages)
    ) {
      window.localStorage.removeItem(storageKey);
      return [];
    }
    return parsed.messages
      .filter(
        (m): m is ChatMessage =>
          (m?.role === "user" || m?.role === "assistant") &&
          typeof m?.content === "string"
      )
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

function writeStoredMessages(storageKey: string, messages: ChatMessage[]) {
  try {
    const trimmed = messages.slice(-MAX_STORED_MESSAGES);
    const payload: StoredChatPayload = {
      messages: trimmed,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function clearStoredMessages(storageKey: string) {
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}

export function AssistantChat({ companyId, userId }: AssistantChatProps) {
  const storageKey = getStorageKey(companyId, userId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedMessages, setLastFailedMessages] = useState<
    ChatMessage[] | null
  >(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const saved = readStoredMessages(storageKey);
      if (saved.length > 0) {
        setMessages(saved);
      }
      setHasHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  useEffect(() => {
    if (!hasHydrated || isLoading) return;
    if (messages.length === 0) {
      clearStoredMessages(storageKey);
    } else {
      writeStoredMessages(storageKey, messages);
    }
  }, [hasHydrated, isLoading, messages, storageKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  async function runChat(conversationToSend: ChatMessage[]) {
    if (isLoading || conversationToSend.length === 0) return;

    setMessages([...conversationToSend, { role: "assistant", content: "" }]);
    setError(null);
    setLastFailedMessages(null);
    setIsLoading(true);

    let accumulated = "";

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: conversationToSend.slice(-MAX_STORED_MESSAGES),
        }),
      });

      if (!res.ok) {
        let message = "Failed to get a response from the AI assistant.";
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) message = data.error;
        } catch {}
        setError(message);
        setLastFailedMessages(conversationToSend);
        setMessages(conversationToSend);
        return;
      }

      if (!res.body) {
        setError("Empty response stream from server.");
        setLastFailedMessages(conversationToSend);
        setMessages(conversationToSend);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });

        const markerIndex = accumulated.indexOf(STREAM_ERROR_MARKER);
        if (markerIndex !== -1) {
          const partialText = accumulated.slice(0, markerIndex).trimEnd();
          const streamError = accumulated
            .slice(markerIndex + STREAM_ERROR_MARKER.length)
            .trim();
          setError(streamError || "The response was interrupted.");
          setLastFailedMessages(conversationToSend);
          setMessages(
            partialText
              ? [
                  ...conversationToSend,
                  { role: "assistant", content: partialText },
                ]
              : conversationToSend
          );
          return;
        }

        setMessages([
          ...conversationToSend,
          { role: "assistant", content: accumulated },
        ]);
      }

      if (!accumulated.trim()) {
        setError("No response text was returned by the model.");
        setLastFailedMessages(conversationToSend);
        setMessages(conversationToSend);
      }
    } catch {
      setError("Network error while contacting the AI assistant.");
      setLastFailedMessages(conversationToSend);
      setMessages(
        accumulated.trim()
          ? [
              ...conversationToSend,
              { role: "assistant", content: accumulated.trimEnd() },
            ]
          : conversationToSend
      );
    } finally {
      setIsLoading(false);
    }
  }

  function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    const userMessage: ChatMessage = { role: "user", content: trimmed };
    const nextMessages: ChatMessage[] = [...messages, userMessage].slice(
      -MAX_STORED_MESSAGES
    );
    setInput("");
    void runChat(nextMessages);
  }

  function handleClearChat() {
    setMessages([]);
    setError(null);
    setLastFailedMessages(null);
    clearStoredMessages(storageKey);
  }

  return (
    <div className={styles.chatCard}>
      <div className={styles.promptsBar}>
        <div className={styles.promptsGroup}>
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className={styles.promptChip}
              disabled={isLoading}
              onClick={() => sendMessage(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        {messages.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleClearChat}
            disabled={isLoading}
          >
            <Trash2 size={13} aria-hidden="true" />
            Clear chat
          </Button>
        ) : null}
      </div>

      <div className={styles.messages} aria-live="polite">
        {messages.length === 0 ? (
          <div className={styles.emptyState}>
            Ask about low stock, pending orders, top-selling products, or a
            specific order number. Answers are read-only and scoped strictly to
            your company.
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`${styles.message} ${
                m.role === "user"
                  ? styles.userMessage
                  : styles.assistantMessage
              }`}
            >
              {m.role === "assistant" ? (
                m.content ? (
                  <MarkdownMessage content={m.content} />
                ) : (
                  <span className="text-muted-foreground">Thinking...</span>
                )
              ) : (
                m.content
              )}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {error ? (
        <div role="alert" className={styles.errorBanner}>
          <span>{error}</span>
          {lastFailedMessages ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void runChat(lastFailedMessages)}
              disabled={isLoading}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      <form
        className={styles.inputBar}
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
      >
        <input
          type="text"
          aria-label="Ask StockFlow Assistant"
          className={styles.chatInput}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about low stock, pending orders, top products, or ORD-..."
          disabled={isLoading}
        />
        <Button type="submit" size="sm" disabled={isLoading || !input.trim()}>
          {isLoading ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <Send size={16} aria-hidden="true" />
          )}
          Send
        </Button>
      </form>
    </div>
  );
}
