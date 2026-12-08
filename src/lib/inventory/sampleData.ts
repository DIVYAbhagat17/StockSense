import { addDaysUTC, toIsoDate } from "@/lib/inventory/metrics";
import type { InventoryItem, SaleRecord } from "@/lib/types";

/**
 * Mulberry32 deterministic PRNG so 90-day sales history is reproducible across runs & tests.
 */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateSalesHistory(
  dailyTarget: number,
  today: Date,
  seed: number,
  options?: { deadStock?: boolean }
): SaleRecord[] {
  const rng = createRng(seed);
  const todayUTC = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  const records: SaleRecord[] = [];

  if (options?.deadStock) {
    // Only 2 small sales 72-85 days ago, zero in last 60 days
    records.push({ date: toIsoDate(addDaysUTC(todayUTC, -82)), qty: 1 });
    records.push({ date: toIsoDate(addDaysUTC(todayUTC, -71)), qty: 1 });
    return records;
  }

  for (let offset = 89; offset >= 0; offset--) {
    const date = toIsoDate(addDaysUTC(todayUTC, -offset));
    // Deterministic jitter around dailyTarget while keeping 30-day average close to target
    const factor = 0.7 + rng() * 0.6;
    const qty = Math.max(0, Math.round(dailyTarget * factor));
    if (qty > 0) {
      records.push({ date, qty });
    }
  }
  return records;
}

export function buildSampleInventory(today: Date): InventoryItem[] {
  const specs: Array<{
    id: string;
    sku: string;
    name: string;
    qty: number;
    unitCostPaise: number;
    sellingPricePaise: number;
    supplier: string;
    leadTimeDays: number;
    safetyStockDays: number;
    dailyTarget: number;
    deadStock?: boolean;
  }> = [
    {
      id: "item-001",
      sku: "SKU-001",
      name: "Basmati Rice 5kg",
      qty: 8,
      unitCostPaise: 38000,
      sellingPricePaise: 45000,
      supplier: "Annapurna Agro",
      leadTimeDays: 7,
      safetyStockDays: 3,
      dailyTarget: 3,
    },
    {
      id: "item-002",
      sku: "SKU-002",
      name: "Toor Dal 1kg",
      qty: 18,
      unitCostPaise: 12500,
      sellingPricePaise: 15500,
      supplier: "Annapurna Agro",
      leadTimeDays: 7,
      safetyStockDays: 3,
      dailyTarget: 2,
    },
    {
      id: "item-003",
      sku: "SKU-003",
      name: "Mustard Oil 1L",
      qty: 0,
      unitCostPaise: 14500,
      sellingPricePaise: 18000,
      supplier: "Kisan Mills",
      leadTimeDays: 5,
      safetyStockDays: 3,
      dailyTarget: 2,
    },
    {
      id: "item-004",
      sku: "SKU-004",
      name: "Aashirvaad Atta 10kg",
      qty: 45,
      unitCostPaise: 36000,
      sellingPricePaise: 42000,
      supplier: "ITC Distributors",
      leadTimeDays: 7,
      safetyStockDays: 3,
      dailyTarget: 2.5,
    },
    {
      id: "item-005",
      sku: "SKU-005",
      name: "Tata Salt 1kg",
      qty: 60,
      unitCostPaise: 2200,
      sellingPricePaise: 2800,
      supplier: "Tata Consumer",
      leadTimeDays: 5,
      safetyStockDays: 3,
      dailyTarget: 3,
    },
    {
      id: "item-006",
      sku: "SKU-006",
      name: "Sugar 1kg",
      qty: 12,
      unitCostPaise: 4200,
      sellingPricePaise: 5000,
      supplier: "Madhur Traders",
      leadTimeDays: 7,
      safetyStockDays: 3,
      dailyTarget: 3,
    },
    {
      id: "item-007",
      sku: "SKU-007",
      name: "Masala Tea 500g",
      qty: 24,
      unitCostPaise: 21000,
      sellingPricePaise: 26000,
      supplier: "Assam Tea Co",
      leadTimeDays: 10,
      safetyStockDays: 4,
      dailyTarget: 1.4,
    },
    {
      id: "item-008",
      sku: "SKU-008",
      name: "Turmeric Powder 200g",
      qty: 10,
      unitCostPaise: 4800,
      sellingPricePaise: 6500,
      supplier: "SpiceRoute",
      leadTimeDays: 7,
      safetyStockDays: 3,
      dailyTarget: 1.5,
    },
    {
      id: "item-009",
      sku: "SKU-009",
      name: "Sunflower Oil 1L",
      qty: 30,
      unitCostPaise: 13000,
      sellingPricePaise: 16500,
      supplier: "Kisan Mills",
      leadTimeDays: 5,
      safetyStockDays: 3,
      dailyTarget: 2,
    },
    {
      id: "item-010",
      sku: "SKU-010",
      name: "Biscuits Family Pack",
      qty: 40,
      unitCostPaise: 3500,
      sellingPricePaise: 4500,
      supplier: "Britannia Supply",
      leadTimeDays: 4,
      safetyStockDays: 2,
      dailyTarget: 2,
    },
    {
      id: "item-011",
      sku: "SKU-011",
      name: "Brass Diya Set",
      qty: 25,
      unitCostPaise: 18000,
      sellingPricePaise: 25000,
      supplier: "Festive Crafts",
      leadTimeDays: 14,
      safetyStockDays: 5,
      dailyTarget: 0,
      deadStock: true,
    },
    {
      id: "item-012",
      sku: "SKU-012",
      name: "Organic Quinoa 500g",
      qty: 14,
      unitCostPaise: 24000,
      sellingPricePaise: 32000,
      supplier: "NutriValley",
      leadTimeDays: 10,
      safetyStockDays: 3,
      dailyTarget: 0,
      deadStock: true,
    },
  ];

  return specs.map((s, idx) => ({
    id: s.id,
    sku: s.sku,
    name: s.name,
    qty: s.qty,
    unitCostPaise: s.unitCostPaise,
    sellingPricePaise: s.sellingPricePaise,
    supplier: s.supplier,
    leadTimeDays: s.leadTimeDays,
    safetyStockDays: s.safetyStockDays,
    salesHistory: generateSalesHistory(s.dailyTarget, today, 202600 + idx * 17, {
      deadStock: s.deadStock,
    }),
  }));
}

export const SAMPLE_PO_CSV = `item,qty,rate,tax%
Basmati Rice 5kg,50,380,5
Toor Dal 1kg,40,125,5
Mustard Oil 1L,30,145,5
Sugar 1kg,60,42,5
Turmeric Powder 200g,25,48,5
Masala Tea 500g,20,210,5`;

export const SAMPLE_INVOICE_DIRTY_CSV = `invoice_no,item,qty,rate,tax%,tax_amount,line_total,grand_total
INV-2026-0412,Basmati Rice 5kg,50,395,5,987.50,20737.50,41500.00
INV-2026-0412,Toor Dal 1kg,48,125,5,300.00,6300.00,41500.00
INV-2026-0412,Mustard Oil 1L,25,145,5,181.25,3806.25,41500.00
INV-2026-0412,Sugar 1kg,60,42,12,302.40,2822.40,41500.00
INV-2026-0412,Turmeric Powder 200g,25,48,5,160.00,1360.00,41500.00
INV-2026-0412,Turmeric Powder 200g,25,48,5,60.00,1260.00,41500.00
INV-2026-0412,Plastic Carry Bags,100,4,18,72.00,472.00,41500.00`;

export const SAMPLE_INVOICE_DUPLICATE_CSV = `invoice_no,item,qty,rate,tax%,tax_amount,line_total,grand_total
INV-2026-0412,Basmati Rice 5kg,50,380,5,950.00,19950.00,19950.00`;
