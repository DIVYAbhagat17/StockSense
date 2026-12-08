import type { EnrichedInventoryItem } from "@/lib/inventory/metrics";
import type { AuditResult, HealthScoreResult } from "@/lib/types";

export interface HeadlineKpis {
  itemsToReorderCount: number;
  deadStockCashPaise: number;
  overchargesFoundPaise: number;
}

export function computeHeadlineKpis(
  enriched: EnrichedInventoryItem[],
  auditResult: AuditResult | null
): HeadlineKpis {
  let itemsToReorderCount = 0;
  let deadStockCashPaise = 0;

  for (const { metrics } of enriched) {
    if (
      metrics.status === "Out of stock" ||
      metrics.status === "Low" ||
      metrics.status === "Reorder soon"
    ) {
      itemsToReorderCount += 1;
    }
    if (metrics.status === "Dead stock") {
      deadStockCashPaise += metrics.tiedUpCashPaise;
    }
  }

  return {
    itemsToReorderCount,
    deadStockCashPaise,
    overchargesFoundPaise: auditResult?.totalOverchargedPaise ?? 0,
  };
}

/**
 * Compute Shop Health Score (0-100):
 * - Stock health (% of items not Low or Out of stock): 50%
 * - Dead-stock share (% of items not Dead stock): 25%
 * - Invoice accuracy (% of audited lines clean): 25%
 * When no invoice has been audited yet, drops invoice accuracy and renormalizes weights (66.7% / 33.3%).
 */
export function computeHealthScore(
  enriched: EnrichedInventoryItem[],
  auditResult: AuditResult | null
): HealthScoreResult {
  const totalItems = enriched.length;

  const lowOrOutCount = enriched.filter(
    ({ metrics }) => metrics.status === "Low" || metrics.status === "Out of stock"
  ).length;
  const deadStockCount = enriched.filter(
    ({ metrics }) => metrics.status === "Dead stock"
  ).length;

  const stockHealthPct =
    totalItems > 0 ? Math.round(((totalItems - lowOrOutCount) / totalItems) * 100) : 100;
  const deadStockSharePct =
    totalItems > 0 ? Math.round(((totalItems - deadStockCount) / totalItems) * 100) : 100;

  const hasAudit = auditResult !== null && auditResult.totalLinesAudited > 0;
  const invoiceAccuracyPct = hasAudit
    ? Math.round((auditResult.cleanLinesCount / auditResult.totalLinesAudited) * 100)
    : null;

  let score: number;
  let formula: string;
  let weights: { stock: number; deadStock: number; invoice: number };

  if (invoiceAccuracyPct === null) {
    // Renormalize 50:25 -> 2/3 : 1/3
    const wStock = 50 / 75;
    const wDead = 25 / 75;
    weights = { stock: 67, deadStock: 33, invoice: 0 };
    score = Math.round(stockHealthPct * wStock + deadStockSharePct * wDead);
    formula =
      "Score = (Stock Health x 66.7%) + (Non-Dead Stock x 33.3%) — Invoice Accuracy not audited yet";
  } else {
    weights = { stock: 50, deadStock: 25, invoice: 25 };
    score = Math.round(
      stockHealthPct * 0.5 + deadStockSharePct * 0.25 + invoiceAccuracyPct * 0.25
    );
    formula =
      "Score = (Stock Health x 50%) + (Non-Dead Stock x 25%) + (Invoice Accuracy x 25%)";
  }

  let reason: string;
  if (totalItems === 0) {
    reason = "Add inventory items or try the demo to measure your shop health.";
  } else if (score >= 85) {
    reason = "Strong stock availability with minimal dead stock or billing issues.";
  } else if (lowOrOutCount > 0 && invoiceAccuracyPct !== null && invoiceAccuracyPct < 80) {
    reason = `${lowOrOutCount} item(s) need urgent restocking and invoice billing has discrepancies.`;
  } else if (lowOrOutCount > 0) {
    reason = `${lowOrOutCount} item(s) are low or out of stock and need reordering.`;
  } else if (deadStockCount > 0) {
    reason = `${deadStockCount} dead-stock item(s) are tying up cash with no recent sales.`;
  } else if (invoiceAccuracyPct !== null && invoiceAccuracyPct < 80) {
    reason = "Recent supplier invoice had billing discrepancies; review before paying.";
  } else {
    reason = "Moderate shop health; keep an eye on upcoming reorders.";
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    reason,
    formula,
    breakdown: {
      stockHealthPct,
      deadStockSharePct,
      invoiceAccuracyPct,
      weights,
    },
  };
}
