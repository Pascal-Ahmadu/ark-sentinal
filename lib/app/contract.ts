/**
 * The application contract: what the UI (server components and actions) may
 * ask of the monitoring platform, the view shapes it gets back, and the
 * errors it must translate. Pure types plus error classes; the
 * implementation is in monitoring-app.ts.
 */

import type { AccountPosition, DailyPoint, FlowMetrics } from '@/lib/domain/ledger';
import type { LoanSchedule } from '@/lib/domain/loans';
import type {
  Alert,
  AlertObservation,
  AlertRule,
  AlertStatus,
  AuditEntry,
  BankAccount,
  BankCode,
  BankStatement,
  BankStatementLine,
  Company,
  Direction,
  ImportException,
  ImportFormat,
  ImportRun,
  Insight,
  Kobo,
  LoanFacility,
  LoanFrequency,
  MonitoringReport,
  Notification,
  RawEmail,
  Role,
  RuleSettings,
  Session,
  Transaction,
  TransactionCategory,
  TransactionFields,
  User,
} from '@/lib/domain/types';
import type { ThresholdInput } from '@/lib/domain/validate';

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'app_error',
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(public readonly issues: string[]) {
    super(issues.join('; '), 'validation');
  }
}

export class NotFoundError extends AppError {
  constructor(entity: string, id: string) {
    super(`${entity} ${id} not found`, 'not_found');
  }
}

export class AccessDeniedError extends AppError {
  constructor(message = 'Not allowed') {
    super(message, 'access_denied');
  }
}

export class InvalidTransitionError extends AppError {
  constructor(message: string) {
    super(message, 'invalid_transition');
  }
}

/** Inclusive date bounds (YYYY-MM-DD, West Africa Time). Either side optional. */
export interface Period {
  from?: string;
  to?: string;
}

export interface TransactionView {
  transaction: Transaction;
  companyName: string;
  /** "Bank A ···1234" */
  accountLabel: string;
  emailSubject: string;
  /** Deterministic business-activity category from the narration. */
  category: TransactionCategory;
}

export interface TransactionFilter extends Period {
  companyId?: string;
  accountId?: string;
  direction?: Direction;
  /** Free text over reference, description and counterparty. */
  q?: string;
  category?: TransactionCategory;
}

export interface TransactionDetail {
  transaction: Transaction;
  company: Company;
  account: BankAccount;
  email: RawEmail;
  importRun: ImportRun | null;
  /** Running estimate after this transaction, in posting order. */
  balanceAfterKobo: Kobo;
  mismatch: boolean;
}

export interface AccountView {
  account: BankAccount;
  position: AccountPosition;
  /** Flows inside the requested period. */
  flows: FlowMetrics;
}

export interface CompanySummary {
  company: Company;
  estimatedBalanceKobo: Kobo;
  flows: FlowMetrics;
  openAlerts: number;
  transactionCount: number;
  lastTransactionAt: string | null;
  /** Emails that stated a balance disagreeing with the estimate. */
  mismatchCount: number;
  belowFloor: boolean;
}

export interface LoanView {
  loan: LoanFacility;
  schedule: LoanSchedule;
}

/** A facility as listed on the portfolio-wide Loans page. */
export interface LoanPortfolioItem extends LoanView {
  companyName: string;
}

export interface CompanyView extends CompanySummary {
  accounts: AccountView[];
  /** Loan facilities with their derived repayment schedules. */
  loans: LoanView[];
  series: DailyPoint[];
  recent: TransactionView[];
  alerts: Alert[];
}

export interface PortfolioSummary {
  companies: CompanySummary[];
  estimatedBalanceKobo: Kobo;
  flows: FlowMetrics;
  openAlerts: number;
  transactionCount: number;
  series: DailyPoint[];
  recent: TransactionView[];
  /** Unresolved alerts, newest first. */
  alerts: Alert[];
}

export interface ImportInput {
  fileName: string;
  content: string;
  /** Defaults to the file extension. */
  format?: ImportFormat;
}

export interface ExceptionView {
  exception: ImportException;
  email: RawEmail | null;
  companyName: string | null;
}

/** Corrected fields an officer posts from a set-aside email. Amounts in kobo. */
export type ExceptionPostInput = TransactionFields;

export interface ImportReport {
  run: ImportRun;
  exceptions: ExceptionView[];
  postedByAccount: { account: BankAccount; companyName: string; posted: number; inflowsKobo: Kobo; outflowsKobo: Kobo }[];
  /** The transactions this run posted, newest first. */
  posted: TransactionView[];
  /** Alerts raised by the rule pass that followed this import. */
  alertsRaised: number;
}

export interface StatementUploadInput {
  accountId: string;
  fileName: string;
  content: string;
}

export interface StatementFilter {
  accountId?: string;
  companyId?: string;
}

export interface StatementListItem {
  statement: BankStatement;
  account: BankAccount;
  companyName: string;
}

export interface StatementView {
  statement: BankStatement;
  account: BankAccount;
  company: Company;
  /** Parsed lines with their match results, in file order. */
  lines: BankStatementLine[];
  /** Register transactions in the statement period absent from the statement, in posting order. */
  missing: TransactionView[];
}

export interface AlertFilter {
  companyId?: string;
  status?: AlertStatus;
  rule?: AlertRule;
}

export interface AlertView {
  alert: Alert;
  company: Company;
  observations: AlertObservation[];
  /** The transactions behind the alert, in posting order. */
  transactions: TransactionView[];
}

export interface RiskCheckResult {
  raised: number;
  autoResolved: number;
  companies: number;
}

export interface CompanyInput {
  name: string;
  sector: string;
  liquidityFloorKobo: Kobo;
  largeTransferThresholdKobo: Kobo;
  ruleSettings: Partial<RuleSettings> | null;
}

export interface AccountInput {
  companyId: string;
  bank: BankCode;
  accountSuffix: string;
  openingBalanceKobo: Kobo;
  openingDate: string;
}

export interface LoanInput {
  companyId: string;
  lender: string;
  reference: string;
  principalKobo: Kobo;
  instalmentKobo: Kobo;
  frequency: LoanFrequency;
  firstDueDate: string;
  instalments: number;
  graceDays: number;
}

export interface InviteInput {
  email: string;
  name: string;
  role: Role;
  partyId: string | null;
}

export interface InviteResult {
  user: User;
  /** Shown once to the inviting officer; never stored in clear. */
  temporaryPassword: string;
}

export interface CounterpartySummary {
  name: string;
  category: TransactionCategory;
  companies: string[];
  inflowsKobo: Kobo;
  outflowsKobo: Kobo;
  credits: number;
  debits: number;
  /** Share of all visible outflows in the period (0 to 1). */
  outflowShare: number;
  firstSeenAt: string;
  lastSeenAt: string;
  transactionIds: string[];
}

export interface AuditFilter extends Period {
  action?: string;
  actorUserId?: string;
  q?: string;
  limit?: number;
}

export interface InsightFilter {
  companyId?: string;
  alertId?: string;
  kind?: Insight['kind'];
  limit?: number;
}

export interface ReportInput {
  title: string;
  periodFrom: string | null;
  periodTo: string | null;
  markdown: string;
  model: string | null;
}

export interface MonitoringApp {
  /** Parses an export, posts every valid unique transaction, sets the rest aside with a reason, then re-runs the rules. Officers only. */
  importNotifications(session: Session, input: ImportInput): Promise<ImportReport>;
  listImportRuns(session: Session): Promise<ImportRun[]>;
  getImportRun(session: Session, id: string): Promise<ImportReport>;
  listExceptions(session: Session, importRunId?: string): Promise<ExceptionView[]>;
  /** Posts a transaction from a set-aside email using the officer's corrected fields; the exception closes as 'posted'. */
  postException(session: Session, exceptionId: string, input: ExceptionPostInput): Promise<Transaction>;
  /** Closes a set-aside email without posting, recording why. */
  dismissException(session: Session, exceptionId: string, note: string): Promise<ImportException>;
  getEmail(session: Session, id: string): Promise<RawEmail>;

  portfolio(session: Session, period?: Period): Promise<PortfolioSummary>;
  listCompanies(session: Session, period?: Period): Promise<CompanySummary[]>;
  getCompany(session: Session, companyId: string, period?: Period): Promise<CompanyView>;
  /** Officers only. Re-evaluates the company's alerts afterwards. */
  updateThresholds(session: Session, companyId: string, input: ThresholdInput): Promise<Company>;

  listTransactions(session: Session, filter?: TransactionFilter): Promise<TransactionView[]>;
  getTransaction(session: Session, id: string): Promise<TransactionDetail>;

  /**
   * Parses a bank statement CSV for one account, reconciles it against the
   * posted register, and stores the result. Officers only. Re-uploading the
   * same file bytes for the same account is rejected as a duplicate (a stored
   * statement is audit evidence); a corrected file creates a new statement.
   * The result snapshots the register at upload time.
   */
  importStatement(session: Session, input: StatementUploadInput): Promise<StatementView>;
  /** Stored statements, newest first. Officers and managers; company users see none. */
  listStatements(session: Session, filter?: StatementFilter): Promise<StatementListItem[]>;
  getStatement(session: Session, id: string): Promise<StatementView>;

  listAlerts(session: Session, filter?: AlertFilter): Promise<Alert[]>;
  getAlert(session: Session, id: string): Promise<AlertView>;
  acknowledgeAlert(session: Session, id: string): Promise<Alert>;
  resolveAlert(session: Session, id: string, note: string): Promise<Alert>;
  reopenAlert(session: Session, id: string): Promise<Alert>;
  addObservation(session: Session, alertId: string, text: string): Promise<AlertObservation>;
  /** Re-runs every rule over every visible company. Officers only. */
  runRiskCheck(session: Session): Promise<RiskCheckResult>;

  listAuditLog(session: Session, filter?: AuditFilter | number): Promise<AuditEntry[]>;

  /** Officers only. */
  createCompany(session: Session, input: CompanyInput): Promise<Company>;
  updateCompany(session: Session, companyId: string, input: CompanyInput): Promise<Company>;
  addAccount(session: Session, input: AccountInput): Promise<BankAccount>;
  /** Registers a loan facility to monitor and re-runs the company's rules. */
  addLoan(session: Session, input: LoanInput): Promise<LoanFacility>;
  /** Every facility the viewer may see, with its schedule as of the latest posting. */
  listLoans(session: Session): Promise<LoanPortfolioItem[]>;
  listUsers(session: Session): Promise<User[]>;
  inviteUser(session: Session, input: InviteInput): Promise<InviteResult>;

  listCounterparties(session: Session, period?: Period): Promise<CounterpartySummary[]>;

  listNotifications(session: Session, unreadOnly?: boolean): Promise<Notification[]>;
  markNotificationsRead(session: Session, ids?: string[]): Promise<number>;

  recordInsight(session: Session, insight: Omit<Insight, 'id' | 'createdAt' | 'createdBy'>): Promise<Insight>;
  listInsights(session: Session, filter?: InsightFilter): Promise<Insight[]>;

  createReport(session: Session, input: ReportInput): Promise<MonitoringReport>;
  listReports(session: Session): Promise<MonitoringReport[]>;
  getReport(session: Session, id: string): Promise<MonitoringReport>;
}

/** The principal used by automated ingestion (the inbox webhook). */
export const SYSTEM_SESSION: Session = { userId: 'system', role: 'officer', partyId: null };
