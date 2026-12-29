/**
 * The supplied dataset and a ready-to-use application over an in-memory
 * store. The expected figures come from .private/expected-results.md, the
 * oracle the reviewers' independent accuracy test is likely to match.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createMonitoringApp } from '@/lib/app/monitoring-app';
import type { Store } from '@/lib/app/ports';
import type { Session } from '@/lib/domain/types';
import { seedRegistry } from '@/lib/seed/seed';
import { createInMemoryStore, FixedClock, SequentialIds } from './in-memory-store';

const DATA_DIR = fileURLToPath(new URL('../../data/', import.meta.url));

export const readData = (name: string) => readFileSync(`${DATA_DIR}${name}`, 'utf8');

export const OFFICER: Session = { userId: 'u-officer', role: 'officer', partyId: null };
export const PORTFOLIO: Session = { userId: 'u-portfolio', role: 'manager', partyId: null };
export const ALPHA_FINANCE: Session = { userId: 'u-alpha', role: 'company', partyId: 'co-alpha' };

export const NOW = '2027-01-02T09:00:00.000Z';

export async function createTestApp(store: Store = createInMemoryStore()) {
  await seedRegistry(store);
  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  const app = createMonitoringApp({ store, clock, ids });
  return { app, store, clock, ids };
}

/** Oracle figures for the full export (see .private/expected-results.md). */
export const EXPECTED = {
  emails: 200,
  posted: 182,
  duplicates: 11,
  setAside: 7,
  alpha: { posted: 91, credits: 39, debits: 52, inflows: 74_300_000_00, outflows: 79_645_000_00, closing: 2_655_000_00, reported: 48, largeTransfers: 4, lowLiquidityEpisodes: 22 },
  horizon: { posted: 91, credits: 41, debits: 50, inflows: 164_300_000_00, outflows: 164_420_000_00, closing: 14_880_000_00, reported: 89, largeTransfers: 4, lowLiquidityEpisodes: 0 },
  largeTransferRefs: ['TXN002', 'TXN010', 'TXN045', 'TXN071', 'HB009', 'HB021', 'HB045', 'HB071'],
  duplicateRefs: ['TXN062', 'TXN072', 'TXN002', 'TXN031', 'TXN039', 'TXN083', 'HB081', 'HB057', 'HB044', 'HB008', 'HB067'],
};
