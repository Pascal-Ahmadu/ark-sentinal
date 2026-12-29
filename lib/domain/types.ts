/**
 * Framework-free domain contracts for the transaction monitoring platform.
 * These are the shapes the pure parsing, ledger and rule functions in
 * lib/domain operate on. The data layer maps DB rows into these; nothing
 * here imports Drizzle, Next, or React.
 */

/** Integer kobo. ₦1 = 100 kobo. Never store or compute money as floats. */
export type Kobo = number;

/**
 * prudent  = Ark Capital monitoring officer (full access, all companies).
 * manager  = Ark Capital portfolio manager (read-only, all companies).
 * company  = a portfolio company's own finance contact (its own records only).
 */
export type Role = 'officer' | 'manager' | 'company';

/** The authenticated principal. `partyId` is the company id for investees; null otherwise. */
export interface Session {
  userId: string;
  role: Role;
  partyId: string | null;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  partyId: string | null;
}

export type BankCode = 'bank_a' | 'bank_b';

export const BANK_LABEL: Record<BankCode, string> = { bank_a: 'Bank A', bank_b: 'Bank B' };

/** A portfolio company with its configured risk thresholds (test inputs, never inferred). */
export interface Company {
  id: string;
  name: string;
  sector: string;
  /** Estimated balance below this raises a low-liquidity alert. */
  liquidityFloorKobo: Kobo;
  /** A single debit above this raises a large-outgoing-transfer alert. */
  largeTransferThresholdKobo: Kobo;
  /** Per-company overrides for the other rules; null means defaults. */
  ruleSettings: Partial<RuleSettings> | null;
}

/** A bank account known to the registry. Only the masked suffix is ever stored. */
export interface BankAccount {
  id: string;
  companyId: string;
  bank: BankCode;
  /** Last digits as the bank prints them, e.g. "1234". */
  accountSuffix: string;
  /** Supplied assumption, not a verified bank balance. */
  openingBalanceKobo: Kobo;
  /** ISO date (YYYY-MM-DD) the opening balance applies from. */
  openingDate: string;
}

export type ImportFormat = 'mbox' | 'csv';

export type ImportStatus = 'completed' | 'failed';

/** One upload. Every email in the file is accounted for in posted + duplicates + setAside. */
export interface ImportRun {
  id: string;
  fileName: string;
  format: ImportFormat;
  actorUserId: string;
  /** ISO 8601 */
  startedAt: string;
  finishedAt: string | null;
  status: ImportStatus;
  emailsRead: number;
  posted: number;
  duplicates: number;
  setAside: number;
  error: string | null;
}

/** A notification email exactly as received, kept for traceability. */
export interface RawEmail {
  id: string;
  importRunId: string;
  messageId: string;
  fromAddress: string;
  fromName: string;
  toAddress: string;
  subject: string;
  /** ISO 8601, from the Date header. */
  receivedAt: string;
  contentType: string;
  /** Verbatim body as exported (HTML or text). */
  body: string;
  /** Plain-text rendering of the body used for extraction. */
  bodyText: string;
  /** SHA-256 of messageId + body; lets a re-upload reuse the stored row. */
  contentHash: string;
}

export type Direction = 'credit' | 'debit';

/** A posted, validated, unique transaction. Identity = bank + accountSuffix + reference. */
export interface Transaction {
  id: string;
  companyId: string;
  accountId: string;
  bank: BankCode;
  accountSuffix: string;
  reference: string;
  direction: Direction;
  amountKobo: Kobo;
  /** ISO 8601 UTC instant the bank states for the transaction. */
  occurredAt: string;
  /** Narration or description as the bank printed it. */
  description: string;
  /** Counterparty when the narration names one, else null. */
  counterparty: string | null;
  /** Balance the bank stated in the same email, if any. Never used for the estimate. */
  reportedBalanceKobo: Kobo | null;
  sourceEmailId: string;
  importRunId: string;
  /** ISO 8601 */
  postedAt: string;
}

export type ExceptionReason =
  | 'duplicate'
  | 'not_a_transaction'
  | 'unreadable_amount'
  | 'failed_attempt'
  | 'unknown_account'
  | 'missing_reference'
  | 'invalid_date'
  | 'unparseable';

/** An email that did not become a posted transaction, with the reason an officer can read. */
export interface ImportException {
  id: string;
  importRunId: string;
  emailId: string;
  reason: ExceptionReason;
  message: string;
  bank: BankCode | null;
  accountSuffix: string | null;
  reference: string | null;
  /** For duplicates: the transaction that was already posted. */
  duplicateOfTransactionId: string | null;
  /** Whatever the extractor could read, so an officer can correct and post it. */
  candidate: Partial<TransactionFields> | null;
  /** open: awaiting a human; posted: corrected and posted; dismissed: closed with a reason. */
  status: ExceptionStatus;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolutionNote: string | null;
  /** The transaction posted from this exception, when status is 'posted'. */
  postedTransactionId: string | null;
}

export type ExceptionStatus = 'open' | 'posted' | 'dismissed';

export type LoanFrequency = 'weekly' | 'monthly' | 'quarterly';

/**
 * A loan facility whose repayments are monitored against the register. The
 * lender's reference is what the bank narration carries when an instalment
 * is paid; the schedule itself is derived (see lib/domain/loans.ts).
 */
export interface LoanFacility {
  id: string;
  companyId: string;
  lender: string;
  /** Narration keyword that identifies a repayment, e.g. "ARKWC-ALPHA". */
  reference: string;
  principalKobo: Kobo;
  instalmentKobo: Kobo;
  frequency: LoanFrequency;
  /** YYYY-MM-DD of the first instalment. */
  firstDueDate: string;
  /** Number of instalments in the schedule. */
  instalments: number;
  /** Days after the due date before an instalment counts as missed. */
  graceDays: number;
  createdAt: string;
}

export type StatementLineStatus = 'matched' | 'mismatched' | 'statement_only';

/**
 * One uploaded bank statement with its stored reconciliation summary. The
 * per-line results live in BankStatementLine rows. A statement snapshots the
 * register at upload time: a later email import does not rewrite it.
 */
export interface BankStatement {
  id: string;
  accountId: string;
  /** Denormalised from the account so visibility filters need no join. */
  companyId: string;
  fileName: string;
  /** SHA-256 of the raw file text; the duplicate-rejection key per account. */
  contentHash: string;
  uploadedBy: string;
  createdAt: string;
  periodFrom: string | null;
  periodTo: string | null;
  linesRead: number;
  matched: number;
  mismatched: number;
  statementOnly: number;
  ledgerOnly: number;
  /** Parse issues (unreadable rows), kept so coverage is visible. */
  issues: string[];
  /** Register transactions in the period absent from the statement. */
  missingTransactionIds: string[];
  statementOpeningKobo: Kobo | null;
  statementClosingKobo: Kobo | null;
  ledgerOpeningKobo: Kobo;
  ledgerClosingKobo: Kobo;
  differenceKobo: Kobo | null;
}

/** One parsed statement line with its match result. */
export interface BankStatementLine {
  id: string;
  statementId: string;
  /** 1-based line number in the file (header excluded). */
  line: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  reference: string;
  direction: Direction;
  amountKobo: Kobo;
  balanceKobo: Kobo | null;
  status: StatementLineStatus;
  matchedTransactionId: string | null;
  /** The register side, set only for status 'mismatched' so the row can show both figures. */
  ledgerAmountKobo: Kobo | null;
  ledgerDirection: Direction | null;
}

/** The bank-stated fields of a transaction, as extracted or as corrected by an officer. */
export type TransactionFields = Pick<Transaction, 'bank' | 'accountSuffix' | 'reference' | 'direction' | 'amountKobo' | 'occurredAt' | 'description' | 'counterparty' | 'reportedBalanceKobo'>;

export type AlertSeverity = 'low' | 'medium' | 'high';

export type AlertStatus = 'open' | 'acknowledged' | 'resolved';

export type AlertRule =
  | 'low_liquidity'
  | 'large_outgoing_transfer'
  | 'persistent_negative_cash_flow'
  | 'counterparty_concentration'
  | 'inflow_drop'
  | 'outflow_spike'
  | 'unusual_frequency'
  | 'behaviour_deviation'
  | 'repayment_missed';

export const ALERT_RULES: readonly AlertRule[] = [
  'low_liquidity',
  'large_outgoing_transfer',
  'persistent_negative_cash_flow',
  'counterparty_concentration',
  'inflow_drop',
  'outflow_spike',
  'unusual_frequency',
  'behaviour_deviation',
  'repayment_missed',
];

/**
 * Tunable windows and multipliers behind the non-threshold rules. Stored per
 * company; absent fields fall back to DEFAULT_RULE_SETTINGS.
 */
export interface RuleSettings {
  /** Consecutive days of net outflow before the persistent-negative rule fires. */
  negativeCashFlowDays: number;
  /** Share of outflows to one counterparty that fires the concentration rule (0 to 1). */
  concentrationShare: number;
  /** Minimum payments to that counterparty before concentration is considered. */
  concentrationMinDebits: number;
  /** Window (days) compared with the preceding window for inflow drop and outflow spike. */
  windowDays: number;
  /** Inflows must fall by at least this share versus the prior window (0 to 1). */
  inflowDropShare: number;
  /** Outflows must exceed the prior window by this multiplier. */
  outflowSpikeMultiplier: number;
  /** Daily transaction count more than this many standard deviations above the mean. */
  frequencyZ: number;
  /** A debit more than this many standard deviations above the company's historical debit. */
  deviationZ: number;
  /** Minimum debits in history before the deviation rule is considered. */
  deviationMinSamples: number;
}

export const DEFAULT_RULE_SETTINGS: RuleSettings = {
  negativeCashFlowDays: 3,
  concentrationShare: 0.4,
  concentrationMinDebits: 3,
  windowDays: 3,
  inflowDropShare: 0.5,
  outflowSpikeMultiplier: 2,
  frequencyZ: 2,
  deviationZ: 2.5,
  deviationMinSamples: 10,
};

/** Deterministic business-activity category derived from the bank's narration. */
export type TransactionCategory =
  | 'sales_receipts'
  | 'customer_payment'
  | 'export_proceeds'
  | 'supplier_payment'
  | 'inventory'
  | 'logistics'
  | 'fuel_energy'
  | 'bank_fees'
  | 'rent_utilities'
  | 'services'
  | 'loan_repayment'
  | 'other';

/** An AI-generated insight stored with the data it was based on. */
export interface Insight {
  id: string;
  companyId: string | null;
  alertId: string | null;
  kind: 'company_summary' | 'alert_explanation' | 'portfolio_briefing' | 'question';
  model: string;
  /** The question asked, for kind = question. */
  prompt: string | null;
  /** Validated structured output (InsightContent), as JSON. */
  content: InsightContent;
  /** Hash of the context pack the model saw; a later import changes it. */
  snapshotHash: string;
  /** Observations the citation guard removed, kept for transparency. */
  droppedCount: number;
  createdAt: string;
  createdBy: string;
}

export type ObservationKind = 'summary' | 'trend' | 'anomaly' | 'risk' | 'recommendation';

export interface InsightObservation {
  kind: ObservationKind;
  severity: AlertSeverity | null;
  claim: string;
  /** References the model cited; every one is verified to exist in the context. */
  transactionRefs: string[];
  /** 0 to 1 as stated by the model. */
  confidence: number;
}

export interface InsightContent {
  headline: string;
  observations: InsightObservation[];
  /** Set by the guard when the model's confidence was low or citations were thin. */
  needsHumanReview: boolean;
  /** For answers: the register query string (with leading '?') that reproduces the rows the answer was built from. */
  registerQuery?: string;
}

/** An in-app notification for one user. */
export interface Notification {
  id: string;
  userId: string;
  kind: 'alert_raised' | 'import_completed' | 'report_ready';
  title: string;
  message: string;
  href: string;
  createdAt: string;
  readAt: string | null;
}

/** A generated portfolio monitoring report, stored as Markdown. */
export interface MonitoringReport {
  id: string;
  title: string;
  periodFrom: string | null;
  periodTo: string | null;
  markdown: string;
  createdAt: string;
  createdBy: string;
  model: string | null;
}

export interface Alert {
  id: string;
  companyId: string;
  accountId: string | null;
  rule: AlertRule;
  severity: AlertSeverity;
  status: AlertStatus;
  message: string;
  /** Rule-specific figures captured when the alert was raised (kobo, dates, names). */
  data: Record<string, number | string | null>;
  /** Transactions a monitoring officer should open to investigate. */
  transactionIds: string[];
  /**
   * Stable identity of the trigger (rule + the facts that fired it). Re-running the
   * rules never raises a second alert with the same fingerprint.
   */
  fingerprint: string;
  /** ISO 8601 */
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

/** A rule evaluation result the application layer may persist as a new Alert. */
export interface AlertCandidate {
  companyId: string;
  accountId: string | null;
  rule: AlertRule;
  severity: AlertSeverity;
  message: string;
  data: Record<string, number | string | null>;
  transactionIds: string[];
  fingerprint: string;
}

/** A note a monitoring officer records against an alert. */
export interface AlertObservation {
  id: string;
  alertId: string;
  authorUserId: string;
  text: string;
  /** ISO 8601 */
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  /** User id, or 'system' for scheduled jobs. */
  actorUserId: string;
  /** Dotted verb, e.g. 'import.completed', 'alert.resolved'. */
  action: string;
  entityType: string;
  entityId: string;
  /** ISO 8601 */
  at: string;
  details: Record<string, unknown>;
}
