/**
 * One-off generator for data/samples/: one statement CSV per registered
 * account, derived from the dataset's real posted transactions so the demo
 * reconciliation is meaningful. Committed so the samples are reproducible.
 *
 *   npx tsx scripts/make-statement-samples.ts
 *
 * Never part of the build. Each file is deliberately doctored two ways so the
 * demo shows every reconciliation bucket: the account's 10th posted register
 * transaction is OMITTED (it lands under "Missing from the statement") and one
 * extra service-charge line not in the register is APPENDED (it lands under
 * "Not in register"). The Balance column is the statement's own internally
 * consistent running balance, fee included and omitted transaction excluded,
 * so the closing comparison disagrees with the ledger estimate by exactly
 * those two amounts.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createMonitoringApp } from '../lib/app/monitoring-app';
import { runLedger, signed, watDate } from '../lib/domain/ledger';
import type { Session } from '../lib/domain/types';
import { seedRegistry } from '../lib/seed/seed';
import { createInMemoryStore, FixedClock, SequentialIds } from '../tests/support/in-memory-store';

const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));
const OUT_DIR = `${DATA_DIR}samples/`;
const OFFICER: Session = { userId: 'u-officer', role: 'officer', partyId: null };

/** Kobo as a bank would print it: thousands separators and two decimals, to exercise the lenient parser. */
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const naira = (kobo: number) => money.format(kobo / 100);

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

async function main() {
  const store = createInMemoryStore();
  await seedRegistry(store);
  const app = createMonitoringApp({ store, clock: new FixedClock('2027-01-02T09:00:00.000Z'), ids: new SequentialIds() });
  await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readFileSync(`${DATA_DIR}transaction_alerts_raw.csv`, 'utf8') });

  mkdirSync(OUT_DIR, { recursive: true });
  for (const account of await store.accounts.all()) {
    const company = await store.companies.get(account.companyId);
    if (!company) continue;
    const entries = runLedger(account, await store.transactions.where({ accountId: account.id }));
    if (entries.length < 11) {
      console.log(`Skipping ${account.id}: only ${entries.length} posted transactions.`);
      continue;
    }
    const omitted = entries[9].transaction; // the 10th posted transaction, by posting order
    const rows: string[] = ['Date,Description,Reference,Debit,Credit,Balance'];
    let balance = account.openingBalanceKobo;
    for (const { transaction: t } of entries) {
      if (t.id === omitted.id) continue;
      balance += signed(t.direction, t.amountKobo);
      rows.push(
        [watDate(t.occurredAt), csvCell(t.description), t.reference, t.direction === 'debit' ? csvCell(naira(t.amountKobo)) : '', t.direction === 'credit' ? csvCell(naira(t.amountKobo)) : '', csvCell(naira(balance))].join(','),
      );
    }
    const feeKobo = 2_500_000; // NGN 25,000.00, not in the register
    balance -= feeKobo;
    rows.push(['2026-12-31', 'SERVICE CHARGE DEC 2026', `FEE-${account.accountSuffix}-001`, csvCell(naira(feeKobo)), '', csvCell(naira(balance))].join(','));

    const name = `${company.name.split(' ')[0].toLowerCase()}_${account.bank}_${account.accountSuffix}_statement.csv`;
    writeFileSync(`${OUT_DIR}${name}`, `${rows.join('\n')}\n`, 'utf8');
    console.log(`${name}: ${rows.length - 1} lines; omitted ${omitted.reference} (${omitted.direction} ${naira(omitted.amountKobo)}), appended FEE-${account.accountSuffix}-001.`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
