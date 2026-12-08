import { describe, expect, it } from "vitest";
import {
  computeAllInventoryMetrics,
  computeItemMetrics,
  getDeadStockList,
  getReorderList,
} from "@/lib/inventory/metrics";
import { buildSampleInventory } from "@/lib/inventory/sampleData";
import { computeHealthScore, computeHeadlineKpis } from "@/lib/scoring/health";
import { reconcileDocuments } from "@/lib/audit/reconcile";
import { parseDocumentCsv } from "@/lib/parse/csv";
import { SAMPLE_INVOICE_DIRTY_CSV, SAMPLE_PO_CSV } from "@/lib/inventory/sampleData";
import type { InventoryItem } from "@/lib/types";

const FIXED_TODAY = new Date("2026-12-08T00:00:00Z");

describe("inventory metrics & health scoring", () => {
  it("computes avg daily sales, reorder point, predicted date, dead stock, and out of stock", () => {
    const item: InventoryItem = {
      id: "1",
      sku: "SKU-T1",
      name: "Test Rice",
      qty: 60,
      unitCostPaise: 10000,
      sellingPricePaise: 12000,
      supplier: "Test Co",
      leadTimeDays: 7,
      safetyStockDays: 3,
      salesHistory: [
        { date: "2026-12-01", qty: 30 },
        { date: "2026-12-05", qty: 30 },
      ],
    };

    const m = computeItemMetrics(item, FIXED_TODAY);
    expect(m.avgDailySales).toBe(2); // 60 / 30 days
    expect(m.daysOfStockLeft).toBe(30); // 60 / 2
    expect(m.reorderPoint).toBe(20); // 2 * (7 + 3)
    // bufferDays = (60 - 20) / 2 = 20 days from 2026-12-08 -> 2026-12-28
    expect(m.predictedReorderDate).toBe("2026-12-28");
    expect(m.status).toBe("Healthy");

    const deadItem: InventoryItem = {
      ...item,
      id: "2",
      qty: 15,
      salesHistory: [{ date: "2026-09-01", qty: 5 }], // > 60 days ago
    };
    const deadM = computeItemMetrics(deadItem, FIXED_TODAY);
    expect(deadM.status).toBe("Dead stock");
    expect(deadM.tiedUpCashPaise).toBe(150000);
    expect(deadM.daysOfStockLeft).toBeNull();

    const oosItem: InventoryItem = { ...item, id: "3", qty: 0 };
    expect(computeItemMetrics(oosItem, FIXED_TODAY).status).toBe("Out of stock");
  });

  it("classifies sample inventory accurately with low, out of stock, and dead stock items", () => {
    const items = buildSampleInventory(FIXED_TODAY);
    expect(items).toHaveLength(12);

    const enriched = computeAllInventoryMetrics(items, FIXED_TODAY);
    const reorder = getReorderList(enriched);
    const dead = getDeadStockList(enriched);

    expect(reorder.length).toBeGreaterThanOrEqual(4);
    expect(reorder[0].metrics.status).toBe("Out of stock");
    expect(dead).toHaveLength(2);
  });

  it("computes health score with renormalized weights when no invoice is audited yet", () => {
    const items = buildSampleInventory(FIXED_TODAY);
    const enriched = computeAllInventoryMetrics(items, FIXED_TODAY);

    const preAudit = computeHealthScore(enriched, null);
    expect(preAudit.breakdown.invoiceAccuracyPct).toBeNull();
    expect(preAudit.breakdown.weights).toEqual({ stock: 67, deadStock: 33, invoice: 0 });
    expect(preAudit.formula).toContain("not audited yet");

    const audit = reconcileDocuments(
      parseDocumentCsv(SAMPLE_PO_CSV),
      parseDocumentCsv(SAMPLE_INVOICE_DIRTY_CSV)
    );
    const postAudit = computeHealthScore(enriched, audit);
    expect(postAudit.breakdown.invoiceAccuracyPct).not.toBeNull();
    expect(postAudit.breakdown.weights).toEqual({ stock: 50, deadStock: 25, invoice: 25 });
    expect(postAudit.score).toBeLessThan(preAudit.score);

    const kpis = computeHeadlineKpis(enriched, audit);
    expect(kpis.itemsToReorderCount).toBeGreaterThanOrEqual(4);
    expect(kpis.deadStockCashPaise).toBe(25 * 18000 + 14 * 24000);
    expect(kpis.overchargesFoundPaise).toBe(audit.totalOverchargedPaise);
  });
});
