import { parseRupeesToPaise } from "@/lib/money";
import type { DocumentLine, InventoryItem, ParseError, ParsedDocument } from "@/lib/types";

export const MAX_PASTE_CHARS = 20_000;
export const MAX_CSV_LINES = 200;
export const MAX_CSV_BYTES = 1_048_576; // 1 MB

/**
 * Parse a single CSV line handling quoted values and escaped quotes.
 */
export function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

type ColumnMap = {
  item: number;
  qty: number;
  rate: number;
  taxPercent: number;
  taxAmount: number;
  lineTotal: number;
  grandTotal: number;
  invoiceNo: number;
};

function mapHeaders(headers: string[]): ColumnMap | null {
  const norm = headers.map(normalizeHeader);
  const find = (candidates: string[]) => norm.findIndex((h) => candidates.includes(h));

  const item = find(["item", "itemname", "name", "product", "description", "sku"]);
  const qty = find(["qty", "quantity", "units", "count"]);
  const rate = find(["rate", "unitprice", "unitrate", "price", "cost", "unitcost"]);
  const taxPercent = find(["tax", "taxpct", "taxpercent", "gst", "gstpct", "gstpercent"]);

  if (item === -1 || qty === -1 || rate === -1) {
    return null;
  }

  return {
    item,
    qty,
    rate,
    taxPercent,
    taxAmount: find(["taxamount", "taxamt", "gstamount"]),
    lineTotal: find(["linetotal", "total", "amount", "subtotal"]),
    grandTotal: find(["grandtotal", "invoicetotal", "nettotal"]),
    invoiceNo: find(["invoiceno", "invoicenumber", "invno", "billno"]),
  };
}

/**
 * Forgiving parser for Purchase Order and Supplier Invoice CSV / pasted text.
 * Bad rows are recorded in `errors` with 1-based row numbers instead of throwing.
 */
export function parseDocumentCsv(rawText: string): ParsedDocument {
  const errors: ParseError[] = [];
  const lines: DocumentLine[] = [];
  let invoiceNumber: string | null = null;
  let statedGrandTotalPaise: number | null = null;

  if (!rawText || !rawText.trim()) {
    return { lines, errors, invoiceNumber, statedGrandTotalPaise };
  }

  const trimmedInput = rawText.slice(0, MAX_PASTE_CHARS);
  const rawLines = trimmedInput.split(/\r?\n/);

  if (rawLines.length > MAX_CSV_LINES) {
    errors.push({
      row: MAX_CSV_LINES + 1,
      message: `Input exceeds ${MAX_CSV_LINES} lines; extra lines were ignored.`,
      raw: "",
    });
  }

  const boundedLines = rawLines.slice(0, MAX_CSV_LINES);
  let colMap: ColumnMap | null = null;
  let dataLineIndex = 0;

  for (let i = 0; i < boundedLines.length; i++) {
    const rowNum = i + 1;
    const raw = boundedLines[i].trim();
    if (!raw) continue;

    // Optional metadata lines outside the CSV table
    const invMeta = /^invoice\s*(?:no|number|#)?\s*[:=-]\s*(.+)$/i.exec(raw);
    if (invMeta && !raw.includes(",")) {
      invoiceNumber = invMeta[1].trim();
      continue;
    }
    const grandMeta = /^grand\s*total\s*[:=-]\s*(.+)$/i.exec(raw);
    if (grandMeta && !raw.includes(",")) {
      const parsed = parseRupeesToPaise(grandMeta[1]);
      if (parsed !== null) statedGrandTotalPaise = parsed;
      continue;
    }

    const cells = splitCsvLine(raw);

    if (!colMap) {
      const candidate = mapHeaders(cells);
      if (candidate) {
        colMap = candidate;
        continue;
      }
      // If first non-empty row doesn't look like a header, assume default order: item, qty, rate, tax%
      if (cells.length >= 3) {
        const maybeQty = Number(cells[1].replace(/,/g, ""));
        const maybeRate = parseRupeesToPaise(cells[2]);
        if (Number.isFinite(maybeQty) && maybeRate !== null) {
          colMap = {
            item: 0,
            qty: 1,
            rate: 2,
            taxPercent: cells.length >= 4 ? 3 : -1,
            taxAmount: -1,
            lineTotal: -1,
            grandTotal: -1,
            invoiceNo: -1,
          };
          // Fall through to parse this row as data!
        } else {
          errors.push({
            row: rowNum,
            message: "Missing required headers (expected: item, qty, rate, tax%).",
            raw,
          });
          return { lines, errors, invoiceNumber, statedGrandTotalPaise };
        }
      } else {
        errors.push({
          row: rowNum,
          message: "Could not detect header columns (expected: item, qty, rate, tax%).",
          raw,
        });
        return { lines, errors, invoiceNumber, statedGrandTotalPaise };
      }
    }

    const item = (cells[colMap.item] ?? "").trim();
    const qtyRaw = (cells[colMap.qty] ?? "").replace(/,/g, "").trim();
    const rateRaw = cells[colMap.rate] ?? "";
    const taxRaw =
      colMap.taxPercent !== -1
        ? (cells[colMap.taxPercent] ?? "0").replace(/%/g, "").trim()
        : "0";

    if (!item) {
      errors.push({ row: rowNum, message: "Missing item name.", raw });
      continue;
    }

    const qty = Number(qtyRaw);
    if (!Number.isFinite(qty) || qty <= 0) {
      errors.push({
        row: rowNum,
        message: `Invalid quantity "${qtyRaw}" (must be > 0).`,
        raw,
      });
      continue;
    }

    const ratePaise = parseRupeesToPaise(rateRaw);
    if (ratePaise === null || ratePaise < 0) {
      errors.push({
        row: rowNum,
        message: `Invalid rate "${rateRaw}".`,
        raw,
      });
      continue;
    }

    const taxPercent = taxRaw === "" ? 0 : Number(taxRaw);
    if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) {
      errors.push({
        row: rowNum,
        message: `Invalid tax% "${taxRaw}".`,
        raw,
      });
      continue;
    }

    let taxAmountPaise: number | undefined;
    if (colMap.taxAmount !== -1 && cells[colMap.taxAmount]) {
      const parsed = parseRupeesToPaise(cells[colMap.taxAmount]);
      if (parsed === null) {
        errors.push({
          row: rowNum,
          message: `Invalid tax_amount "${cells[colMap.taxAmount]}".`,
          raw,
        });
        continue;
      }
      taxAmountPaise = parsed;
    }

    let lineTotalPaise: number | undefined;
    if (colMap.lineTotal !== -1 && cells[colMap.lineTotal]) {
      const parsed = parseRupeesToPaise(cells[colMap.lineTotal]);
      if (parsed === null) {
        errors.push({
          row: rowNum,
          message: `Invalid line_total "${cells[colMap.lineTotal]}".`,
          raw,
        });
        continue;
      }
      lineTotalPaise = parsed;
    }

    let grandTotalPaise: number | undefined;
    if (colMap.grandTotal !== -1 && cells[colMap.grandTotal]) {
      const parsed = parseRupeesToPaise(cells[colMap.grandTotal]);
      if (parsed !== null) {
        grandTotalPaise = parsed;
        statedGrandTotalPaise = parsed;
      }
    }

    let rowInvoiceNo: string | undefined;
    if (colMap.invoiceNo !== -1 && cells[colMap.invoiceNo]) {
      rowInvoiceNo = cells[colMap.invoiceNo].trim();
      if (rowInvoiceNo && !invoiceNumber) {
        invoiceNumber = rowInvoiceNo;
      }
    }

    dataLineIndex += 1;
    lines.push({
      lineNumber: dataLineIndex,
      item,
      qty,
      ratePaise,
      taxPercent,
      taxAmountPaise,
      lineTotalPaise,
      grandTotalPaise,
      invoiceNumber: rowInvoiceNo,
    });
  }

  return { lines, errors, invoiceNumber, statedGrandTotalPaise };
}

/**
 * Neutralize CSV formula injection (Excel/Sheets) by prefixing leading =, +, -, @ with a single quote.
 */
export function sanitizeCsvCell(value: string | number): string {
  const str = String(value);
  const needsPrefix = /^[=+\-@]/.test(str.trimStart());
  const safe = needsPrefix ? `'${str}` : str;
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportInventoryCsv(items: InventoryItem[]): string {
  const headers = [
    "sku",
    "name",
    "qty",
    "unitCost",
    "sellingPrice",
    "supplier",
    "leadTimeDays",
    "safetyStockDays",
  ];
  const rows = items.map((it) =>
    [
      sanitizeCsvCell(it.sku),
      sanitizeCsvCell(it.name),
      sanitizeCsvCell(it.qty),
      sanitizeCsvCell((it.unitCostPaise / 100).toFixed(2)),
      sanitizeCsvCell((it.sellingPricePaise / 100).toFixed(2)),
      sanitizeCsvCell(it.supplier),
      sanitizeCsvCell(it.leadTimeDays),
      sanitizeCsvCell(it.safetyStockDays),
    ].join(",")
  );
  return [headers.join(","), ...rows].join("\n");
}

export function parseInventoryCsv(rawText: string): {
  items: Omit<InventoryItem, "id" | "salesHistory">[];
  errors: ParseError[];
} {
  const items: Omit<InventoryItem, "id" | "salesHistory">[] = [];
  const errors: ParseError[] = [];
  if (!rawText.trim()) return { items, errors };

  const rawLines = rawText.slice(0, MAX_PASTE_CHARS).split(/\r?\n/).slice(0, MAX_CSV_LINES);
  let headerIdx: Record<string, number> | null = null;

  for (let i = 0; i < rawLines.length; i++) {
    const rowNum = i + 1;
    const raw = rawLines[i].trim();
    if (!raw) continue;
    const cells = splitCsvLine(raw);

    if (!headerIdx) {
      const norm = cells.map(normalizeHeader);
      const nameIdx = norm.findIndex((h) => ["name", "item", "itemname", "product"].includes(h));
      const skuIdx = norm.findIndex((h) => ["sku", "code", "id"].includes(h));
      const qtyIdx = norm.findIndex((h) => ["qty", "quantity", "stock", "qtyonhand"].includes(h));
      const costIdx = norm.findIndex((h) => ["unitcost", "cost", "costprice", "rate"].includes(h));
      const priceIdx = norm.findIndex((h) =>
        ["sellingprice", "price", "mrp", "saleprice"].includes(h)
      );
      const supplierIdx = norm.findIndex((h) => ["supplier", "vendor"].includes(h));
      const leadIdx = norm.findIndex((h) => ["leadtimedays", "leadtime", "lead"].includes(h));
      const safetyIdx = norm.findIndex((h) =>
        ["safetystockdays", "safetydays", "safety"].includes(h)
      );

      if (nameIdx === -1 || qtyIdx === -1) {
        errors.push({
          row: rowNum,
          message: "Missing required inventory headers (name, qty).",
          raw,
        });
        return { items, errors };
      }

      headerIdx = {
        sku: skuIdx,
        name: nameIdx,
        qty: qtyIdx,
        cost: costIdx,
        price: priceIdx,
        supplier: supplierIdx,
        lead: leadIdx,
        safety: safetyIdx,
      };
      continue;
    }

    const name = (cells[headerIdx.name] ?? "").trim();
    if (!name) {
      errors.push({ row: rowNum, message: "Missing item name.", raw });
      continue;
    }

    const qty = Number((cells[headerIdx.qty] ?? "").replace(/,/g, ""));
    if (!Number.isFinite(qty) || qty < 0) {
      errors.push({ row: rowNum, message: "Invalid quantity (must be >= 0).", raw });
      continue;
    }

    const unitCostPaise =
      headerIdx.cost !== -1 ? (parseRupeesToPaise(cells[headerIdx.cost] ?? "0") ?? 0) : 0;
    const sellingPricePaise =
      headerIdx.price !== -1 ? (parseRupeesToPaise(cells[headerIdx.price] ?? "0") ?? 0) : 0;
    const sku =
      headerIdx.sku !== -1 && cells[headerIdx.sku]
        ? cells[headerIdx.sku].trim()
        : `SKU-${String(items.length + 1).padStart(3, "0")}`;
    const supplier =
      headerIdx.supplier !== -1 && cells[headerIdx.supplier]
        ? cells[headerIdx.supplier].trim()
        : "General Supplier";
    const leadTimeDays =
      headerIdx.lead !== -1 && cells[headerIdx.lead]
        ? Math.max(1, Math.round(Number(cells[headerIdx.lead]) || 7))
        : 7;
    const safetyStockDays =
      headerIdx.safety !== -1 && cells[headerIdx.safety]
        ? Math.max(0, Math.round(Number(cells[headerIdx.safety]) || 3))
        : 3;

    items.push({
      sku,
      name,
      qty,
      unitCostPaise,
      sellingPricePaise,
      supplier,
      leadTimeDays,
      safetyStockDays,
    });
  }

  return { items, errors };
}
