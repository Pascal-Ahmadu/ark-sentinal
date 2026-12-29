import { describe, expect, it } from 'vitest';
import { parseStatementAmount, parseStatementCsv, parseStatementDate, readCsv } from '@/lib/domain/statement';

describe('readCsv', () => {
  it('reads quoted fields with embedded commas and doubled quotes, CRLF and a BOM', () => {
    expect(readCsv('\uFEFFa,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
    ]);
  });
});

describe('parseStatementAmount', () => {
  it('reads bank-style amounts to integer kobo', () => {
    expect(parseStatementAmount('1,250,000.00')).toBe(125_000_000);
    expect(parseStatementAmount('₦1,250,000')).toBe(125_000_000);
    expect(parseStatementAmount('(1,250.00)')).toBe(-125_000);
    expect(parseStatementAmount('-')).toBeNull();
    expect(parseStatementAmount('')).toBeNull();
  });

  it('keeps the sign when the minus sits after a currency prefix', () => {
    expect(parseStatementAmount('-1,250.00')).toBe(-125_000);
    expect(parseStatementAmount('₦-1,250.00')).toBe(-125_000);
    expect(parseStatementAmount('NGN -1,250.00')).toBe(-125_000);
  });

  it('rounds kobo half up on the third fraction digit', () => {
    expect(parseStatementAmount('0.005')).toBe(1);
    expect(parseStatementAmount('123.456')).toBe(12_346);
    expect(parseStatementAmount('123.454')).toBe(12_345);
    expect(parseStatementAmount('1.005')).toBe(101);
  });

  it('keeps large naira values exact (integer arithmetic, no float drift)', () => {
    expect(parseStatementAmount('73,310,000.00')).toBe(7_331_000_000);
    expect(parseStatementAmount('9,007,199,254.74')).toBe(900_719_925_474);
  });
});

describe('parseStatementDate', () => {
  it('reads ISO, day-first slash and dash dates, and month names', () => {
    expect(parseStatementDate('2026-12-21')).toBe('2026-12-21');
    expect(parseStatementDate('21/12/2026')).toBe('2026-12-21');
    expect(parseStatementDate('21-12-2026')).toBe('2026-12-21');
    expect(parseStatementDate('31 Dec 2026')).toBe('2026-12-31');
    expect(parseStatementDate('not a date')).toBeNull();
  });
});

describe('parseStatementCsv', () => {
  it('maps the Debit/Credit header layout', () => {
    const out = parseStatementCsv('Date,Description,Reference,Debit,Credit,Balance\n2026-12-22,Sales,TXN001,,"2,500,000.00","10,500,000.00"\n2026-12-22,Supplier,TXN002,"8,500,000.00",,"2,000,000.00"\n');
    expect(out.issues).toEqual([]);
    expect(out.lines.map((l) => [l.reference, l.direction, l.amountKobo, l.balanceKobo])).toEqual([
      ['TXN001', 'credit', 250_000_000, 1_050_000_000],
      ['TXN002', 'debit', 850_000_000, 200_000_000],
    ]);
  });

  it('maps the Amount plus DR/CR header layout under different names and order', () => {
    const out = parseStatementCsv('Ref No,Running Balance,Narration,Amount,DR/CR,Txn Date\nTXN003,"1,865,000.00",Charges,"135,000.00",DR,21/12/2026\nTXN004,"2,765,000.00",Proceeds,"900,000.00",CR,22/12/2026\n');
    expect(out.issues).toEqual([]);
    expect(out.lines.map((l) => [l.reference, l.direction, l.amountKobo, l.date])).toEqual([
      ['TXN003', 'debit', 13_500_000, '2026-12-21'],
      ['TXN004', 'credit', 90_000_000, '2026-12-22'],
    ]);
  });

  it('reads a BOM-prefixed CRLF file', () => {
    const out = parseStatementCsv('\uFEFFDate,Debit,Credit\r\n2026-12-22,,"1,000.00"\r\n');
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]).toMatchObject({ direction: 'credit', amountKobo: 100_000, reference: '', description: '' });
  });

  it('reports unreadable dates and no-amount rows as issues, still parsing the rest', () => {
    const out = parseStatementCsv('Date,Debit,Credit\nnot a date,1,\n2026-12-22,,\n2026-12-23,"5.00",\n');
    expect(out.lines.map((l) => l.date)).toEqual(['2026-12-23']);
    expect(out.issues).toHaveLength(2);
    expect(out.issues[0]).toMatch(/unreadable date/);
    expect(out.issues[1]).toMatch(/no debit or credit amount/);
  });

  it('explains an empty file and a file with no usable headers', () => {
    expect(parseStatementCsv('')).toEqual({ lines: [], issues: ['The file has no data rows.'] });
    expect(parseStatementCsv('a,b\n1,2\n').issues[0]).toMatch(/No date column/);
    expect(parseStatementCsv('Date,Notes\n2026-12-22,x\n').issues[0]).toMatch(/No amount columns/);
  });
});
