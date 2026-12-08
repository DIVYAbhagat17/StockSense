export type StockStatus =
  | "Healthy"
  | "Reorder soon"
  | "Low"
  | "Out of stock"
  | "Dead stock";

export interface SaleRecord {
  date: string; // YYYY-MM-DD
  qty: number;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  qty: number;
  unitCostPaise: number;
  sellingPricePaise: number;
  supplier: string;
  leadTimeDays: number;
  safetyStockDays: number;
  salesHistory: SaleRecord[];
}

export interface ItemMetrics {
  avgDailySales: number;
  daysOfStockLeft: number | null; // null when avgDailySales === 0
  reorderPoint: number;
  predictedReorderDate: string | null; // YYYY-MM-DD or null if no sales velocity
  suggestedOrderQty: number;
  status: StockStatus;
  tiedUpCashPaise: number;
  salesLast30: number;
  salesLast60: number;
  urgencyScore: number; // higher = more urgent to reorder
}

export interface DocumentLine {
  lineNumber: number; // 1-based data row index
  item: string;
  qty: number;
  ratePaise: number;
  taxPercent: number;
  taxAmountPaise?: number;
  lineTotalPaise?: number;
  grandTotalPaise?: number;
  invoiceNumber?: string;
}

export interface ParseError {
  row: number;
  message: string;
  raw: string;
}

export interface ParsedDocument {
  lines: DocumentLine[];
  errors: ParseError[];
  invoiceNumber: string | null;
  statedGrandTotalPaise: number | null;
}

export type DiscrepancyType =
  | "unit_price_overcharge"
  | "quantity_drift_over"
  | "quantity_drift_short"
  | "tax_rate_mismatch"
  | "tax_calculation_error"
  | "line_total_arithmetic_error"
  | "duplicate_line"
  | "extra_item_not_on_po"
  | "missing_item_on_invoice"
  | "grand_total_mismatch"
  | "duplicate_invoice_number";

export interface Discrepancy {
  id: string;
  type: DiscrepancyType;
  label: string;
  lineNumber: number | null;
  item: string;
  poValue?: string;
  invoiceValue?: string;
  differencePaise: number; // positive = overcharge / excess, negative = undercharge / short
  impact: "overcharge" | "undercharge" | "info";
  detail: string;
}

export interface VerifiedReceiptLine {
  item: string;
  verifiedQty: number;
  ratePaise: number;
  taxPercent: number;
}

export interface AuditResult {
  invoiceNumber: string | null;
  discrepancies: Discrepancy[];
  totalOverchargedPaise: number;
  totalUnderchargedPaise: number;
  issuesByType: Record<string, number>;
  verdict: "Safe to pay" | "Dispute before paying";
  verifiedLines: VerifiedReceiptLine[];
  totalLinesAudited: number;
  cleanLinesCount: number;
  poTotalPaise: number;
  invoiceTotalPaise: number;
}

export interface HealthScoreResult {
  score: number;
  reason: string;
  formula: string;
  breakdown: {
    stockHealthPct: number;
    deadStockSharePct: number;
    invoiceAccuracyPct: number | null;
    weights: {
      stock: number;
      deadStock: number;
      invoice: number;
    };
  };
}

export interface DisputeEmailResponse {
  subject: string;
  body: string;
  mode: "ai" | "template";
  fallbackReason?: string;
  cached?: boolean;
}
