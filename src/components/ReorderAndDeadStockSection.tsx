"use client";

import { StatusChip } from "@/components/StatusChip";
import type { EnrichedInventoryItem } from "@/lib/inventory/metrics";
import { formatPaiseToINR } from "@/lib/money";

interface ReorderAndDeadStockSectionProps {
  reorderList: EnrichedInventoryItem[];
  deadStockList: EnrichedInventoryItem[];
  poDraftSkus: string[];
  onAddToPoDraft: (item: EnrichedInventoryItem) => void;
  onUseDraftInAuditor: () => void;
}

export function ReorderAndDeadStockSection({
  reorderList,
  deadStockList,
  poDraftSkus,
  onAddToPoDraft,
  onUseDraftInAuditor,
}: ReorderAndDeadStockSectionProps) {
  const totalDeadCashPaise = deadStockList.reduce(
    (sum, { metrics }) => sum + metrics.tiedUpCashPaise,
    0
  );

  return (
    <section
      id="reorder"
      aria-labelledby="reorder-heading"
      className="scroll-mt-20 grid grid-cols-1 gap-6 lg:grid-cols-2"
    >
      {/* Reorder Queue */}
      <div
        data-testid="reorder-list"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2
              id="reorder-heading"
              className="text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Reorder Queue (By Urgency)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Items below lead-time + safety buffer. Suggested qty covers 30 days of demand.
            </p>
          </div>
          {poDraftSkus.length > 0 && (
            <button
              type="button"
              onClick={onUseDraftInAuditor}
              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Open PO Draft ({poDraftSkus.length}) →
            </button>
          )}
        </div>

        {reorderList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center text-sm text-slate-500 dark:text-slate-400">
            All tracked items have healthy stock levels right now.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              <thead className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="pb-2 pr-3">Item</th>
                  <th scope="col" className="pb-2 px-2">Status</th>
                  <th scope="col" className="pb-2 px-2 text-right">On Hand</th>
                  <th scope="col" className="pb-2 px-2 text-right">Order Qty</th>
                  <th scope="col" className="pb-2 pl-2 text-right">PO Draft</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reorderList.map((entry) => {
                  const inDraft = poDraftSkus.includes(entry.item.sku);
                  return (
                    <tr key={entry.item.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {entry.item.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {entry.item.supplier} ·{" "}
                          {entry.metrics.daysOfStockLeft !== null
                            ? `${entry.metrics.daysOfStockLeft}d left`
                            : "0d left"}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <StatusChip status={entry.metrics.status} />
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {entry.item.qty}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold">
                        {entry.metrics.suggestedOrderQty}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => onAddToPoDraft(entry)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
                            inDraft
                              ? "border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                              : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {inDraft ? "Added ✓" : "Add to PO draft"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Dead Stock */}
      <div
        data-testid="dead-stock-list"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Dead-Stock Watchlist
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Items with stock on hand but zero sales in the last 60 days.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
            Total tied up: {formatPaiseToINR(totalDeadCashPaise)}
          </span>
        </div>

        {deadStockList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center text-sm text-slate-500 dark:text-slate-400">
            No dead stock detected — every stocked item sold in the last 60 days.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              <thead className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th scope="col" className="pb-2 pr-3">Item</th>
                  <th scope="col" className="pb-2 px-2 text-right">Qty</th>
                  <th scope="col" className="pb-2 px-2 text-right">Unit Cost</th>
                  <th scope="col" className="pb-2 pl-2 text-right">Tied-Up Cash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deadStockList.map(({ item, metrics }) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {item.sku} · {item.supplier}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {item.qty}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {formatPaiseToINR(item.unitCostPaise)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatPaiseToINR(metrics.tiedUpCashPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
