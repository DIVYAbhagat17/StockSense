# StockSense

**Reorder smart. Pay right.**

Competition: **Campus & Industries | Build Smarter Ecosystems**  
Vertical: **Industries / Business**

## Problem
Small retail and kirana shops lose working capital on two sides:
1. **Stockouts & dead stock:** Without daily sales velocity tracking, fast-moving essentials run out while slow-moving items quietly tie up cash.
2. **Supplier billing leakage:** Manual checking of Purchase Orders against GST invoices misses unit-price overcharges, quantity drift, wrong GST slabs, tax math errors, duplicate lines, and duplicate invoice numbers.

## Vertical
**Industries / Business** — built specifically for independent Indian retailers and small shopkeepers operating in INR with GST slabs (0%, 5%, 12%, 18%, 28%).

## Solution
StockSense closes the entire shop procurement loop in one single-page dashboard:
**Low stock → Reorder suggestion → PO draft → Audit supplier invoice → Receive verified stock.**

- **Shop Health Score (0–100):** Combines Stock Health (50%), Non-Dead Stock Share (25%), and Invoice Accuracy (25%), automatically renormalizing weights to 67%/33% when no invoice has been audited yet.
- **Inventory & Velocity:** Computes 30-day average daily sales, days of stock left, reorder point, predicted reorder date, 30-day suggested order quantity, and dead-stock tied-up cash.
- **Deterministic Invoice Auditor:** Reconciles PO vs. Supplier Invoice in integer paise (zero floating-point drift) with a Rs 1 (100 paise) tolerance, detecting all 10+ discrepancy types with exact line numbers and rupee differences.
- **Dispute Resolution Draft:** Generates a polite, itemized vendor email citing every discrepancy—using Gemini (`gemini-3.5-flash-lite`) when configured, or a deterministic ledger-backed template fallback when offline or without an API key.

## Approach
- **Deterministic core first:** All forecasting, scoring, CSV parsing, and invoice math live in pure TypeScript modules under `src/lib/` with date injection for reproducible tests.
- **Zero dead ends:** A 1-click **"Try demo"** loads 12 sample items, 90 days of seeded sales, a PO, and a deliberately dirty invoice, runs the audit, and generates the dispute email—even with no `GEMINI_API_KEY`.
- **Single-page, accessible UX:** Sticky anchor navigation, WCAG AA contrast, light/dark mode, icon+text status chips, mobile-scrollable tables, and a global error boundary.

## Tech Stack
- **Framework:** Next.js (App Router), React, TypeScript
- **Styling:** Tailwind CSS, `next/font` (`Plus Jakarta Sans` & `JetBrains Mono`)
- **Validation:** Zod
- **Testing:** Vitest
- **AI Integration:** Plain `fetch` to Gemini REST API (`gemini-3.5-flash-lite` default, no SDK)
- **Persistence:** Browser `localStorage` (no database required)

## Assumptions
- There was no pre-existing `README.md`, `.gitignore`, or `LICENSE` in the workspace root, so fresh files were initialized directly in `.`.
- Currency is **INR**, stored and computed in **integer paise** (`100 paise = Rs 1`).
- Supported GST slabs are `0%`, `5%`, `12%`, `18%`, and `28%`, with a **Rs 1 (100 paise)** rounding tolerance.
- Default supplier lead time is **7 days**, safety stock is **3 days**, and suggested reorder quantity covers **30 days** of 30-day average daily sales.
- **No OCR:** Purchase Orders and Supplier Invoices are provided as pasted CSV/text or uploaded `.csv` files.
- Data is stored locally in the browser's `localStorage` for zero-setup evaluation.

## Security
- **Input Validation & Caps:** Zod validates all API payloads; pasted text is capped at 20,000 chars / 200 lines, and CSV uploads are restricted to `.csv` files <= 1 MB.
- **PII Masking:** Emails, phone numbers, GSTIN, PAN, IFSC codes, bank account numbers, and vendor contact names are masked before any LLM call.
- **Prompt-Injection Defence:** Discrepancy data is wrapped in `<DISCREPANCY_DATA>` delimiters with explicit data-only instructions and strict Zod JSON output validation.
- **Rate Limiting & Caps:** Per-IP sliding-window rate limiting and a global daily LLM call cap protect `/api/dispute-email`.
- **Headers & CSV Safety:** Security headers (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) are configured in `next.config.ts`. CSV exports neutralize formula injection (`=`, `+`, `-`, `@` prefixed with `'`).

## Token Efficiency
- **LLM used only for prose:** All calculations, line matching, and totals are deterministic TypeScript; Gemini is called solely to polish the dispute email.
- **Compact payload & caching:** Only masked discrepancy summaries are sent to Gemini, and responses are cached in-memory by a SHA-256 hash of the discrepancy list.
- **Zero-token fallback:** Missing keys, 404s, 429s, or timeouts seamlessly return the ledger-built template.

## Testing
Strict Vitest suite covering:
- **Reconciliation engine** (`src/lib/audit/reconcile.test.ts`): every discrepancy type against `/samples`, exact line numbers and paise differences, Rs 1 tolerance, empty/huge/malformed inputs, currency symbols/commas, duplicate invoices, and prompt-injection strings.
- **Inventory & health scoring** (`src/lib/inventory/metrics.test.ts`): 30-day velocity, reorder point, predicted date, dead stock, out-of-stock, and renormalized health score.
- **Security & parser** (`src/lib/security/security.test.ts`): PII masking, CSV formula-injection neutralization, parser, and Zod schemas.
- **API route & LLM fallback** (`src/app/api/dispute-email/route.test.ts`): mocked Gemini success, 404, 429, invalid JSON, missing key, and 400 validation errors.

Run tests with:
```bash
npm test
```

## Responsible-AI Note
**AI drafts only the email; every figure is calculated by code.**  
StockSense never asks an LLM to compute prices, quantities, taxes, totals, or verdicts. Every rupee difference and line reference is computed deterministically in integer paise before the email drafter is invoked.

## Known Limitations
- **No OCR / PDF parsing:** Invoices must be pasted or uploaded as CSV/text.
- **Browser-local storage:** Inventory and audited invoice history live in `localStorage` on the user's device.
- **In-memory rate limiting & cache:** Resets on serverless cold starts in multi-instance deployments.

## Deployment Steps (Vercel)
1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the project in **Vercel** (Framework Preset: **Next.js**).
3. Add environment variables in Vercel Project Settings:
   - `GEMINI_API_KEY` (optional — app runs in Template Mode if omitted)
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
4. Click **Deploy**.

## Screenshots
- `[Placeholder: Shop Health Dashboard & KPIs]`
- `[Placeholder: Inventory Velocity & Reorder Queue]`
- `[Placeholder: Line-by-Line Invoice Discrepancy Ledger & Dispute Email]`
