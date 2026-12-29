import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { AI_TOOL_DEFINITIONS, executeAiTool } from "@/lib/ai/tools";

export const maxDuration = 60;

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";
const IDLE_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 55_000;

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      })
    )
    .min(1)
    .max(20),
});

interface OpenRouterToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenRouterUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

interface StreamDeltaToolCall {
  index?: number;
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

function getFriendlyError(status: number): string {
  if (status === 429) {
    return "The AI service is temporarily rate-limited. Please wait a moment and try again.";
  }
  if (status === 401 || status === 403) {
    return "AI service authentication failed. Check the server OPENROUTER_API_KEY.";
  }
  if (status >= 500) {
    return "The AI provider is temporarily unavailable. Please try again shortly.";
  }
  return "Unable to complete your request right now.";
}

async function callOpenRouterStream(
  apiKey: string,
  body: Record<string, unknown>,
  signal: AbortSignal
) {
  return fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://stockflow-suite.vercel.app",
      "X-Title": "StockFlow Assistant",
    },
    body: JSON.stringify({
      ...body,
      stream: true,
      stream_options: { include_usage: true },
    }),
    signal,
  });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.userId || !session.user.companyId || !session.user.role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { userId, companyId, role } = session.user;

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "AI Assistant is not configured on the server (missing OPENROUTER_API_KEY).",
      },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid message format" },
      { status: 400 }
    );
  }

  const systemPrompt = [
    "You are StockFlow Assistant, a read-only retail operations helper.",
    `The signed-in user has role ${role} in their company workspace.`,
    "Answer ONLY using data returned by the provided tools. Never invent numbers, SKUs, or orders.",
    "Keep answers short and clear. Use a Markdown table for any list of items or orders.",
    "When a tool returns totalCount > showing, explicitly state 'showing X of N' along with totalValue, and include a Markdown link to the Orders page ([View all orders](/orders) or [View pending orders](/orders?status=SUBMITTED)).",
    "Whenever you display an orderNumber that has an orderUrl, format it as a Markdown link like [ORD-ACM-1005](/orders/<id>) so the user can click directly into that order.",
    "Keep dates in the '27 Dec 2026' format returned by the tools.",
  ].join(" ");

  const conversation: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt },
    ...parsed.data.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  const controller = new AbortController();
  let abortReason: "idle" | "max" | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      abortReason = "idle";
      controller.abort();
    }, IDLE_TIMEOUT_MS);
  };

  const maxTimer = setTimeout(() => {
    abortReason = "max";
    controller.abort();
  }, MAX_TIMEOUT_MS);

  const clearAllTimers = () => {
    if (idleTimer) clearTimeout(idleTimer);
    clearTimeout(maxTimer);
  };

  resetIdleTimer();

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let promptTokensTotal = 0;
  let completionTokensTotal = 0;

  let firstStreamRes: Response;
  try {
    firstStreamRes = await callOpenRouterStream(
      apiKey,
      {
        model: DEFAULT_MODEL,
        messages: conversation,
        tools: AI_TOOL_DEFINITIONS,
        tool_choice: "auto",
      },
      controller.signal
    );
    resetIdleTimer();
  } catch (error) {
    clearAllTimers();
    if (error instanceof Error && error.name === "AbortError") {
      return NextResponse.json(
        { error: "The AI request timed out waiting for the provider." },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: "Failed to contact the AI service. Please try again." },
      { status: 502 }
    );
  }

  if (!firstStreamRes.ok || !firstStreamRes.body) {
    clearAllTimers();
    return NextResponse.json(
      { error: getFriendlyError(firstStreamRes.status || 502) },
      { status: firstStreamRes.status === 429 ? 429 : 502 }
    );
  }

  const stream = new ReadableStream({
    async start(streamController) {
      let currentRes: Response | null = firstStreamRes;

      try {
        for (let round = 0; round < 4; round++) {
          if (!currentRes) {
            resetIdleTimer();
            currentRes = await callOpenRouterStream(
              apiKey,
              {
                model: DEFAULT_MODEL,
                messages: conversation,
                ...(round < 3
                  ? { tools: AI_TOOL_DEFINITIONS, tool_choice: "auto" }
                  : {}),
              },
              controller.signal
            );
            resetIdleTimer();

            if (!currentRes.ok || !currentRes.body) {
              streamController.enqueue(
                encoder.encode(
                  `\n__STREAM_ERROR__:${getFriendlyError(currentRes.status || 502)}`
                )
              );
              break;
            }
          }

          const reader = currentRes.body!.getReader();
          let buffer = "";
          let assistantText = "";
          const toolCallsByIndex = new Map<number, OpenRouterToolCall>();

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            resetIdleTimer();
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const payload = trimmed.slice(5).trim();
              if (payload === "[DONE]") continue;

              try {
                const chunk = JSON.parse(payload) as {
                  choices?: Array<{
                    delta?: {
                      content?: string | null;
                      tool_calls?: StreamDeltaToolCall[];
                    };
                  }>;
                  usage?: OpenRouterUsage;
                };

                if (chunk.usage) {
                  promptTokensTotal += chunk.usage.prompt_tokens ?? 0;
                  completionTokensTotal += chunk.usage.completion_tokens ?? 0;
                }

                const delta = chunk.choices?.[0]?.delta;
                if (!delta) continue;

                if (delta.content) {
                  assistantText += delta.content;
                  streamController.enqueue(encoder.encode(delta.content));
                }

                if (delta.tool_calls) {
                  for (const tc of delta.tool_calls) {
                    const idx = tc.index ?? 0;
                    const existing = toolCallsByIndex.get(idx) ?? {
                      id: tc.id || `call_${idx}`,
                      type: "function" as const,
                      function: { name: "", arguments: "" },
                    };
                    if (tc.id) existing.id = tc.id;
                    if (tc.function?.name) {
                      existing.function.name += tc.function.name;
                    }
                    if (tc.function?.arguments) {
                      existing.function.arguments += tc.function.arguments;
                    }
                    toolCallsByIndex.set(idx, existing);
                  }
                }
              } catch {
                // Ignore partial SSE comment/keepalive lines
              }
            }
          }

          currentRes = null;

          const toolCalls = Array.from(toolCallsByIndex.values());
          if (toolCalls.length === 0) {
            break;
          }

          conversation.push({
            role: "assistant",
            content: assistantText,
            tool_calls: toolCalls,
          });

          for (const tc of toolCalls) {
            let parsedArgs: unknown = {};
            try {
              parsedArgs = tc.function.arguments
                ? JSON.parse(tc.function.arguments)
                : {};
            } catch {
              parsedArgs = {};
            }

            let toolResult: unknown;
            try {
              toolResult = await executeAiTool(
                { companyId },
                tc.function.name,
                parsedArgs
              );
            } catch (err) {
              toolResult = {
                error:
                  err instanceof Error ? err.message : "Tool execution failed",
              };
            }

            conversation.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify(toolResult),
            });
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          const reasonMsg =
            abortReason === "max"
              ? "Response reached the maximum time limit."
              : "AI stream stopped responding (idle timeout).";
          streamController.enqueue(
            encoder.encode(`\n__STREAM_ERROR__:${reasonMsg}`)
          );
        } else {
          streamController.enqueue(
            encoder.encode("\n__STREAM_ERROR__:Connection interrupted while streaming.")
          );
        }
      } finally {
        clearAllTimers();
        console.info("[AI Usage]", {
          userId,
          companyId,
          role,
          model: DEFAULT_MODEL,
          promptTokens: promptTokensTotal,
          completionTokens: completionTokensTotal,
          totalTokens: promptTokensTotal + completionTokensTotal,
        });
        streamController.close();
      }
    },
    cancel() {
      clearAllTimers();
      controller.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
