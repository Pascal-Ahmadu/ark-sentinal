/**
 * Ports (hexagonal architecture). The application layer depends only on these
 * interfaces. Adapters implement them: an in-memory store for tests, Drizzle
 * on Cloudflare D1 in production. Nothing in lib/app or lib/domain may import
 * a concrete adapter.
 */

import type { Alert, AlertObservation, AuditEntry, BankAccount, BankStatement, BankStatementLine, Company, ImportException, ImportRun, Insight, LoanFacility, MonitoringReport, Notification, RawEmail, Transaction, User } from '@/lib/domain/types';

/** Injected time source so rules and audit stamps are deterministic in tests. */
export interface Clock {
  /** ISO 8601 timestamp. */
  now(): string;
}

/** Injected id source. Production uses crypto.randomUUID(); tests use sequential ids. */
export interface IdGenerator {
  next(prefix: string): string;
}

/**
 * Minimal table abstraction. `where` takes an equality filter so a SQL adapter
 * can translate it directly; anything richer belongs in a dedicated query
 * method on the adapter, not here.
 */
export interface Table<T extends { id: string }> {
  get(id: string): Promise<T | null>;
  /** The rows whose ids are listed, in no particular order; unknown ids are skipped. One round trip per batch, not per id. */
  getMany(ids: string[]): Promise<T[]>;
  all(): Promise<T[]>;
  where(filter: Partial<T>): Promise<T[]>;
  insert(row: T): Promise<T>;
  update(id: string, patch: Partial<Omit<T, 'id'>>): Promise<T>;
}

/** Password hash kept apart from the User row so the domain type never carries it. */
export interface Credential {
  /** = User.id */
  id: string;
  passwordHash: string;
}

/** Failed-login counter keyed by normalised email. */
export interface LoginAttempt {
  id: string;
  failures: number;
  firstFailureAt: string;
  lockedUntil: string | null;
}

/** Server-side session. `id` is the SHA-256 of the bearer token, never the token itself. */
export interface SessionRow {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface Store {
  users: Table<User>;
  credentials: Table<Credential>;
  sessions: Table<SessionRow>;
  loginAttempts: Table<LoginAttempt>;
  companies: Table<Company>;
  accounts: Table<BankAccount>;
  importRuns: Table<ImportRun>;
  emails: Table<RawEmail>;
  transactions: Table<Transaction>;
  exceptions: Table<ImportException>;
  alerts: Table<Alert>;
  observations: Table<AlertObservation>;
  auditLog: Table<AuditEntry>;
  insights: Table<Insight>;
  notifications: Table<Notification>;
  reports: Table<MonitoringReport>;
  loans: Table<LoanFacility>;
  statements: Table<BankStatement>;
  statementLines: Table<BankStatementLine>;
}
