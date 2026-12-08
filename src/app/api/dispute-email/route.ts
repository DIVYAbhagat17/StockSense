import { NextRequest, NextResponse } from "next/server";
import {
  buildTemplateDisputeEmail,
  generateDisputeEmail,
} from "@/lib/llm/disputeEmail";
import { checkIpRateLimit } from "@/lib/security/rateLimit";
import { DisputeEmailRequestSchema } from "@/lib/security/schemas";
import type { Discrepancy } from "@/lib/types";

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return req.headers.get("x-real-ip") ?? "local";
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = DisputeEmailRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        issues: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  const payload = {
    invoiceNumber: parsed.data.invoiceNumber ?? null,
    vendorContactName: parsed.data.vendorContactName,
    discrepancies: parsed.data.discrepancies as Discrepancy[],
    totalOverchargedPaise: parsed.data.totalOverchargedPaise,
    totalUnderchargedPaise: parsed.data.totalUnderchargedPaise,
    verdict: parsed.data.verdict,
  };

  const ip = getClientIp(req);
  const rate = checkIpRateLimit(ip);
  if (!rate.allowed) {
    const template = buildTemplateDisputeEmail(payload);
    return NextResponse.json(
      {
        ...template,
        mode: "template",
        fallbackReason: "rate limit",
      },
      { status: 429 }
    );
  }

  const result = await generateDisputeEmail(payload);
  return NextResponse.json(result, { status: 200 });
}
