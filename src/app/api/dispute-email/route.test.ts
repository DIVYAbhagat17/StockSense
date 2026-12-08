import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/dispute-email/route";
import { _clearEmailCacheForTest, generateDisputeEmail } from "@/lib/llm/disputeEmail";
import { _resetRateLimitsForTest } from "@/lib/security/rateLimit";
import type { Discrepancy } from "@/lib/types";

const sampleDiscrepancies: Discrepancy[] = [
  {
    id: "disc-1",
    type: "unit_price_overcharge",
    label: "Unit-price overcharge",
    lineNumber: 1,
    item: "Basmati Rice 5kg",
    poValue: "Rs 380",
    invoiceValue: "Rs 395",
    differencePaise: 78750,
    impact: "overcharge",
    detail: "Line 1: Basmati Rice 5kg billed at Rs 395 vs PO rate Rs 380 (+Rs 787.50 incl. GST).",
  },
];

const samplePayload = {
  invoiceNumber: "INV-2026-0412",
  discrepancies: sampleDiscrepancies,
  totalOverchargedPaise: 78750,
  totalUnderchargedPaise: 0,
  verdict: "Dispute before paying" as const,
};

describe("/api/dispute-email & LLM fallback", () => {
  beforeEach(() => {
    _clearEmailCacheForTest();
    _resetRateLimitsForTest();
  });

  it("returns AI-generated email when Gemini returns valid JSON", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      subject: "Dispute for INV-2026-0412",
                      body: "Dear Supplier, Line 1 shows a Rs 787.50 overcharge on Basmati Rice 5kg.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const res = await generateDisputeEmail(samplePayload, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      apiKey: "test-key",
      model: "gemini-3.5-flash-lite",
    });

    expect(res.mode).toBe("ai");
    expect(res.subject).toContain("INV-2026-0412");
    expect(res.body).toContain("787.50");
  });

  it("falls back to template mode on 404 (model unavailable)", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 }));
    const res = await generateDisputeEmail(samplePayload, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      apiKey: "test-key",
    });

    expect(res.mode).toBe("template");
    expect(res.fallbackReason).toBe("model unavailable");
    expect(res.body).toContain("Line 1");
    expect(res.body).toContain("787.50");
  });

  it("falls back to template mode on 429 (quota)", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response("Rate limit", { status: 429 }));
    const res = await generateDisputeEmail(samplePayload, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      apiKey: "test-key",
    });

    expect(res.mode).toBe("template");
    expect(res.fallbackReason).toBe("quota");
    expect(res.body).toContain("Basmati Rice 5kg");
  });

  it("falls back to template mode on invalid JSON from LLM", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "not valid json" }] } }],
        }),
        { status: 200 }
      )
    );

    const res = await generateDisputeEmail(samplePayload, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      apiKey: "test-key",
    });

    expect(res.mode).toBe("template");
    expect(res.fallbackReason).toBe("invalid response");
  });

  it("returns 400 on invalid Zod input and 200 template on missing API key via POST route", async () => {
    const badReq = new NextRequest("http://localhost/api/dispute-email", {
      method: "POST",
      body: JSON.stringify({ invalid: true }),
    });
    const badRes = await POST(badReq);
    expect(badRes.status).toBe(400);

    const origKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const okReq = new NextRequest("http://localhost/api/dispute-email", {
        method: "POST",
        body: JSON.stringify(samplePayload),
      });
      const okRes = await POST(okReq);
      expect(okRes.status).toBe(200);
      const data = await okRes.json();
      expect(data.mode).toBe("template");
      expect(data.fallbackReason).toBe("no key");
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
    }
  });
});
