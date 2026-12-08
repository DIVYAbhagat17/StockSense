import {
  TOLERANCE_PAISE,
  calcLineTotalPaise,
  calcTaxPaise,
  formatPaiseToINR,
} from "@/lib/money";
import type {
  AuditResult,
  Discrepancy,
  ParsedDocument,
  VerifiedReceiptLine,
} from "@/lib/types";

function normalizeItemName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export interface ReconcileOptions {
  existingInvoiceNumbers?: string[];
}

/**
 * Deterministic PO vs Supplier Invoice reconciliation engine.
 * All monetary math is performed in integer paise with Rs 1 (100 paise) tolerance.
 */
export function reconcileDocuments(
  po: ParsedDocument,
  invoice: ParsedDocument,
  options?: ReconcileOptions
): AuditResult {
  const discrepancies: Discrepancy[] = [];
  const verifiedLines: VerifiedReceiptLine[] = [];
  let discIdx = 0;
  const nextId = () => `disc-${++discIdx}`;

  const existingSet = new Set(
    (options?.existingInvoiceNumbers ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean)
  );

  if (invoice.invoiceNumber && existingSet.has(invoice.invoiceNumber.trim().toLowerCase())) {
    discrepancies.push({
      id: nextId(),
      type: "duplicate_invoice_number",
      label: "Duplicate invoice number",
      lineNumber: null,
      item: invoice.invoiceNumber,
      poValue: "Unique invoice required",
      invoiceValue: invoice.invoiceNumber,
      differencePaise: 0,
      impact: "info",
      detail: `Invoice "${invoice.invoiceNumber}" was already audited earlier.`,
    });
  }

  const poByItem = new Map<string, (typeof po.lines)[number]>();
  for (const poLine of po.lines) {
    const key = normalizeItemName(poLine.item);
    if (!poByItem.has(key)) {
      poByItem.set(key, poLine);
    }
  }

  const seenInvoiceItems = new Set<string>();
  const matchedPoKeys = new Set<string>();
  const dirtyInvoiceLineNumbers = new Set<number>();

  let poTotalPaise = 0;
  for (const poLine of po.lines) {
    poTotalPaise += calcLineTotalPaise(poLine.qty, poLine.ratePaise, poLine.taxPercent).totalPaise;
  }

  let sumInvoiceLinesPaise = 0;

  for (const invLine of invoice.lines) {
    const key = normalizeItemName(invLine.item);
    const invCalc = calcLineTotalPaise(invLine.qty, invLine.ratePaise, invLine.taxPercent);
    const effectiveInvLineTotal = invLine.lineTotalPaise ?? invCalc.totalPaise;
    sumInvoiceLinesPaise += effectiveInvLineTotal;

    // 1. Check duplicate line on invoice
    if (seenInvoiceItems.has(key)) {
      dirtyInvoiceLineNumbers.add(invLine.lineNumber);
      discrepancies.push({
        id: nextId(),
        type: "duplicate_line",
        label: "Duplicate line",
        lineNumber: invLine.lineNumber,
        item: invLine.item,
        poValue: "1 line",
        invoiceValue: `Duplicate (qty ${invLine.qty})`,
        differencePaise: effectiveInvLineTotal,
        impact: "overcharge",
        detail: `Line ${invLine.lineNumber}: "${invLine.item}" is billed more than once (+${formatPaiseToINR(effectiveInvLineTotal)}).`,
      });
      continue;
    }
    seenInvoiceItems.add(key);

    // 2. Check tax calculation error & line total arithmetic error (independent of PO)
    const invSubtotal = invCalc.subtotalPaise;
    const expectedTax = invCalc.taxPaise;

    if (invLine.taxAmountPaise !== undefined) {
      const taxDiff = invLine.taxAmountPaise - expectedTax;
      if (Math.abs(taxDiff) > TOLERANCE_PAISE) {
        dirtyInvoiceLineNumbers.add(invLine.lineNumber);
        discrepancies.push({
          id: nextId(),
          type: "tax_calculation_error",
          label: "Tax calculation error",
          lineNumber: invLine.lineNumber,
          item: invLine.item,
          poValue: formatPaiseToINR(expectedTax, { showZeroDecimals: true }),
          invoiceValue: formatPaiseToINR(invLine.taxAmountPaise, { showZeroDecimals: true }),
          differencePaise: taxDiff,
          impact: taxDiff > 0 ? "overcharge" : "undercharge",
          detail: `Line ${invLine.lineNumber}: Tax on ${invLine.item} should be ${formatPaiseToINR(expectedTax, { showZeroDecimals: true })} (${invLine.taxPercent}%), billed ${formatPaiseToINR(invLine.taxAmountPaise, { showZeroDecimals: true })}.`,
        });
      }
    }

    if (invLine.lineTotalPaise !== undefined) {
      const baseTax = invLine.taxAmountPaise ?? expectedTax;
      const expectedTotal = invSubtotal + baseTax;
      const lineDiff = invLine.lineTotalPaise - expectedTotal;
      if (Math.abs(lineDiff) > TOLERANCE_PAISE) {
        dirtyInvoiceLineNumbers.add(invLine.lineNumber);
        discrepancies.push({
          id: nextId(),
          type: "line_total_arithmetic_error",
          label: "Line-total arithmetic error",
          lineNumber: invLine.lineNumber,
          item: invLine.item,
          poValue: formatPaiseToINR(expectedTotal, { showZeroDecimals: true }),
          invoiceValue: formatPaiseToINR(invLine.lineTotalPaise, { showZeroDecimals: true }),
          differencePaise: lineDiff,
          impact: lineDiff > 0 ? "overcharge" : "undercharge",
          detail: `Line ${invLine.lineNumber}: Line total for ${invLine.item} should be ${formatPaiseToINR(expectedTotal, { showZeroDecimals: true })}, billed ${formatPaiseToINR(invLine.lineTotalPaise, { showZeroDecimals: true })}.`,
        });
      }
    }

    // 3. Match against PO
    const poLine = poByItem.get(key);
    if (!poLine) {
      dirtyInvoiceLineNumbers.add(invLine.lineNumber);
      discrepancies.push({
        id: nextId(),
        type: "extra_item_not_on_po",
        label: "Item on invoice but not on PO",
        lineNumber: invLine.lineNumber,
        item: invLine.item,
        poValue: "Not ordered",
        invoiceValue: `${invLine.qty} x ${formatPaiseToINR(invLine.ratePaise)}`,
        differencePaise: effectiveInvLineTotal,
        impact: "overcharge",
        detail: `Line ${invLine.lineNumber}: "${invLine.item}" is not on the Purchase Order (+${formatPaiseToINR(effectiveInvLineTotal)}).`,
      });
      continue;
    }

    matchedPoKeys.add(key);

    // Verified receipt quantity never exceeds PO quantity
    verifiedLines.push({
      item: poLine.item,
      verifiedQty: Math.min(poLine.qty, invLine.qty),
      ratePaise: poLine.ratePaise,
      taxPercent: poLine.taxPercent,
    });

    // 3a. Unit-price check
    if (invLine.ratePaise > poLine.ratePaise) {
      const commonQty = Math.min(invLine.qty, poLine.qty);
      const priceDiffPaise = Math.round(
        (invLine.ratePaise - poLine.ratePaise) * commonQty * (1 + poLine.taxPercent / 100)
      );
      if (priceDiffPaise > TOLERANCE_PAISE) {
        dirtyInvoiceLineNumbers.add(invLine.lineNumber);
        discrepancies.push({
          id: nextId(),
          type: "unit_price_overcharge",
          label: "Unit-price overcharge",
          lineNumber: invLine.lineNumber,
          item: invLine.item,
          poValue: formatPaiseToINR(poLine.ratePaise),
          invoiceValue: formatPaiseToINR(invLine.ratePaise),
          differencePaise: priceDiffPaise,
          impact: "overcharge",
          detail: `Line ${invLine.lineNumber}: ${invLine.item} billed at ${formatPaiseToINR(invLine.ratePaise)} vs PO rate ${formatPaiseToINR(poLine.ratePaise)} (+${formatPaiseToINR(priceDiffPaise, { showZeroDecimals: true })} incl. GST).`,
        });
      }
    }

    // 3b. Quantity drift
    if (invLine.qty > poLine.qty) {
      const extraQty = invLine.qty - poLine.qty;
      const driftPaise = calcLineTotalPaise(extraQty, invLine.ratePaise, poLine.taxPercent).totalPaise;
      dirtyInvoiceLineNumbers.add(invLine.lineNumber);
      discrepancies.push({
        id: nextId(),
        type: "quantity_drift_over",
        label: "Quantity drift (over-billed)",
        lineNumber: invLine.lineNumber,
        item: invLine.item,
        poValue: String(poLine.qty),
        invoiceValue: String(invLine.qty),
        differencePaise: driftPaise,
        impact: "overcharge",
        detail: `Line ${invLine.lineNumber}: ${invLine.item} billed for ${invLine.qty} units vs ${poLine.qty} ordered (+${extraQty} units, +${formatPaiseToINR(driftPaise, { showZeroDecimals: true })}).`,
      });
    } else if (invLine.qty < poLine.qty) {
      const shortQty = poLine.qty - invLine.qty;
      const shortPaise = calcLineTotalPaise(shortQty, poLine.ratePaise, poLine.taxPercent).totalPaise;
      dirtyInvoiceLineNumbers.add(invLine.lineNumber);
      discrepancies.push({
        id: nextId(),
        type: "quantity_drift_short",
        label: "Quantity drift (short delivery)",
        lineNumber: invLine.lineNumber,
        item: invLine.item,
        poValue: String(poLine.qty),
        invoiceValue: String(invLine.qty),
        differencePaise: -shortPaise,
        impact: "undercharge",
        detail: `Line ${invLine.lineNumber}: ${invLine.item} short delivered (${invLine.qty} billed vs ${poLine.qty} ordered, -${shortQty} units).`,
      });
    }

    // 3c. Tax-rate mismatch
    if (invLine.taxPercent !== poLine.taxPercent) {
      const poTaxOnInv = calcTaxPaise(invSubtotal, poLine.taxPercent);
      const invTaxExpected = calcTaxPaise(invSubtotal, invLine.taxPercent);
      const taxRateDiff = invTaxExpected - poTaxOnInv;
      if (Math.abs(taxRateDiff) > TOLERANCE_PAISE) {
        dirtyInvoiceLineNumbers.add(invLine.lineNumber);
        discrepancies.push({
          id: nextId(),
          type: "tax_rate_mismatch",
          label: "Tax-rate mismatch",
          lineNumber: invLine.lineNumber,
          item: invLine.item,
          poValue: `${poLine.taxPercent}% GST`,
          invoiceValue: `${invLine.taxPercent}% GST`,
          differencePaise: taxRateDiff,
          impact: taxRateDiff > 0 ? "overcharge" : "undercharge",
          detail: `Line ${invLine.lineNumber}: ${invLine.item} charged ${invLine.taxPercent}% GST vs ${poLine.taxPercent}% on PO (${taxRateDiff > 0 ? "+" : ""}${formatPaiseToINR(taxRateDiff, { showZeroDecimals: true })}).`,
        });
      }
    }
  }

  // 4. Items on PO but missing from invoice
  for (const poLine of po.lines) {
    const key = normalizeItemName(poLine.item);
    if (!matchedPoKeys.has(key)) {
      const missingTotal = calcLineTotalPaise(poLine.qty, poLine.ratePaise, poLine.taxPercent).totalPaise;
      discrepancies.push({
        id: nextId(),
        type: "missing_item_on_invoice",
        label: "Item on PO but missing on invoice",
        lineNumber: null,
        item: poLine.item,
        poValue: `${poLine.qty} x ${formatPaiseToINR(poLine.ratePaise)}`,
        invoiceValue: "Missing",
        differencePaise: -missingTotal,
        impact: "undercharge",
        detail: `PO Line ${poLine.lineNumber}: "${poLine.item}" (${poLine.qty} units) was ordered but missing from the invoice.`,
      });
    }
  }

  // 5. Invoice grand-total mismatch
  const invoiceTotalPaise = invoice.statedGrandTotalPaise ?? sumInvoiceLinesPaise;
  if (invoice.statedGrandTotalPaise !== null) {
    const grandDiff = invoice.statedGrandTotalPaise - sumInvoiceLinesPaise;
    if (Math.abs(grandDiff) > TOLERANCE_PAISE) {
      discrepancies.push({
        id: nextId(),
        type: "grand_total_mismatch",
        label: "Invoice grand-total mismatch",
        lineNumber: null,
        item: "Grand Total",
        poValue: formatPaiseToINR(sumInvoiceLinesPaise, { showZeroDecimals: true }),
        invoiceValue: formatPaiseToINR(invoice.statedGrandTotalPaise, { showZeroDecimals: true }),
        differencePaise: grandDiff,
        impact: grandDiff > 0 ? "overcharge" : "undercharge",
        detail: `Stated grand total ${formatPaiseToINR(invoice.statedGrandTotalPaise, { showZeroDecimals: true })} does not match sum of invoice lines ${formatPaiseToINR(sumInvoiceLinesPaise, { showZeroDecimals: true })} (${grandDiff > 0 ? "+" : ""}${formatPaiseToINR(grandDiff, { showZeroDecimals: true })}).`,
      });
    }
  }

  let totalOverchargedPaise = 0;
  let totalUnderchargedPaise = 0;
  const issuesByType: Record<string, number> = {};

  for (const d of discrepancies) {
    issuesByType[d.label] = (issuesByType[d.label] ?? 0) + 1;
    if (d.differencePaise > 0) {
      totalOverchargedPaise += d.differencePaise;
    } else if (d.differencePaise < 0) {
      totalUnderchargedPaise += Math.abs(d.differencePaise);
    }
  }

  const totalLinesAudited = invoice.lines.length;
  const cleanLinesCount = Math.max(0, totalLinesAudited - dirtyInvoiceLineNumbers.size);
  const verdict = discrepancies.length === 0 ? "Safe to pay" : "Dispute before paying";

  return {
    invoiceNumber: invoice.invoiceNumber,
    discrepancies,
    totalOverchargedPaise,
    totalUnderchargedPaise,
    issuesByType,
    verdict,
    verifiedLines,
    totalLinesAudited,
    cleanLinesCount,
    poTotalPaise,
    invoiceTotalPaise,
  };
}
