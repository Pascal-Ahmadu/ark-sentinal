/**
 * The brief supplies the same 200 emails as an .mbox mailbox export and as a
 * raw .csv export. Both readers must yield the same ledger: identical posted
 * references, duplicates and set-aside reasons, and the same closing balances.
 */

import { describe, expect, it } from 'vitest';
import type { ImportReport, MonitoringApp } from '@/lib/app/contract';
import { createTestApp, EXPECTED, OFFICER, readData } from '../support/fixtures';

async function importAs(fileName: string): Promise<{ app: MonitoringApp; report: ImportReport }> {
  const { app } = await createTestApp();
  const report = await app.importNotifications(OFFICER, { fileName, content: readData(fileName) });
  return { app, report };
}

describe('mbox and csv exports of the same mailbox', () => {
  it('post the same transactions, flag the same duplicates and set aside the same emails', async () => {
    const mbox = await importAs('transaction_alerts.mbox');
    const csv = await importAs('transaction_alerts_raw.csv');
    for (const r of [mbox.report, csv.report]) expect(r.run).toMatchObject({ emailsRead: 200, posted: EXPECTED.posted, duplicates: EXPECTED.duplicates, setAside: EXPECTED.setAside });

    const posted = (r: ImportReport) => r.posted.map((v) => `${v.transaction.reference}|${v.transaction.direction}|${v.transaction.amountKobo}|${v.transaction.occurredAt}`).sort();
    expect(posted(mbox.report)).toEqual(posted(csv.report));

    const exceptions = (r: ImportReport) => r.exceptions.map((e) => `${e.exception.reason}|${e.exception.reference ?? ''}`).sort();
    expect(exceptions(mbox.report)).toEqual(exceptions(csv.report));
  });

  it('agree on every closing balance', async () => {
    const mbox = await importAs('transaction_alerts.mbox');
    const csv = await importAs('transaction_alerts_raw.csv');
    for (const companyId of ['co-alpha', 'co-horizon']) {
      const a = await mbox.app.getCompany(OFFICER, companyId);
      const b = await csv.app.getCompany(OFFICER, companyId);
      expect(a.estimatedBalanceKobo).toBe(b.estimatedBalanceKobo);
      expect(a.mismatchCount).toBe(0);
      expect(b.mismatchCount).toBe(0);
    }
  });
});
