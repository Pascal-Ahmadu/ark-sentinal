/**
 * Seeds the registry (companies, accounts) and the demo users into a D1
 * database through wrangler. Idempotent: every statement is INSERT OR IGNORE.
 *
 *   npx tsx scripts/seed.ts            # local D1 (.wrangler/state)
 *   npx tsx scripts/seed.ts --remote   # the deployed database
 *
 * Password hashes are generated fresh each run (random salt), so the SQL is
 * written to .wrangler/seed.sql (gitignored) rather than committed.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { hashPassword } from '../lib/auth/password';
import { DEMO_USERS, LOANS, REGISTRY } from '../lib/seed/registry';

const DB_NAME = 'ark-sentinel-db';
const remote = process.argv.includes('--remote');

const q = (v: string | number | null) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);

async function main() {
  const lines: string[] = [];
  for (const { company: c, accounts } of REGISTRY) {
    lines.push(`INSERT OR IGNORE INTO companies (id, name, sector, liquidity_floor_kobo, large_transfer_threshold_kobo) VALUES (${q(c.id)}, ${q(c.name)}, ${q(c.sector)}, ${c.liquidityFloorKobo}, ${c.largeTransferThresholdKobo});`);
    for (const a of accounts) {
      lines.push(`INSERT OR IGNORE INTO accounts (id, company_id, bank, account_suffix, opening_balance_kobo, opening_date) VALUES (${q(a.id)}, ${q(a.companyId)}, ${q(a.bank)}, ${q(a.accountSuffix)}, ${a.openingBalanceKobo}, ${q(a.openingDate)});`);
    }
  }
  for (const l of LOANS) {
    lines.push(`INSERT OR IGNORE INTO loan_facilities (id, company_id, lender, reference, principal_kobo, instalment_kobo, frequency, first_due_date, instalments, grace_days, created_at) VALUES (${q(l.id)}, ${q(l.companyId)}, ${q(l.lender)}, ${q(l.reference)}, ${l.principalKobo}, ${l.instalmentKobo}, ${q(l.frequency)}, ${q(l.firstDueDate)}, ${l.instalments}, ${l.graceDays}, ${q(l.createdAt)});`);
  }
  for (const u of DEMO_USERS) {
    lines.push(`INSERT OR IGNORE INTO users (id, email, name, role, party_id) VALUES (${q(u.id)}, ${q(u.email)}, ${q(u.name)}, ${q(u.role)}, ${q(u.partyId)});`);
    lines.push(`INSERT OR IGNORE INTO credentials (id, password_hash) VALUES (${q(u.id)}, ${q(await hashPassword(u.password))});`);
  }
  mkdirSync('.wrangler', { recursive: true });
  const file = '.wrangler/seed.sql';
  writeFileSync(file, `${lines.join('\n')}\n`);
  const args = ['wrangler', 'd1', 'execute', DB_NAME, remote ? '--remote' : '--local', `--file=${file}`];
  console.log(`> npx ${args.join(' ')}`);
  execFileSync('npx', args, { stdio: 'inherit', shell: true });
  console.log(`Seeded ${REGISTRY.length} companies, ${REGISTRY.reduce((n, r) => n + r.accounts.length, 0)} accounts, ${LOANS.length} loan facilities and ${DEMO_USERS.length} demo users (${remote ? 'remote' : 'local'}).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
