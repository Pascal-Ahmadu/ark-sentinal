import { describe, expect, it } from 'vitest';
import { parseEmailCsv } from '@/lib/domain/email/csv';
import { htmlToText } from '@/lib/domain/email/html';
import { parseMbox } from '@/lib/domain/email/mbox';
import { counterpartyFromNarration, extractTransaction, parseAmountKobo, parseBankDate } from '@/lib/domain/extract';
import { readData } from '../support/fixtures';

describe('export readers', () => {
  const mbox = parseMbox(readData('transaction_alerts.mbox'));
  const csv = parseEmailCsv(readData('transaction_alerts_raw.csv'));

  it('read all 200 emails from either format', () => {
    expect(mbox).toHaveLength(200);
    expect(csv).toHaveLength(200);
  });

  it('agree on message ids, senders, subjects and content types', () => {
    const key = (m: { messageId: string; fromAddress: string; subject: string; contentType: string }) => `${m.messageId}|${m.fromAddress}|${m.subject}|${m.contentType}`;
    expect(new Set(mbox.map(key))).toEqual(new Set(csv.map(key)));
  });

  it('carry the body verbatim, including HTML', () => {
    const html = csv.find((m) => m.messageId === '<txn062@synthetic.example>')!;
    expect(html.contentType).toBe('text/html');
    expect(html.body).toContain('<br>');
    expect(mbox.find((m) => m.messageId === html.messageId)!.body.trim()).toBe(html.body.trim());
  });
});

describe('htmlToText', () => {
  it('turns breaks into lines and decodes entities', () => {
    expect(htmlToText('<div>Amount: NGN&nbsp;1,000.00<br>Ref: A&amp;B</div>')).toBe('Amount: NGN 1,000.00\nRef: A&B');
  });
});

describe('parseAmountKobo', () => {
  it('reads both currency marks and thousands separators', () => {
    expect(parseAmountKobo('NGN 3,400,000.00')).toBe(340_000_000);
    expect(parseAmountKobo('₦480,000.00')).toBe(48_000_000);
    expect(parseAmountKobo('₦1,234.5')).toBe(123_450);
    expect(parseAmountKobo('NGN 12')).toBe(1_200);
  });

  it('refuses unreadable amounts instead of guessing', () => {
    expect(parseAmountKobo('unavailable')).toBeNull();
    expect(parseAmountKobo('amount unreadable')).toBeNull();
    expect(parseAmountKobo('')).toBeNull();
  });
});

describe('parseBankDate', () => {
  it('converts both bank formats from WAT to UTC', () => {
    expect(parseBankDate('29-Dec-2026 12:30 WAT')).toBe('2026-12-29T11:30:00.000Z');
    expect(parseBankDate('29/12/2026 01:35 PM WAT')).toBe('2026-12-29T12:35:00.000Z');
    expect(parseBankDate('25/12/2026 12:15 PM WAT')).toBe('2026-12-25T11:15:00.000Z');
    expect(parseBankDate('25/12/2026 12:15 AM WAT')).toBe('2026-12-24T23:15:00.000Z');
  });

  it('rejects impossible dates', () => {
    expect(parseBankDate('31/02/2026 10:00 AM WAT')).toBeNull();
    expect(parseBankDate('soon')).toBeNull();
  });
});

describe('counterpartyFromNarration', () => {
  it('names the party in Bank A narrations and organisations in Bank B descriptions', () => {
    expect(counterpartyFromNarration('Transfer to Haulage Partners')).toBe('Haulage Partners');
    expect(counterpartyFromNarration('Transfer from Northern Grain Merchants')).toBe('Northern Grain Merchants');
    expect(counterpartyFromNarration('Global Trading Ltd')).toBe('Global Trading Ltd');
    expect(counterpartyFromNarration('Retail settlement')).toBeNull();
  });
});

describe('extractTransaction on the planted traps', () => {
  const byId = new Map(parseEmailCsv(readData('transaction_alerts_raw.csv')).map((m) => [m.messageId, m]));
  const extract = (id: string) => extractTransaction(byId.get(`<${id}@synthetic.example>`)!);

  it('reads a plain-text Bank A credit with its reported balance', () => {
    const r = extract('txn037');
    expect(r.kind).toBe('transaction');
    if (r.kind !== 'transaction') return;
    expect(r.candidate).toMatchObject({ bank: 'bank_a', accountSuffix: '1234', reference: 'TXN037', direction: 'credit', amountKobo: 80_000_000, reportedBalanceKobo: 150_500_000, counterparty: 'Trade customer' });
    expect(r.candidate.occurredAt).toBe('2026-12-27T12:00:00.000Z');
  });

  it('reads an HTML Bank A debit the same way', () => {
    const r = extract('txn062');
    expect(r.kind).toBe('transaction');
    if (r.kind !== 'transaction') return;
    expect(r.candidate).toMatchObject({ reference: 'TXN062', direction: 'debit', amountKobo: 340_000_000, reportedBalanceKobo: null });
  });

  it('reads a Bank B withdrawal with its balance', () => {
    const r = extract('hb064');
    expect(r.kind).toBe('transaction');
    if (r.kind !== 'transaction') return;
    expect(r.candidate).toMatchObject({ bank: 'bank_b', accountSuffix: '5678', reference: 'HB064', direction: 'debit', amountKobo: 459_000_000, reportedBalanceKobo: 1_335_000_000 });
  });

  it('parses a forwarded email from the forwarded block and the original sender', () => {
    const r = extract('forward-hb008');
    expect(r.kind).toBe('transaction');
    if (r.kind !== 'transaction') return;
    expect(r.candidate).toMatchObject({ bank: 'bank_b', reference: 'HB008', direction: 'credit', amountKobo: 320_000_000 });
  });

  it('sets aside a failed attempt without an amount ever reaching the ledger', () => {
    const r = extract('failed-a');
    expect(r).toMatchObject({ kind: 'rejected', reason: 'failed_attempt', bank: 'bank_a', accountSuffix: '1234', reference: 'TXNFAILED' });
  });

  it('sets aside unreadable amounts rather than inventing them', () => {
    expect(extract('incomplete')).toMatchObject({ kind: 'rejected', reason: 'unreadable_amount', reference: 'TXNINCOMPLETE' });
    expect(extract('incomplete-b')).toMatchObject({ kind: 'rejected', reason: 'unreadable_amount', reference: 'HBINCOMPLETE' });
  });

  it('recognises service notices as not transactions', () => {
    expect(extract('service-update').kind).toBe('not_transaction');
    expect(extract('maintenance').kind).toBe('not_transaction');
  });

  it('still extracts unknown accounts so the registry check can quarantine them', () => {
    expect(extract('unknown')).toMatchObject({ kind: 'transaction', candidate: { accountSuffix: '9999', reference: 'TXNUNKNOWN' } });
    expect(extract('unknown-b')).toMatchObject({ kind: 'transaction', candidate: { accountSuffix: '7777', reference: 'HBUNMAPPED' } });
  });
});
