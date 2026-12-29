/**
 * The last gate before a record is posted. The extractor already shaped the
 * candidate; this schema states, in one place, what "valid" means so the
 * application layer and the tests agree.
 */

import { z } from 'zod';

export const transactionCandidateSchema = z.object({
  bank: z.enum(['bank_a', 'bank_b']),
  accountSuffix: z.string().regex(/^\d{2,}$/, 'Account suffix must be the digits the bank printed.'),
  reference: z.string().trim().min(1, 'Reference is required.').max(64),
  direction: z.enum(['credit', 'debit']),
  amountKobo: z.number().int('Amount must be whole kobo.').positive('Amount must be greater than zero.'),
  occurredAt: z.string().datetime({ message: 'Transaction time must be an ISO 8601 instant.' }),
  description: z.string().max(500),
  counterparty: z.string().max(200).nullable(),
  reportedBalanceKobo: z.number().int().nullable(),
});

export type ValidTransactionCandidate = z.infer<typeof transactionCandidateSchema>;

export const thresholdSchema = z.object({
  liquidityFloorKobo: z.number().int('Enter whole naira.').min(0, 'The liquidity floor cannot be negative.'),
  largeTransferThresholdKobo: z.number().int('Enter whole naira.').positive('The large-transfer threshold must be above zero.'),
});

export type ThresholdInput = z.infer<typeof thresholdSchema>;

const ruleSettingsSchema = z
  .object({
    negativeCashFlowDays: z.number().int().min(2).max(30),
    concentrationShare: z.number().min(0.05).max(1),
    concentrationMinDebits: z.number().int().min(1).max(100),
    windowDays: z.number().int().min(1).max(30),
    inflowDropShare: z.number().min(0.05).max(1),
    outflowSpikeMultiplier: z.number().min(1.1).max(20),
    frequencyZ: z.number().min(0.5).max(10),
    deviationZ: z.number().min(0.5).max(10),
    deviationMinSamples: z.number().int().min(3).max(500),
  })
  .partial();

export const companySchema = z.object({
  name: z.string().trim().min(2, 'Enter the company name.').max(120),
  sector: z.string().trim().min(2, 'Enter the sector.').max(120),
  liquidityFloorKobo: z.number().int('Enter whole naira.').min(0, 'The liquidity floor cannot be negative.'),
  largeTransferThresholdKobo: z.number().int('Enter whole naira.').positive('The large-transfer threshold must be above zero.'),
  ruleSettings: ruleSettingsSchema.nullable(),
});

export type CompanyInputParsed = z.infer<typeof companySchema>;

export const accountSchema = z.object({
  companyId: z.string().min(1),
  bank: z.enum(['bank_a', 'bank_b']),
  accountSuffix: z.string().regex(/^\d{2,8}$/, 'Enter the last digits the bank prints, e.g. 1234.'),
  openingBalanceKobo: z.number().int('Enter whole naira.'),
  openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date as YYYY-MM-DD.'),
});

export const loanSchema = z.object({
  companyId: z.string().min(1),
  lender: z.string().trim().min(2, 'Enter the lender.').max(120),
  reference: z.string().trim().min(2, 'Enter the narration reference the bank prints on a repayment.').max(64),
  principalKobo: z.number().int('Enter whole naira.').positive('The principal must be above zero.'),
  instalmentKobo: z.number().int('Enter whole naira.').positive('The instalment must be above zero.'),
  frequency: z.enum(['weekly', 'monthly', 'quarterly']),
  firstDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date as YYYY-MM-DD.'),
  instalments: z.number().int().min(1, 'At least one instalment.').max(360),
  graceDays: z.number().int().min(0).max(60),
});

export const inviteSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  name: z.string().trim().min(2, 'Enter the person’s name.').max(120),
  role: z.enum(['officer', 'manager', 'company']),
  partyId: z.string().nullable(),
});

export const exceptionDismissSchema = z.object({
  note: z.string().trim().min(3, 'Say why this email is being closed without posting.').max(2000),
});

export const observationSchema = z.object({
  text: z.string().trim().min(3, 'Write at least a few words.').max(2000, 'Keep the observation under 2000 characters.'),
});

/** Formats zod issues as "path: message" strings the UI can map back to fields. */
export function issueMessages(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
}
