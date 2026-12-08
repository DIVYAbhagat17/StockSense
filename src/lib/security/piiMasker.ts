const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const GSTIN_RE = /\b\d{2}[A-Z]{5}\d{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}\b/gi;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]{1}\b/gi;
const IFSC_RE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi;
const PHONE_RE = /(?:\+91[\s-]?)?(?:0)?[6-9]\d{4}[\s-]?\d{5}\b/g;
const BANK_ACC_RE = /\b\d{9,18}\b/g;

/**
 * Mask PII (emails, phone numbers, GSTIN, PAN, IFSC, bank account numbers, and optional contact names)
 * before sending any text to an external LLM.
 */
export function maskPii(text: string, contactNames: string[] = []): string {
  let masked = text
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(GSTIN_RE, "[REDACTED_GSTIN]")
    .replace(PAN_RE, "[REDACTED_PAN]")
    .replace(IFSC_RE, "[REDACTED_IFSC]")
    .replace(PHONE_RE, "[REDACTED_PHONE]")
    .replace(BANK_ACC_RE, "[REDACTED_ACCOUNT]");

  for (const name of contactNames) {
    const trimmed = name.trim();
    if (trimmed.length >= 2) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      masked = masked.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "[VENDOR_CONTACT]");
    }
  }

  return masked;
}
