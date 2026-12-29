/**
 * Drizzle schema for Cloudflare D1 (SQLite). Column keys match the domain type
 * property names exactly so the generic Store adapter can map rows 1:1.
 * Money is integer kobo; timestamps are ISO 8601 text; JSON columns hold
 * rule data, transaction id lists and audit details.
 */

import type { InsightContent, RuleSettings, TransactionFields } from '@/lib/domain/types';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    role: text('role', { enum: ['officer', 'manager', 'company'] }).notNull(),
    partyId: text('party_id'),
  },
  (t) => [index('users_party_idx').on(t.partyId)],
);

/** Password hashes live apart from the user row so the User type never carries them. */
export const credentials = sqliteTable('credentials', {
  id: text('id').primaryKey(), // = users.id
  passwordHash: text('password_hash').notNull(),
});

/** Failed-login counter per normalised email; the lock lifts on its own. */
export const loginAttempts = sqliteTable('login_attempts', {
  id: text('id').primaryKey(), // normalised email
  failures: integer('failures').notNull(),
  firstFailureAt: text('first_failure_at').notNull(),
  lockedUntil: text('locked_until'),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(), // sha-256 of the bearer token
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const companies = sqliteTable('companies', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  sector: text('sector').notNull(),
  liquidityFloorKobo: integer('liquidity_floor_kobo').notNull(),
  largeTransferThresholdKobo: integer('large_transfer_threshold_kobo').notNull(),
  ruleSettings: text('rule_settings', { mode: 'json' }).$type<Partial<RuleSettings>>(),
});

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    companyId: text('company_id').notNull(),
    bank: text('bank', { enum: ['bank_a', 'bank_b'] }).notNull(),
    accountSuffix: text('account_suffix').notNull(),
    openingBalanceKobo: integer('opening_balance_kobo').notNull(),
    openingDate: text('opening_date').notNull(),
  },
  (t) => [index('accounts_company_idx').on(t.companyId), uniqueIndex('accounts_bank_suffix_uq').on(t.bank, t.accountSuffix)],
);

export const loanFacilities = sqliteTable(
  'loan_facilities',
  {
    id: text('id').primaryKey(),
    companyId: text('company_id').notNull(),
    lender: text('lender').notNull(),
    reference: text('reference').notNull(),
    principalKobo: integer('principal_kobo').notNull(),
    instalmentKobo: integer('instalment_kobo').notNull(),
    frequency: text('frequency', { enum: ['weekly', 'monthly', 'quarterly'] }).notNull(),
    firstDueDate: text('first_due_date').notNull(),
    instalments: integer('instalments').notNull(),
    graceDays: integer('grace_days').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('loans_company_idx').on(t.companyId)],
);

export const statements = sqliteTable(
  'statements',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    companyId: text('company_id').notNull(),
    fileName: text('file_name').notNull(),
    contentHash: text('content_hash').notNull(),
    uploadedBy: text('uploaded_by').notNull(),
    createdAt: text('created_at').notNull(),
    periodFrom: text('period_from'),
    periodTo: text('period_to'),
    linesRead: integer('lines_read').notNull(),
    matched: integer('matched').notNull(),
    mismatched: integer('mismatched').notNull(),
    statementOnly: integer('statement_only').notNull(),
    ledgerOnly: integer('ledger_only').notNull(),
    issues: text('issues', { mode: 'json' }).$type<string[]>().notNull(),
    missingTransactionIds: text('missing_transaction_ids', { mode: 'json' }).$type<string[]>().notNull(),
    statementOpeningKobo: integer('statement_opening_kobo'),
    statementClosingKobo: integer('statement_closing_kobo'),
    ledgerOpeningKobo: integer('ledger_opening_kobo').notNull(),
    ledgerClosingKobo: integer('ledger_closing_kobo').notNull(),
    differenceKobo: integer('difference_kobo'),
  },
  (t) => [
    // The duplicate-rejection policy at the database: the same file bytes for the same account are stored once.
    uniqueIndex('statements_account_hash_uq').on(t.accountId, t.contentHash),
    index('statements_account_idx').on(t.accountId),
    index('statements_company_idx').on(t.companyId),
    index('statements_created_idx').on(t.createdAt),
  ],
);

export const statementLines = sqliteTable(
  'statement_lines',
  {
    id: text('id').primaryKey(),
    statementId: text('statement_id').notNull(),
    line: integer('line').notNull(),
    date: text('date').notNull(),
    description: text('description').notNull(),
    reference: text('reference').notNull(),
    direction: text('direction', { enum: ['credit', 'debit'] }).notNull(),
    amountKobo: integer('amount_kobo').notNull(),
    balanceKobo: integer('balance_kobo'),
    status: text('status', { enum: ['matched', 'mismatched', 'statement_only'] }).notNull(),
    matchedTransactionId: text('matched_transaction_id'),
    ledgerAmountKobo: integer('ledger_amount_kobo'),
    ledgerDirection: text('ledger_direction', { enum: ['credit', 'debit'] }),
  },
  (t) => [index('statement_lines_statement_idx').on(t.statementId), index('statement_lines_txn_idx').on(t.matchedTransactionId)],
);

export const importRuns = sqliteTable(
  'import_runs',
  {
    id: text('id').primaryKey(),
    fileName: text('file_name').notNull(),
    format: text('format', { enum: ['mbox', 'csv'] }).notNull(),
    actorUserId: text('actor_user_id').notNull(),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    status: text('status', { enum: ['completed', 'failed'] }).notNull(),
    emailsRead: integer('emails_read').notNull(),
    posted: integer('posted').notNull(),
    duplicates: integer('duplicates').notNull(),
    setAside: integer('set_aside').notNull(),
    error: text('error'),
  },
  (t) => [index('import_runs_started_idx').on(t.startedAt)],
);

export const emails = sqliteTable(
  'emails',
  {
    id: text('id').primaryKey(),
    importRunId: text('import_run_id').notNull(),
    messageId: text('message_id').notNull(),
    fromAddress: text('from_address').notNull(),
    fromName: text('from_name').notNull(),
    toAddress: text('to_address').notNull(),
    subject: text('subject').notNull(),
    receivedAt: text('received_at').notNull(),
    contentType: text('content_type').notNull(),
    body: text('body').notNull(),
    bodyText: text('body_text').notNull(),
    contentHash: text('content_hash').notNull(),
  },
  (t) => [index('emails_run_idx').on(t.importRunId), index('emails_message_idx').on(t.messageId), uniqueIndex('emails_content_hash_uq').on(t.contentHash)],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    companyId: text('company_id').notNull(),
    accountId: text('account_id').notNull(),
    bank: text('bank', { enum: ['bank_a', 'bank_b'] }).notNull(),
    accountSuffix: text('account_suffix').notNull(),
    reference: text('reference').notNull(),
    direction: text('direction', { enum: ['credit', 'debit'] }).notNull(),
    amountKobo: integer('amount_kobo').notNull(),
    occurredAt: text('occurred_at').notNull(),
    description: text('description').notNull(),
    counterparty: text('counterparty'),
    reportedBalanceKobo: integer('reported_balance_kobo'),
    sourceEmailId: text('source_email_id').notNull(),
    importRunId: text('import_run_id').notNull(),
    postedAt: text('posted_at').notNull(),
  },
  (t) => [
    /** The dedup identity: a resend or forward of a known reference can never post twice, even under concurrent uploads. */
    uniqueIndex('transactions_identity_uq').on(t.bank, t.accountSuffix, t.reference),
    index('transactions_account_time_idx').on(t.accountId, t.occurredAt),
    index('transactions_company_idx').on(t.companyId),
    index('transactions_run_idx').on(t.importRunId),
    index('transactions_email_idx').on(t.sourceEmailId),
  ],
);

export const exceptions = sqliteTable(
  'import_exceptions',
  {
    id: text('id').primaryKey(),
    importRunId: text('import_run_id').notNull(),
    emailId: text('email_id').notNull(),
    reason: text('reason', { enum: ['duplicate', 'not_a_transaction', 'unreadable_amount', 'failed_attempt', 'unknown_account', 'missing_reference', 'invalid_date', 'unparseable'] }).notNull(),
    message: text('message').notNull(),
    bank: text('bank', { enum: ['bank_a', 'bank_b'] }),
    accountSuffix: text('account_suffix'),
    reference: text('reference'),
    duplicateOfTransactionId: text('duplicate_of_transaction_id'),
    candidate: text('candidate', { mode: 'json' }).$type<Partial<TransactionFields>>(),
    status: text('status', { enum: ['open', 'posted', 'dismissed'] }).notNull().default('open'),
    resolvedAt: text('resolved_at'),
    resolvedBy: text('resolved_by'),
    resolutionNote: text('resolution_note'),
    postedTransactionId: text('posted_transaction_id'),
  },
  (t) => [index('exceptions_run_idx').on(t.importRunId), index('exceptions_reason_idx').on(t.reason), index('exceptions_status_idx').on(t.status)],
);

export const alerts = sqliteTable(
  'alerts',
  {
    id: text('id').primaryKey(),
    companyId: text('company_id').notNull(),
    accountId: text('account_id'),
    rule: text('rule', { enum: ['low_liquidity', 'large_outgoing_transfer', 'persistent_negative_cash_flow', 'counterparty_concentration', 'inflow_drop', 'outflow_spike', 'unusual_frequency', 'behaviour_deviation', 'repayment_missed'] }).notNull(),
    severity: text('severity', { enum: ['low', 'medium', 'high'] }).notNull(),
    status: text('status', { enum: ['open', 'acknowledged', 'resolved'] }).notNull(),
    message: text('message').notNull(),
    data: text('data', { mode: 'json' }).$type<Record<string, number | string | null>>().notNull(),
    transactionIds: text('transaction_ids', { mode: 'json' }).$type<string[]>().notNull(),
    fingerprint: text('fingerprint').notNull(),
    createdAt: text('created_at').notNull(),
    resolvedAt: text('resolved_at'),
    resolutionNote: text('resolution_note'),
  },
  (t) => [index('alerts_company_idx').on(t.companyId), index('alerts_status_idx').on(t.status), uniqueIndex('alerts_fingerprint_uq').on(t.fingerprint)],
);

export const observations = sqliteTable(
  'alert_observations',
  {
    id: text('id').primaryKey(),
    alertId: text('alert_id').notNull(),
    authorUserId: text('author_user_id').notNull(),
    text: text('text').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('observations_alert_idx').on(t.alertId)],
);

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    actorUserId: text('actor_user_id').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    at: text('at').notNull(),
    details: text('details', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  },
  (t) => [index('audit_log_entity_idx').on(t.entityType, t.entityId), index('audit_log_at_idx').on(t.at), index('audit_log_action_idx').on(t.action)],
);

export const insights = sqliteTable(
  'insights',
  {
    id: text('id').primaryKey(),
    companyId: text('company_id'),
    alertId: text('alert_id'),
    kind: text('kind', { enum: ['company_summary', 'alert_explanation', 'portfolio_briefing', 'question'] }).notNull(),
    model: text('model').notNull(),
    prompt: text('prompt'),
    content: text('content', { mode: 'json' }).$type<InsightContent>().notNull(),
    snapshotHash: text('snapshot_hash').notNull(),
    droppedCount: integer('dropped_count').notNull(),
    createdAt: text('created_at').notNull(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [index('insights_company_idx').on(t.companyId, t.createdAt), index('insights_alert_idx').on(t.alertId)],
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind', { enum: ['alert_raised', 'import_completed', 'report_ready'] }).notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    href: text('href').notNull(),
    createdAt: text('created_at').notNull(),
    readAt: text('read_at'),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)],
);

export const reports = sqliteTable(
  'monitoring_reports',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    periodFrom: text('period_from'),
    periodTo: text('period_to'),
    markdown: text('markdown').notNull(),
    createdAt: text('created_at').notNull(),
    createdBy: text('created_by').notNull(),
    model: text('model'),
  },
  (t) => [index('reports_created_idx').on(t.createdAt)],
);

export const schema = {
  users,
  credentials,
  sessions,
  loginAttempts,
  companies,
  accounts,
  importRuns,
  emails,
  transactions,
  exceptions,
  alerts,
  observations,
  auditLog,
  insights,
  notifications,
  reports,
  loanFacilities,
  statements,
  statementLines,
};
