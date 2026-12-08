import { describe, expect, it } from "vitest";
import { exportInventoryCsv, parseInventoryCsv } from "@/lib/parse/csv";
import { maskPii } from "@/lib/security/piiMasker";
import { DisputeEmailRequestSchema, PasteInputSchema } from "@/lib/security/schemas";
import type { InventoryItem } from "@/lib/types";

describe("security, masking, CSV export, and Zod validation", () => {
  it("masks emails, phones, GSTIN, PAN, IFSC, bank accounts, and vendor contact names", () => {
    const raw =
      "Contact Rajesh Kumar at rajesh@annapurna.in or +91 9876543210. GSTIN: 27AABCU9603R1ZM, PAN: AABCU9603R, IFSC: HDFC0001234, Acct: 123456789012.";
    const masked = maskPii(raw, ["Rajesh Kumar"]);

    expect(masked).not.toContain("rajesh@annapurna.in");
    expect(masked).not.toContain("9876543210");
    expect(masked).not.toContain("27AABCU9603R1ZM");
    expect(masked).not.toContain("AABCU9603R");
    expect(masked).not.toContain("HDFC0001234");
    expect(masked).not.toContain("123456789012");
    expect(masked).not.toContain("Rajesh Kumar");

    expect(masked).toContain("[REDACTED_EMAIL]");
    expect(masked).toContain("[REDACTED_PHONE]");
    expect(masked).toContain("[REDACTED_GSTIN]");
    expect(masked).toContain("[REDACTED_PAN]");
    expect(masked).toContain("[REDACTED_IFSC]");
    expect(masked).toContain("[REDACTED_ACCOUNT]");
    expect(masked).toContain("[VENDOR_CONTACT]");
  });

  it("neutralizes formula injection in exported CSV cells", () => {
    const items: InventoryItem[] = [
      {
        id: "1",
        sku: "=CMD|'/C calc'!A0",
        name: "+SUM(A1:A2)",
        qty: 5,
        unitCostPaise: 1000,
        sellingPricePaise: 1500,
        supplier: "@evilSupplier",
        leadTimeDays: 7,
        safetyStockDays: 3,
        salesHistory: [],
      },
      {
        id: "2",
        sku: "SKU-002",
        name: "-1+1",
        qty: 10,
        unitCostPaise: 500,
        sellingPricePaise: 700,
        supplier: "Safe Supplier",
        leadTimeDays: 7,
        safetyStockDays: 3,
        salesHistory: [],
      },
    ];

    const csv = exportInventoryCsv(items);
    expect(csv).toContain("'=CMD|'/C calc'!A0");
    expect(csv).toContain("'+SUM(A1:A2)");
    expect(csv).toContain("'@evilSupplier");
    expect(csv).toContain("'-1+1");
  });

  it("parses inventory CSV and rejects oversized paste inputs via Zod", () => {
    const parsed = parseInventoryCsv("name,qty,unitCost\nRice,10,₹380.00\nBadRow,-5,100");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].unitCostPaise).toBe(38000);
    expect(parsed.errors).toHaveLength(1);

    const tooLong = "a".repeat(20_005);
    expect(PasteInputSchema.safeParse(tooLong).success).toBe(false);

    const validReq = DisputeEmailRequestSchema.safeParse({
      invoiceNumber: "INV-1",
      discrepancies: [],
      totalOverchargedPaise: 0,
      totalUnderchargedPaise: 0,
      verdict: "Safe to pay",
    });
    expect(validReq.success).toBe(true);
  });
});
