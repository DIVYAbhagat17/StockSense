"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { StatusChip } from "@/components/StatusChip";
import type { EnrichedInventoryItem } from "@/lib/inventory/metrics";
import { formatPaiseToINR, parseRupeesToPaise } from "@/lib/money";
import { MAX_CSV_BYTES, exportInventoryCsv, parseInventoryCsv } from "@/lib/parse/csv";
import type { InventoryItem, ParseError, StockStatus } from "@/lib/types";

interface InventorySectionProps {
  enriched: EnrichedInventoryItem[];
  onAddItem: (item: Omit<InventoryItem, "id" | "salesHistory">) => void;
  onUpdateItem: (id: string, patch: Omit<InventoryItem, "id" | "salesHistory">) => void;
  onDeleteItem: (id: string) => void;
  onRecordSale: (id: string, qty: number) => void;
  onImportItems: (items: Omit<InventoryItem, "id" | "salesHistory">[]) => void;
  onLoadSample: () => void;
}

const EMPTY_FORM = {
  sku: "",
  name: "",
  qty: "10",
  unitCost: "100",
  sellingPrice: "130",
  supplier: "",
  leadTimeDays: "7",
  safetyStockDays: "3",
};

export function InventorySection({
  enriched,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onRecordSale,
  onImportItems,
  onLoadSample,
}: InventorySectionProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | StockStatus>("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<ParseError[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [saleQtyMap, setSaleQtyMap] = useState<Record<string, string>>({});

  const filtered = enriched.filter(({ item, metrics }) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      item.supplier.toLowerCase().includes(q);
    const matchesStatus = statusFilter === "All" || metrics.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  function openAddForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowForm(true);
  }

  function openEditForm(item: InventoryItem) {
    setEditingId(item.id);
    setForm({
      sku: item.sku,
      name: item.name,
      qty: String(item.qty),
      unitCost: (item.unitCostPaise / 100).toFixed(2),
      sellingPrice: (item.sellingPricePaise / 100).toFixed(2),
      supplier: item.supplier,
      leadTimeDays: String(item.leadTimeDays),
      safetyStockDays: String(item.safetyStockDays),
    });
    setFormError(null);
    setShowForm(true);
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    const sku = form.sku.trim() || `SKU-${String(enriched.length + 1).padStart(3, "0")}`;
    const qty = Number(form.qty);
    const unitCostPaise = parseRupeesToPaise(form.unitCost);
    const sellingPricePaise = parseRupeesToPaise(form.sellingPrice);
    const leadTimeDays = Math.round(Number(form.leadTimeDays));
    const safetyStockDays = Math.round(Number(form.safetyStockDays));

    if (!name) {
      setFormError("Item name is required.");
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      setFormError("Quantity on hand must be 0 or greater.");
      return;
    }
    if (unitCostPaise === null || unitCostPaise < 0) {
      setFormError("Enter a valid unit cost in INR.");
      return;
    }
    if (sellingPricePaise === null || sellingPricePaise < 0) {
      setFormError("Enter a valid selling price in INR.");
      return;
    }
    if (!Number.isFinite(leadTimeDays) || leadTimeDays < 1) {
      setFormError("Lead time must be at least 1 day.");
      return;
    }
    if (!Number.isFinite(safetyStockDays) || safetyStockDays < 0) {
      setFormError("Safety stock days must be 0 or greater.");
      return;
    }

    const payload = {
      sku,
      name,
      qty,
      unitCostPaise,
      sellingPricePaise,
      supplier: form.supplier.trim() || "General Supplier",
      leadTimeDays,
      safetyStockDays,
    };

    if (editingId) {
      onUpdateItem(editingId, payload);
    } else {
      onAddItem(payload);
    }
    setShowForm(false);
    setEditingId(null);
    setFormError(null);
  }

  function handleExportCsv() {
    const csv = exportInventoryCsv(enriched.map((e) => e.item));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stocksense-inventory.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportCsv(e: ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    setImportErrors([]);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setFileError("Only .csv files are accepted.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setFileError("CSV file must be 1 MB or smaller.");
      return;
    }

    const text = await file.text();
    const { items, errors } = parseInventoryCsv(text);
    setImportErrors(errors);
    if (items.length > 0) {
      onImportItems(items);
    }
  }

  return (
    <section
      id="inventory"
      aria-labelledby="inventory-heading"
      className="scroll-mt-20 space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="inventory-heading"
            className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
          >
            Inventory &amp; Sales Velocity
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track stock levels, 30-day average daily sales, reorder dates, and record daily sales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddForm}
            className="rounded-lg bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            + Add item
          </button>
          <label className="cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal-600">
            <span>Import CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportCsv}
              className="sr-only"
              aria-label="Import inventory CSV file"
            />
          </label>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={enriched.length === 0}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            Export CSV
          </button>
        </div>
      </div>

      {fileError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{fileError}</span>
          <button
            type="button"
            onClick={() => setFileError(null)}
            className="font-semibold underline"
          >
            Try again
          </button>
        </div>
      )}

      {importErrors.length > 0 && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold">
              CSV import skipped {importErrors.length} invalid row(s):
            </span>
            <button
              type="button"
              onClick={() => setImportErrors([])}
              className="underline font-semibold"
            >
              Dismiss
            </button>
          </div>
          <ul className="list-disc pl-4">
            {importErrors.slice(0, 5).map((err) => (
              <li key={`${err.row}-${err.message}`}>
                Row {err.row}: {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleFormSubmit}
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {editingId ? "Edit Inventory Item" : "Add Inventory Item"}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Cancel
            </button>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="inv-name" className="block text-xs font-medium mb-1">
                Item Name *
              </label>
              <input
                id="inv-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Basmati Rice 5kg"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-sku" className="block text-xs font-medium mb-1">
                SKU
              </label>
              <input
                id="inv-sku"
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="SKU-013"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-qty" className="block text-xs font-medium mb-1">
                Qty on Hand *
              </label>
              <input
                id="inv-qty"
                type="number"
                min="0"
                step="1"
                required
                value={form.qty}
                onChange={(e) => setForm({ ...form, qty: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-supplier" className="block text-xs font-medium mb-1">
                Supplier
              </label>
              <input
                id="inv-supplier"
                type="text"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                placeholder="Annapurna Agro"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-cost" className="block text-xs font-medium mb-1">
                Unit Cost (INR)
              </label>
              <input
                id="inv-cost"
                type="text"
                value={form.unitCost}
                onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-price" className="block text-xs font-medium mb-1">
                Selling Price (INR)
              </label>
              <input
                id="inv-price"
                type="text"
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-lead" className="block text-xs font-medium mb-1">
                Lead Time (days)
              </label>
              <input
                id="inv-lead"
                type="number"
                min="1"
                value={form.leadTimeDays}
                onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-safety" className="block text-xs font-medium mb-1">
                Safety Stock (days)
              </label>
              <input
                id="inv-safety"
                type="number"
                min="0"
                value={form.safetyStockDays}
                onChange={(e) => setForm({ ...form, safetyStockDays: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-semibold text-white"
            >
              {editingId ? "Save changes" : "Save item"}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <label htmlFor="inv-search" className="sr-only">
            Search inventory by name, SKU, or supplier
          </label>
          <input
            id="inv-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, SKU, or supplier..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          />
        </div>
        <div>
          <label htmlFor="inv-filter" className="sr-only">
            Filter inventory by status
          </label>
          <select
            id="inv-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "All" | StockStatus)}
            className="w-full sm:w-48 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          >
            <option value="All">All statuses ({enriched.length})</option>
            <option value="Out of stock">Out of stock</option>
            <option value="Low">Low</option>
            <option value="Reorder soon">Reorder soon</option>
            <option value="Dead stock">Dead stock</option>
            <option value="Healthy">Healthy</option>
          </select>
        </div>
      </div>

      {enriched.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No inventory items yet. Add your own products or load the sample 12-item shop dataset.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onLoadSample}
              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-semibold text-white"
            >
              Load sample inventory
            </button>
            <button
              type="button"
              onClick={openAddForm}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Add first item
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <tr>
                <th scope="col" className="px-4 py-3">Item / SKU</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3 text-right">Qty</th>
                <th scope="col" className="px-4 py-3 text-right">Avg/Day</th>
                <th scope="col" className="px-4 py-3 text-right">Days Left</th>
                <th scope="col" className="px-4 py-3 text-right">Reorder Pt</th>
                <th scope="col" className="px-4 py-3">Next Reorder</th>
                <th scope="col" className="px-4 py-3 text-right">Cost</th>
                <th scope="col" className="px-4 py-3">Record Sale</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-6 text-center text-sm text-slate-500">
                    No items match your search or filter.
                  </td>
                </tr>
              ) : (
                filtered.map(({ item, metrics }) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {item.sku} · {item.supplier}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusChip status={metrics.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {item.qty}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {metrics.avgDailySales.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {metrics.daysOfStockLeft !== null ? `${metrics.daysOfStockLeft}d` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {metrics.reorderPoint}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {metrics.predictedReorderDate ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatPaiseToINR(item.unitCostPaise)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <label htmlFor={`sale-${item.id}`} className="sr-only">
                          Sale quantity for {item.name}
                        </label>
                        <input
                          id={`sale-${item.id}`}
                          type="number"
                          min="1"
                          max={Math.max(1, item.qty)}
                          value={saleQtyMap[item.id] ?? "1"}
                          onChange={(e) =>
                            setSaleQtyMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono"
                        />
                        <button
                          type="button"
                          disabled={item.qty <= 0}
                          onClick={() => {
                            const q = Math.max(1, Math.round(Number(saleQtyMap[item.id] ?? "1") || 1));
                            onRecordSale(item.id, q);
                          }}
                          className="rounded bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 disabled:opacity-40"
                        >
                          Sell
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          className="text-xs font-semibold text-rose-700 dark:text-rose-400 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
