import type { InventoryItem, ItemMetrics, StockStatus } from "@/lib/types";

const MS_PER_DAY = 86_400_000;

export function toIsoDate(d: Date): string {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseIsoDateUTC(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addDaysUTC(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

/**
 * Compute deterministic inventory metrics for a single item as of `today`.
 */
export function computeItemMetrics(item: InventoryItem, today: Date): ItemMetrics {
  const todayUTC = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  const cutoff30 = addDaysUTC(todayUTC, -29).getTime();
  const cutoff60 = addDaysUTC(todayUTC, -59).getTime();
  const todayMs = todayUTC.getTime();

  let salesLast30 = 0;
  let salesLast60 = 0;

  for (const sale of item.salesHistory) {
    const parsed = parseIsoDateUTC(sale.date);
    if (!parsed) continue;
    const ms = parsed.getTime();
    if (ms > todayMs) continue;
    if (ms >= cutoff30) salesLast30 += sale.qty;
    if (ms >= cutoff60) salesLast60 += sale.qty;
  }

  const avgDailySales = Number((salesLast30 / 30).toFixed(2));
  const daysOfStockLeft =
    avgDailySales > 0 ? Number((item.qty / avgDailySales).toFixed(1)) : null;
  const reorderPoint = Number(
    (avgDailySales * (item.leadTimeDays + item.safetyStockDays)).toFixed(1)
  );

  let predictedReorderDate: string | null = null;
  if (avgDailySales > 0) {
    const bufferDays = Math.max(0, Math.floor((item.qty - reorderPoint) / avgDailySales));
    predictedReorderDate = toIsoDate(addDaysUTC(todayUTC, bufferDays));
  }

  const suggestedOrderQty =
    avgDailySales > 0 ? Math.max(0, Math.ceil(avgDailySales * 30 - item.qty)) : 0;

  let status: StockStatus = "Healthy";
  if (item.qty <= 0) {
    status = "Out of stock";
  } else if (salesLast60 === 0) {
    status = "Dead stock";
  } else if (avgDailySales > 0) {
    if (daysOfStockLeft !== null && daysOfStockLeft <= item.leadTimeDays) {
      status = "Low";
    } else if (
      item.qty <= reorderPoint ||
      (daysOfStockLeft !== null &&
        daysOfStockLeft <= (item.leadTimeDays + item.safetyStockDays) * 1.2)
    ) {
      status = "Reorder soon";
    }
  }

  const tiedUpCashPaise = Math.round(item.qty * item.unitCostPaise);

  let urgencyScore = 0;
  if (status === "Out of stock") {
    urgencyScore = 10_000 + Math.round(avgDailySales * 100);
  } else if (status === "Low") {
    urgencyScore = 5_000 + Math.round((reorderPoint - item.qty) * 10);
  } else if (status === "Reorder soon") {
    urgencyScore = 1_000 + Math.round(Math.max(0, reorderPoint - item.qty) * 10 + 100 / Math.max(1, daysOfStockLeft ?? 1));
  }

  return {
    avgDailySales,
    daysOfStockLeft,
    reorderPoint,
    predictedReorderDate,
    suggestedOrderQty,
    status,
    tiedUpCashPaise,
    salesLast30,
    salesLast60,
    urgencyScore,
  };
}

export interface EnrichedInventoryItem {
  item: InventoryItem;
  metrics: ItemMetrics;
}

export function computeAllInventoryMetrics(
  items: InventoryItem[],
  today: Date
): EnrichedInventoryItem[] {
  return items.map((item) => ({
    item,
    metrics: computeItemMetrics(item, today),
  }));
}

export function getReorderList(enriched: EnrichedInventoryItem[]): EnrichedInventoryItem[] {
  return enriched
    .filter(
      ({ metrics }) =>
        metrics.status === "Out of stock" ||
        metrics.status === "Low" ||
        metrics.status === "Reorder soon"
    )
    .sort((a, b) => b.metrics.urgencyScore - a.metrics.urgencyScore);
}

export function getDeadStockList(enriched: EnrichedInventoryItem[]): EnrichedInventoryItem[] {
  return enriched
    .filter(({ metrics }) => metrics.status === "Dead stock")
    .sort((a, b) => b.metrics.tiedUpCashPaise - a.metrics.tiedUpCashPaise);
}
