"use client";

import { useState, type ChangeEvent } from "react";
import { formatPaiseToINR } from "@/lib/money";
import { MAX_CSV_BYTES, MAX_PASTE_CHARS } from "@/lib/parse/csv";
import type {
  AuditResult,
  DisputeEmailResponse,
  ParseError,
} from "@/lib/types";

interface InvoiceAuditSectionProps {
  poText: string;
  invoiceText: string;
  onChangePoText: (v: string) => void;
  onChangeInvoiceText: (v: string) => void;
  hasPoDraft: boolean;
  onUsePoDraft: () => void;
  onLoadSampleAudit: () => void;
  onRunAudit: () => void;
  poErrors: ParseError[];
  invoiceErrors: ParseError[];
  auditResult: AuditResult | null;
  disputeEmail: DisputeEmailResponse | null;
  emailLoading: boolean;
  emailError: string | null;
  onRetryEmail: () => void;
  onUseTemplateEmail: () => void;
  onReceiveIntoStock: () => void;
  stockReceivedMessage: string | null;
}

export function InvoiceAuditSection({
  poText,
  invoiceText,
  onChangePoText,
  onChangeInvoiceText,
  hasPoDraft,
  onUsePoDraft,
  onLoadSampleAudit,
  onRunAudit,
  poErrors,
  invoiceErrors,
  auditResult,
  disputeEmail,
  emailLoading,
  emailError,
  onRetryEmail,
  onUseTemplateEmail,
  onReceiveIntoStock,
  stockReceivedMessage,
}: InvoiceAuditSectionProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showReason, setShowReason] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleCsvUpload(
    e: ChangeEvent<HTMLInputElement>,
    target: "po" | "invoice"
  ) {
    setUploadError(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setUploadError("Only .csv files are accepted.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setUploadError("CSV file must be 1 MB or smaller.");
      return;
    }

    const content = (await file.text()).slice(0, MAX_PASTE_CHARS);
    if (target === "po") {
      onChangePoText(content);
    } else {
      onChangeInvoiceText(content);
    }
  }

  async function handleCopyEmail() {
    if (!disputeEmail) return;
    try {
      await navigator.clipboard.writeText(
        `Subject: ${disputeEmail.subject}\n\n${disputeEmail.body}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <section
      id="invoice-audit"
      aria-labelledby="audit-heading"
      className="scroll-mt-20 space-y-5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="audit-heading"
            className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
          >
            Supplier Invoice Auditor
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Compare your Purchase Order against the supplier invoice in exact paise (Rs 1 tolerance) before paying.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onUsePoDraft}
            disabled={!hasPoDraft}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Use my PO draft
          </button>
          <button
            type="button"
            onClick={onLoadSampleAudit}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Load sample PO &amp; invoice
          </button>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between"
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="underline font-semibold"
          >
            Try again
          </button>
        </div>
      )}

      {/* Inputs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="po-input"
              className="text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              1. Purchase Order (CSV / Text)
            </label>
            <label className="cursor-pointer text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline">
              Upload .csv
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleCsvUpload(e, "po")}
                className="sr-only"
                aria-label="Upload Purchase Order CSV"
              />
            </label>
          </div>
          <textarea
            id="po-input"
            rows={7}
            maxLength={MAX_PASTE_CHARS}
            value={poText}
            onChange={(e) => onChangePoText(e.target.value)}
            placeholder={"item,qty,rate,tax%\nBasmati Rice 5kg,50,380,5"}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          />
          {poErrors.length > 0 && (
            <div role="status" className="text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
              {poErrors.slice(0, 4).map((err) => (
                <p key={`po-${err.row}-${err.message}`}>
                  Row {err.row}: {err.message}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="invoice-input"
              className="text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              2. Supplier Invoice (CSV / Text)
            </label>
            <label className="cursor-pointer text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline">
              Upload .csv
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleCsvUpload(e, "invoice")}
                className="sr-only"
                aria-label="Upload Supplier Invoice CSV"
              />
            </label>
          </div>
          <textarea
            id="invoice-input"
            rows={7}
            maxLength={MAX_PASTE_CHARS}
            value={invoiceText}
            onChange={(e) => onChangeInvoiceText(e.target.value)}
            placeholder={"invoice_no,item,qty,rate,tax%,tax_amount,line_total,grand_total"}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          />
          {invoiceErrors.length > 0 && (
            <div role="status" className="text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
              {invoiceErrors.slice(0, 4).map((err) => (
                <p key={`inv-${err.row}-${err.message}`}>
                  Row {err.row}: {err.message}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="audit-run"
          onClick={onRunAudit}
          className="rounded-lg bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          Run Invoice Audit
        </button>
      </div>

      {/* Results */}
      {!auditResult ? (
        <div
          id="audit-results"
          className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center space-y-3"
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Paste or upload a Purchase Order and Supplier Invoice above, then run the audit.
          </p>
          <button
            type="button"
            onClick={onLoadSampleAudit}
            className="rounded-lg border border-teal-600 px-4 py-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40"
          >
            Load sample PO &amp; dirty invoice
          </button>
        </div>
      ) : (
        <div id="audit-results" className="space-y-5">
          {/* Verdict Banner */}
          <div
            data-testid="verdict"
            className={`rounded-xl border p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${
              auditResult.verdict === "Safe to pay"
                ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30"
                : "border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30"
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    auditResult.verdict === "Safe to pay"
                      ? "bg-emerald-700 text-white"
                      : "bg-rose-700 text-white"
                  }`}
                >
                  {auditResult.verdict === "Safe to pay" ? "✓ Safe to pay" : "! Dispute before paying"}
                </span>
                {auditResult.invoiceNumber && (
                  <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Invoice: {auditResult.invoiceNumber}
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {auditResult.discrepancies.length === 0
                  ? `0 issues found across ${auditResult.totalLinesAudited} line(s). Total: ${formatPaiseToINR(auditResult.invoiceTotalPaise, { showZeroDecimals: true })}.`
                  : `${auditResult.discrepancies.length} issue(s) found: ${formatPaiseToINR(auditResult.totalOverchargedPaise, { showZeroDecimals: true })} overcharged · ${formatPaiseToINR(auditResult.totalUnderchargedPaise, { showZeroDecimals: true })} short/missing.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="receive-stock"
                onClick={onReceiveIntoStock}
                disabled={auditResult.verifiedLines.length === 0}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900"
              >
                Receive verified qty into stock
              </button>
            </div>
          </div>

          {stockReceivedMessage && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
            >
              {stockReceivedMessage}
            </div>
          )}

          {/* Discrepancy Ledger */}
          <div
            data-testid="discrepancy-ledger"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Line-by-Line Discrepancy Ledger
            </h3>

            {auditResult.discrepancies.length === 0 ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                Every invoice line matches the Purchase Order within Rs 1 tolerance.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  <thead className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th scope="col" className="pb-2 pr-3">Line</th>
                      <th scope="col" className="pb-2 px-2">Issue Type</th>
                      <th scope="col" className="pb-2 px-2">Item</th>
                      <th scope="col" className="pb-2 px-2">PO vs Invoice</th>
                      <th scope="col" className="pb-2 pl-2 text-right">Difference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {auditResult.discrepancies.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5 pr-3 font-mono text-xs whitespace-nowrap">
                          {d.lineNumber !== null ? `Line ${d.lineNumber}` : "Summary"}
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-slate-900 dark:text-slate-100">
                          {d.label}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {d.item}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {d.detail}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {d.poValue ?? "—"} → {d.invoiceValue ?? "—"}
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            d.differencePaise > 0
                              ? "text-rose-700 dark:text-rose-400"
                              : d.differencePaise < 0
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {d.differencePaise > 0
                            ? `+${formatPaiseToINR(d.differencePaise, { showZeroDecimals: true })}`
                            : d.differencePaise < 0
                              ? `-${formatPaiseToINR(Math.abs(d.differencePaise), { showZeroDecimals: true })}`
                              : "Duplicate"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Dispute Resolution Draft */}
          <div
            data-testid="dispute-email"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Dispute Resolution Email Draft
                </h3>
                {disputeEmail && (
                  <button
                    type="button"
                    onClick={() => setShowReason((v) => !v)}
                    title={
                      disputeEmail.mode === "template"
                        ? `Template mode: ${disputeEmail.fallbackReason ?? "fallback"}`
                        : "Generated by Gemini"
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      disputeEmail.mode === "ai"
                        ? "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                        : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                    }`}
                  >
                    {disputeEmail.mode === "ai" ? "AI draft" : "Template mode"}
                    {disputeEmail.mode === "template" && disputeEmail.fallbackReason
                      ? showReason
                        ? ` (${disputeEmail.fallbackReason})`
                        : " ⓘ"
                      : ""}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onUseTemplateEmail}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Use template
                </button>
                <button
                  type="button"
                  onClick={onRetryEmail}
                  disabled={emailLoading}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  {emailLoading ? "Drafting..." : "Regenerate"}
                </button>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  disabled={!disputeEmail}
                  className="rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {copied ? "Copied ✓" : "Copy email"}
                </button>
              </div>
            </div>

            {emailError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2"
              >
                <span>{emailError}</span>
                <div className="flex gap-2">
                  <button type="button" onClick={onRetryEmail} className="underline font-semibold">
                    Try again
                  </button>
                  <button type="button" onClick={onUseTemplateEmail} className="underline font-semibold">
                    Use template
                  </button>
                </div>
              </div>
            )}

            {disputeEmail ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2 text-sm">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Subject: {disputeEmail.subject}
                </p>
                <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {disputeEmail.body}
                </pre>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {emailLoading ? "Preparing dispute draft..." : "Run an audit to generate the vendor email."}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
