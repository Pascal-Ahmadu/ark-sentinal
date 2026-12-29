import { describe, expect, it } from 'vitest';
import { fallbackAnswer } from '@/lib/ai/fallback';
import type { TransactionView } from '@/lib/app/contract';
import type { Transaction } from '@/lib/domain/types';

function view(reference: string, amountKobo: number, occurredAt: string): TransactionView {
  const transaction = {
    id: reference,
    companyId: 'co-alpha',
    accountId: 'acct-1234',
    bank: 'bank_a',
    accountSuffix: '1234',
    reference,
    direction: 'debit',
    amountKobo,
    occurredAt,
    description: 'Transfer to Warehouse charges',
    counterparty: null,
    reportedBalanceKobo: null,
    sourceEmailId: 'e1',
    importRunId: 'run-1',
    postedAt: occurredAt,
  } as Transaction;
  return { transaction, companyName: 'Alpha Commodities', accountLabel: 'Bank A ···1234', emailSubject: '', category: 'other' } as TransactionView;
}

describe('fallbackAnswer (no model configured)', () => {
  it('orders equal amounts by date then reference, so ties are not jumbled', () => {
    // TXN071 (30th) arrives before TXN045 (28th); both ₦6,300,000.
    const rows = [
      view('TXN002', 850_000_000, '2026-12-22T09:00:00Z'),
      view('TXN071', 630_000_000, '2026-12-30T09:00:00Z'),
      view('TXN045', 630_000_000, '2026-12-28T09:00:00Z'),
    ];
    const out = fallbackAnswer(rows, { count: 3, inflowsKobo: 0, outflowsKobo: 2_110_000_000, netKobo: -2_110_000_000 });
    const refs = out.observations.flatMap((o) => o.transaction_refs);
    // Largest first, then the tie resolved by earliest date (28th before 30th).
    expect(refs).toEqual(['TXN002', 'TXN045', 'TXN071']);
  });
});
