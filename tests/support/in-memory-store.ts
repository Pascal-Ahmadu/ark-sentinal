/**
 * In-memory adapters for the application ports. Used by the domain and
 * application tests so the full use-case layer runs with no database, no
 * HTTP and no React.
 */

import type { Store, Table } from '@/lib/app/ports';

export class InMemoryTable<T extends { id: string }> implements Table<T> {
  private readonly rows = new Map<string, T>();

  async get(id: string): Promise<T | null> {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async getMany(ids: string[]): Promise<T[]> {
    return [...new Set(ids)].flatMap((id) => {
      const row = this.rows.get(id);
      return row ? [structuredClone(row)] : [];
    });
  }

  async all(): Promise<T[]> {
    return [...this.rows.values()].map((r) => structuredClone(r));
  }

  async where(filter: Partial<T>): Promise<T[]> {
    const entries = Object.entries(filter) as [keyof T, unknown][];
    return (await this.all()).filter((row) => entries.every(([k, v]) => row[k] === v));
  }

  async insert(row: T): Promise<T> {
    if (this.rows.has(row.id)) throw new Error(`Duplicate id ${row.id}`);
    this.rows.set(row.id, structuredClone(row));
    return structuredClone(row);
  }

  async update(id: string, patch: Partial<Omit<T, 'id'>>): Promise<T> {
    const existing = this.rows.get(id);
    if (!existing) throw new Error(`No row ${id}`);
    const next = { ...existing, ...patch, id } as T;
    this.rows.set(id, next);
    return structuredClone(next);
  }
}

export function createInMemoryStore(): Store {
  return {
    users: new InMemoryTable(),
    credentials: new InMemoryTable(),
    sessions: new InMemoryTable(),
    loginAttempts: new InMemoryTable(),
    companies: new InMemoryTable(),
    accounts: new InMemoryTable(),
    importRuns: new InMemoryTable(),
    emails: new InMemoryTable(),
    transactions: new InMemoryTable(),
    exceptions: new InMemoryTable(),
    alerts: new InMemoryTable(),
    observations: new InMemoryTable(),
    auditLog: new InMemoryTable(),
    insights: new InMemoryTable(),
    notifications: new InMemoryTable(),
    reports: new InMemoryTable(),
    loans: new InMemoryTable(),
    statements: new InMemoryTable(),
    statementLines: new InMemoryTable(),
  };
}

export { FixedClock, SequentialIds } from '@/lib/app/runtime';
