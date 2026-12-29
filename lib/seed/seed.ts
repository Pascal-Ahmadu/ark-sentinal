/**
 * Seeds the registry and demo users into any Store. Idempotent: rows that
 * already exist are left alone, so it is safe to run on every deploy and in
 * every test.
 */

import type { Store } from '@/lib/app/ports';
import { hashPassword } from '@/lib/auth/password';
import { DEMO_USERS, REGISTRY } from './registry';

export interface SeedResult {
  companies: number;
  accounts: number;
  users: number;
}

export async function seedRegistry(store: Pick<Store, 'companies' | 'accounts'>): Promise<Pick<SeedResult, 'companies' | 'accounts'>> {
  let companies = 0;
  let accounts = 0;
  for (const { company, accounts: accts } of REGISTRY) {
    if (!(await store.companies.get(company.id))) {
      await store.companies.insert(company);
      companies++;
    }
    for (const account of accts) {
      if (!(await store.accounts.get(account.id))) {
        await store.accounts.insert(account);
        accounts++;
      }
    }
  }
  return { companies, accounts };
}

export async function seedDemoUsers(store: Pick<Store, 'users' | 'credentials'>): Promise<number> {
  let users = 0;
  for (const { password, ...user } of DEMO_USERS) {
    if (await store.users.get(user.id)) continue;
    await store.users.insert(user);
    await store.credentials.insert({ id: user.id, passwordHash: await hashPassword(password) });
    users++;
  }
  return users;
}

export async function seedAll(store: Store): Promise<SeedResult> {
  const registry = await seedRegistry(store);
  const users = await seedDemoUsers(store);
  return { ...registry, users };
}
