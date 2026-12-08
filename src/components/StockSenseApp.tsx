"use client";

import { useEffect, useMemo, useState } from "react";
import { HealthDashboard } from "@/components/HealthDashboard";
import { InventorySection } from "@/components/InventorySection";
import { InvoiceAuditSection } from "@/components/InvoiceAuditSection";
import { ReorderAndDeadStockSection } from "@/components/ReorderAndDeadStockSection";
import { reconcileDocuments } from "@/lib/audit/reconcile";
import {
  computeAllInventoryMetrics,
  getDeadStockList,
  getReorderList,
  toIsoDate,
  type EnrichedInventoryItem,
} from "@/lib/inventory/metrics";
import {
  SAMPLE_INVOICE_DIRTY_CSV,
  SAMPLE_PO_CSV,
  buildSampleInventory,
} from "@/lib/inventory/sampleData";
import { parseDocumentCsv } from "@/lib/parse/csv";
import { computeHealthScore, computeHeadlineKpis } from "@/lib/scoring/health";
import type {
  AuditResult,
  DisputeEmailResponse,
  InventoryItem,
  ParseError,
} from "@/lib/types";

const LS_INVENTORY_KEY = "stocksense_inventory_v1";
const LS_INVOICES_KEY = "stocksense_audited_invoices_v1";
const LS_THEME_KEY = "stocksense_theme_v1";

function buildClientTemplateEmail(audit: AuditResult): DisputeEmailResponse {
  const invLabel = audit.invoiceNumber ? `Invoice ${audit.invoiceNumber}` : "your recent invoice";
  if (audit.discrepancies.length === 0) {
    return {
      subject: `Payment Confirmation: ${invLabel} Verified`,
      body: `Dear Supplier,\n\nWe have audited ${invLabel} against our Purchase Order and found no discrepancies.\n\nRegards,\nAccounts & Inventory Team`,
      mode: "template",
      fallbackReason: "client template",
    };
  }
  const lines = audit.discrepancies.map((d, idx) => {
    const lineRef = d.lineNumber !== null ? `Line ${d.lineNumber}` : "Summary";
    return `${idx + 1}. [${lineRef}] ${d.label} — ${d.item}\n   ${d.detail}`;
  });
  return {
    subject: `Dispute & Credit Note Request: ${invLabel} (${audit.discrepancies.length} issue(s) found)`,
    body: [
      "Dear Supplier,",
      "",
      `During our Purchase Order reconciliation for ${invLabel}, we found ${audit.discrepancies.length} discrepancy(ies):`,
      "",
      ...lines,
      "",
      "Kindly issue a revised invoice or credit note before we process payment.",
      "",
      "Regards,",
      "Accounts & Inventory Team",
    ].join("\n"),
    mode: "template",
    fallbackReason: "client template",
  };
}

export function StockSenseApp() {
  const [today] = useState(() => new Date());
  const [darkMode, setDarkMode] = useState(false);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [poDraftSkus, setPoDraftSkus] = useState<string[]>([]);
  const [auditedInvoiceNumbers, setAuditedInvoiceNumbers] = useState<string[]>([]);

  const [poText, setPoText] = useState("");
  const [invoiceText, setInvoiceText] = useState("");
  const [poErrors, setPoErrors] = useState<ParseError[]>([]);
  const [invoiceErrors, setInvoiceErrors] = useState<ParseError[]>([]);
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [disputeEmail, setDisputeEmail] = useState<DisputeEmailResponse | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [stockReceivedMessage, setStockReceivedMessage] = useState<string | null>(null);

  useEffect(() => {
    const hydrate = () => {
      try {
        const savedTheme = localStorage.getItem(LS_THEME_KEY);
        const prefersDark =
          savedTheme === "dark" ||
          (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches);
        setDarkMode(prefersDark);
        document.documentElement.classList.toggle("dark", prefersDark);

        const rawInv = localStorage.getItem(LS_INVENTORY_KEY);
        if (rawInv) {
          const parsed = JSON.parse(rawInv);
          if (Array.isArray(parsed)) setItems(parsed);
        }
        const rawInvs = localStorage.getItem(LS_INVOICES_KEY);
        if (rawInvs) {
          const parsed = JSON.parse(rawInvs);
          if (Array.isArray(parsed)) setAuditedInvoiceNumbers(parsed);
        }
      } catch {
        // Ignore corrupt localStorage
      } finally {
        setHydrated(true);
      }
    };
    const timer = window.setTimeout(hydrate, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(LS_INVENTORY_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota errors
    }
  }, [items, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(LS_INVOICES_KEY, JSON.stringify(auditedInvoiceNumbers));
    } catch {
      // Ignore quota errors
    }
  }, [auditedInvoiceNumbers, hydrated]);

  function toggleDarkMode() {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(LS_THEME_KEY, next ? "dark" : "light");
    } catch {
      // Ignore
    }
  }

  const enriched = useMemo(() => computeAllInventoryMetrics(items, today), [items, today]);
  const reorderList = useMemo(() => getReorderList(enriched), [enriched]);
  const deadStockList = useMemo(() => getDeadStockList(enriched), [enriched]);
  const health = useMemo(
    () => computeHealthScore(enriched, auditResult),
    [enriched, auditResult]
  );
  const kpis = useMemo(
    () => computeHeadlineKpis(enriched, auditResult),
    [enriched, auditResult]
  );

  async function requestDisputeEmail(audit: AuditResult) {
    setEmailLoading(true);
    setEmailError(null);
    try {
      const res = await fetch("/api/dispute-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: audit.invoiceNumber,
          discrepancies: audit.discrepancies,
          totalOverchargedPaise: audit.totalOverchargedPaise,
          totalUnderchargedPaise: audit.totalUnderchargedPaise,
          verdict: audit.verdict,
        }),
      });
      const data = (await res.json()) as DisputeEmailResponse & { error?: string };
      if (data && typeof data.subject === "string" && typeof data.body === "string") {
        setDisputeEmail(data);
      } else {
        setDisputeEmail(buildClientTemplateEmail(audit));
      }
    } catch {
      setEmailError("Could not reach email service. You can retry or use the local template.");
      setDisputeEmail(buildClientTemplateEmail(audit));
    } finally {
      setEmailLoading(false);
    }
  }

  async function executeAudit(poRaw: string, invRaw: string, priorInvoices = auditedInvoiceNumbers) {
    setStockReceivedMessage(null);
    const parsedPo = parseDocumentCsv(poRaw);
    const parsedInv = parseDocumentCsv(invRaw);
    setPoErrors(parsedPo.errors);
    setInvoiceErrors(parsedInv.errors);

    const result = reconcileDocuments(parsedPo, parsedInv, {
      existingInvoiceNumbers: priorInvoices,
    });
    setAuditResult(result);

    if (
      result.invoiceNumber &&
      !priorInvoices.some((n) => n.toLowerCase() === result.invoiceNumber!.toLowerCase())
    ) {
      setAuditedInvoiceNumbers([...priorInvoices, result.invoiceNumber]);
    }

    await requestDisputeEmail(result);
  }

  async function handleTryDemo() {
    const sampleItems = buildSampleInventory(today);
    setItems(sampleItems);
    setPoDraftSkus(["SKU-001", "SKU-002", "SKU-003", "SKU-006", "SKU-008"]);
    setAuditedInvoiceNumbers([]);
    setPoText(SAMPLE_PO_CSV);
    setInvoiceText(SAMPLE_INVOICE_DIRTY_CSV);

    await executeAudit(SAMPLE_PO_CSV, SAMPLE_INVOICE_DIRTY_CSV, []);
    setTimeout(() => {
      document.getElementById("audit-results")?.scrollIntoView({ behavior: "smooth" });
    }, 80);
  }

  function handleUseOwnData() {
    setItems([]);
    setPoDraftSkus([]);
    setAuditedInvoiceNumbers([]);
    setPoText("");
    setInvoiceText("");
    setPoErrors([]);
    setInvoiceErrors([]);
    setAuditResult(null);
    setDisputeEmail(null);
    setStockReceivedMessage(null);
    document.getElementById("inventory")?.scrollIntoView({ behavior: "smooth" });
  }

  function handleAddItem(newItem: Omit<InventoryItem, "id" | "salesHistory">) {
    setItems((prev) => [
      ...prev,
      { ...newItem, id: `item-${Date.now()}`, salesHistory: [] },
    ]);
  }

  function handleUpdateItem(id: string, patch: Omit<InventoryItem, "id" | "salesHistory">) {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
    );
  }

  function handleDeleteItem(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }

  function handleRecordSale(id: string, qty: number) {
    const todayIso = toIsoDate(today);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const sold = Math.min(it.qty, qty);
        if (sold <= 0) return it;
        return {
          ...it,
          qty: it.qty - sold,
          salesHistory: [...it.salesHistory, { date: todayIso, qty: sold }],
        };
      })
    );
  }

  function handleImportItems(imported: Omit<InventoryItem, "id" | "salesHistory">[]) {
    setItems((prev) => [
      ...prev,
      ...imported.map((it, idx) => ({
        ...it,
        id: `import-${Date.now()}-${idx}`,
        salesHistory: [],
      })),
    ]);
  }

  function handleAddToPoDraft(entry: EnrichedInventoryItem) {
    setPoDraftSkus((prev) =>
      prev.includes(entry.item.sku)
        ? prev.filter((s) => s !== entry.item.sku)
        : [...prev, entry.item.sku]
    );
  }

  function buildPoCsvFromDraft(): string {
    const selected = enriched.filter(({ item }) => poDraftSkus.includes(item.sku));
    const lines = ["item,qty,rate,tax%"];
    for (const { item, metrics } of selected) {
      const qty = Math.max(1, metrics.suggestedOrderQty || 10);
      const rate = (item.unitCostPaise / 100).toFixed(2);
      lines.push(`${item.name},${qty},${rate},5`);
    }
    return lines.join("\n");
  }

  function handleUseDraftInAuditor() {
    if (poDraftSkus.length === 0) return;
    setPoText(buildPoCsvFromDraft());
    document.getElementById("invoice-audit")?.scrollIntoView({ behavior: "smooth" });
  }

  function handleReceiveIntoStock() {
    if (!auditResult || auditResult.verifiedLines.length === 0) return;
    let updatedCount = 0;
    let totalUnits = 0;

    setItems((prev) => {
      const next = [...prev];
      for (const line of auditResult.verifiedLines) {
        if (line.verifiedQty <= 0) continue;
        const idx = next.findIndex(
          (it) => it.name.trim().toLowerCase() === line.item.trim().toLowerCase()
        );
        if (idx !== -1) {
          next[idx] = { ...next[idx], qty: next[idx].qty + line.verifiedQty };
          updatedCount += 1;
          totalUnits += line.verifiedQty;
        }
      }
      return next;
    });

    setStockReceivedMessage(
      `Received ${totalUnits} verified unit(s) across ${updatedCount} item(s) into inventory (over-billed quantities excluded).`
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6"
        >
          <a
            href="#dashboard"
            className="flex items-center gap-2 text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
              SS
            </span>
            <span>StockSense</span>
          </a>

          <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 overflow-x-auto">
            <a href="#dashboard" className="hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap">
              Dashboard
            </a>
            <a href="#inventory" className="hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap">
              Inventory
            </a>
            <a href="#reorder" className="hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap">
              Reorder
            </a>
            <a href="#invoice-audit" className="hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap">
              Invoice Audit
            </a>
          </div>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            {darkMode ? "Light" : "Dark"}
          </button>
        </nav>
      </header>

      {/* Compact Hero */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              Reorder smart. Pay right.
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Know what to reorder and catch every supplier overcharge.
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Forecast stockouts, draft Purchase Orders, audit GST invoices in exact paise, and receive verified stock—all in your browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="demo-button"
              onClick={handleTryDemo}
              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              Try demo (1 click)
            </button>
            <button
              type="button"
              onClick={handleUseOwnData}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200"
            >
              Use my own data
            </button>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 space-y-12">
        <HealthDashboard health={health} kpis={kpis} />

        <InventorySection
          enriched={enriched}
          onAddItem={handleAddItem}
          onUpdateItem={handleUpdateItem}
          onDeleteItem={handleDeleteItem}
          onRecordSale={handleRecordSale}
          onImportItems={handleImportItems}
          onLoadSample={() => setItems(buildSampleInventory(today))}
        />

        <ReorderAndDeadStockSection
          reorderList={reorderList}
          deadStockList={deadStockList}
          poDraftSkus={poDraftSkus}
          onAddToPoDraft={handleAddToPoDraft}
          onUseDraftInAuditor={handleUseDraftInAuditor}
        />

        <InvoiceAuditSection
          poText={poText}
          invoiceText={invoiceText}
          onChangePoText={setPoText}
          onChangeInvoiceText={setInvoiceText}
          hasPoDraft={poDraftSkus.length > 0}
          onUsePoDraft={handleUseDraftInAuditor}
          onLoadSampleAudit={() => {
            setPoText(SAMPLE_PO_CSV);
            setInvoiceText(SAMPLE_INVOICE_DIRTY_CSV);
          }}
          onRunAudit={() => executeAudit(poText, invoiceText)}
          poErrors={poErrors}
          invoiceErrors={invoiceErrors}
          auditResult={auditResult}
          disputeEmail={disputeEmail}
          emailLoading={emailLoading}
          emailError={emailError}
          onRetryEmail={() => {
            if (auditResult) requestDisputeEmail(auditResult);
          }}
          onUseTemplateEmail={() => {
            if (auditResult) setDisputeEmail(buildClientTemplateEmail(auditResult));
          }}
          onReceiveIntoStock={handleReceiveIntoStock}
          stockReceivedMessage={stockReceivedMessage}
        />
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
        StockSense — Deterministic inventory &amp; GST invoice auditing (INR paise). AI drafts only the dispute email.
      </footer>
    </div>
  );
}
