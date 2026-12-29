/**
 * What the model is asked to return. Deliberately narrow: claims with cited
 * bank references and a confidence, which the guard can verify against the
 * context pack. No free-form numbers the UI would have to trust.
 */

import { z } from 'zod';

export const observationSchema = z.object({
  kind: z.enum(['summary', 'trend', 'anomaly', 'risk', 'recommendation']),
  severity: z.enum(['low', 'medium', 'high']).nullable(),
  claim: z.string().min(1).max(600),
  /** Bank references exactly as they appear in the context (e.g. TXN034, HB081). Empty only for recommendations. */
  transaction_refs: z.array(z.string().max(40)).max(12),
  /** 0 to 1. */
  confidence: z.number().min(0).max(1),
});

export const insightOutputSchema = z.object({
  headline: z.string().min(1).max(240),
  observations: z.array(observationSchema).min(1).max(12),
});

export type InsightOutput = z.infer<typeof insightOutputSchema>;

/** Step one of a natural-language question: the filter the register should run. Executed by code, never by the model. */
export const queryPlanSchema = z.object({
  company_id: z.string().nullable(),
  direction: z.enum(['credit', 'debit']).nullable(),
  /** Business-activity categories to include; empty means all. Several may be combined. */
  categories: z.array(z.string()),
  /** YYYY-MM-DD or null. */
  from: z.string().nullable(),
  to: z.string().nullable(),
  /** Free text to match against reference, description or counterparty. */
  search: z.string().nullable(),
  /** What the person wants done with the rows. */
  intent: z.enum(['list', 'sum', 'count', 'largest', 'latest', 'explain']),
  /** When the question cannot be answered from the register, say why. */
  unanswerable_reason: z.string().nullable(),
});

export type QueryPlan = z.infer<typeof queryPlanSchema>;
