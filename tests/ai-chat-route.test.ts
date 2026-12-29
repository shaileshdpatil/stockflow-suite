import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_TOOL_DEFINITIONS, executeAiTool } from "../src/lib/ai/tools";

const mockAuth = vi.fn();

vi.mock("@/auth", () => ({
  auth: () => mockAuth(),
}));

import { POST } from "../src/app/api/ai/chat/route";

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
}

describe("/api/ai/chat route (mocked OpenRouter)", () => {
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    mockAuth.mockResolvedValue({
      user: {
        userId: "user-1",
        companyId: "507f1f77bcf86cd799439011",
        role: "SALES",
      },
    });
  });

  afterEach(() => {
    process.env.OPENROUTER_API_KEY = originalApiKey;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("streams chunks and logs token usage", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        makeSseStream([
          'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"StockFlow!"}}]}\n\n',
          'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":4,"total_tokens":16}}\n\n',
          "data: [DONE]\n\n",
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } }
      )
    );

    const req = new Request("http://localhost:3000/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "Hi" }],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toBe("Hello StockFlow!");

    expect(infoSpy).toHaveBeenCalledWith(
      "[AI Usage]",
      expect.objectContaining({
        userId: "user-1",
        companyId: "507f1f77bcf86cd799439011",
        role: "SALES",
        promptTokens: 12,
        completionTokens: 4,
        totalTokens: 16,
      })
    );
  });

  it("returns clear error message on rate limit (429) and API failure (500)", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("server error", { status: 500 }));

    const makeReq = () =>
      new Request("http://localhost:3000/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "Test" }] }),
      });

    const res429 = await POST(makeReq());
    expect(res429.status).toBe(429);
    const body429 = (await res429.json()) as { error: string };
    expect(body429.error).toContain("rate-limited");

    const res502 = await POST(makeReq());
    expect(res502.status).toBe(502);
    const body502 = (await res502.json()) as { error: string };
    expect(body502.error).toContain("unavailable");
  });

  it("returns 504 with clear message on timeout (AbortError)", async () => {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    globalThis.fetch = vi.fn().mockRejectedValueOnce(abortErr);

    const req = new Request("http://localhost:3000/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Test" }] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(504);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("timed out");
  });

  it("blocks unauthenticated requests and rejects non-read-only tools", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const req = new Request("http://localhost:3000/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Test" }] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);

    expect(AI_TOOL_DEFINITIONS.map((t) => t.function.name)).toEqual([
      "getLowOrOutOfStockProducts",
      "getPendingOrdersAboveAmount",
      "getTopProducts",
      "getOrderStatus",
    ]);

    await expect(
      executeAiTool({ companyId: "507f1f77bcf86cd799439011" }, "approveOrder", {})
    ).rejects.toThrow("Unknown tool: approveOrder");
  });
});
