export const TOLERANCE_PAISE = 100; // Rs 1.00
export const VALID_GST_SLABS = [0, 5, 12, 18, 28] as const;

/**
 * Parse a rupee string or number (with optional Rs, ₹, INR, commas) into integer paise.
 * Avoids floating-point multiplication errors by parsing integer and fractional digits directly.
 */
export function parseRupeesToPaise(input: string | number): number | null {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }

  const cleaned = input
    .trim()
    .replace(/^(rs\.?|inr|₹|\$)\s*/i, "")
    .replace(/\s*(rs\.?|inr|₹)$/i, "")
    .replace(/,/g, "")
    .trim();

  if (!cleaned) return null;

  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) return null;

  const sign = match[1] === "-" ? -1 : 1;
  const whole = parseInt(match[2], 10);
  const fracRaw = match[3] ?? "";

  let fracPaise = 0;
  if (fracRaw.length === 1) {
    fracPaise = parseInt(fracRaw, 10) * 10;
  } else if (fracRaw.length >= 2) {
    const twoDigits = parseInt(fracRaw.slice(0, 2), 10);
    const thirdDigit = fracRaw.length > 2 ? parseInt(fracRaw[2], 10) : 0;
    fracPaise = thirdDigit >= 5 ? twoDigits + 1 : twoDigits;
  }

  return sign * (whole * 100 + fracPaise);
}

/**
 * Format integer paise as INR string (e.g. "Rs 1,240.50" or "Rs 1,240").
 */
export function formatPaiseToINR(paise: number, options?: { showZeroDecimals?: boolean }): string {
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  const formattedRupees = rupees.toLocaleString("en-IN");
  const sign = paise < 0 ? "-" : "";

  if (remPaise === 0 && !options?.showZeroDecimals) {
    return `${sign}Rs ${formattedRupees}`;
  }
  const paiseStr = remPaise.toString().padStart(2, "0");
  return `${sign}Rs ${formattedRupees}.${paiseStr}`;
}

export function calcLineSubtotalPaise(qty: number, ratePaise: number): number {
  return Math.round(qty * ratePaise);
}

export function calcTaxPaise(subtotalPaise: number, taxPercent: number): number {
  return Math.round((subtotalPaise * taxPercent) / 100);
}

export function calcLineTotalPaise(qty: number, ratePaise: number, taxPercent: number): {
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
} {
  const subtotalPaise = calcLineSubtotalPaise(qty, ratePaise);
  const taxPaise = calcTaxPaise(subtotalPaise, taxPercent);
  return {
    subtotalPaise,
    taxPaise,
    totalPaise: subtotalPaise + taxPaise,
  };
}
