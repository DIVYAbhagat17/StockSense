import { z } from "zod";
import { MAX_CSV_LINES, MAX_PASTE_CHARS } from "@/lib/parse/csv";

export const DiscrepancyInputSchema = z.object({
  id: z.string().max(64),
  type: z.string().max(64),
  label: z.string().max(120),
  lineNumber: z.number().int().positive().nullable(),
  item: z.string().max(160),
  poValue: z.string().max(80).optional(),
  invoiceValue: z.string().max(80).optional(),
  differencePaise: z.number().int(),
  impact: z.enum(["overcharge", "undercharge", "info"]),
  detail: z.string().max(400),
});

export const DisputeEmailRequestSchema = z.object({
  invoiceNumber: z.string().max(80).nullable().optional(),
  vendorContactName: z.string().max(120).optional(),
  discrepancies: z.array(DiscrepancyInputSchema).max(100),
  totalOverchargedPaise: z.number().int().min(0),
  totalUnderchargedPaise: z.number().int().min(0),
  verdict: z.enum(["Safe to pay", "Dispute before paying"]),
});

export const DisputeEmailOutputSchema = z.object({
  subject: z.string().min(3).max(200),
  body: z.string().min(10).max(4000),
});

export const PasteInputSchema = z
  .string()
  .max(MAX_PASTE_CHARS, `Input exceeds ${MAX_PASTE_CHARS} characters.`)
  .refine(
    (val) => val.split(/\r?\n/).length <= MAX_CSV_LINES,
    `Input exceeds ${MAX_CSV_LINES} lines.`
  );
