/**
 * The application layer: every use case the UI calls, over the Store port.
 * Access rules live here (who may see which company), as does the import
 * pipeline (parse → extract → validate → dedupe → post or set aside) and the
 * idempotent alert sync. No framework imports; fully testable in memory.
 */

import { parseEmailCsv } from '@/lib/domain/email/csv';
import { bodyToText } from '@/lib/domain/email/html';
import { parseMbox } from '@/lib/domain/email/mbox';
import type { EmailMessage } from '@/lib/domain/email/message';
import { headerDateToIso, sha256Hex } from '@/lib/domain/email/message';
import { categorise } from '@/lib/domain/categorise';
import { extractTransaction } from '@/lib/domain/extract';
import { loanSchedule } from '@/lib/domain/loans';
import { parseStatementCsv, reconcileStatement } from '@/lib/domain/reconcile';
import {
  accountPosition,
  addFlows,
  dailySeries,
  emptyFlows,
  flowMetrics,
  inPeriod,
  mergeDailySeries,
  orderTransactions,
  runLedger,
  watDate,
  type LedgerEntry,
} from '@/lib/domain/ledger';
import { effectiveSettings, evaluateRules, type CompanyLedger } from '@/lib/domain/rules';
import { BANK_LABEL, type Alert, type AlertCandidate, type AlertObservation, type AuditEntry, type BankAccount, type BankStatement, type Company, type ImportException, type ImportFormat, type ImportRun, type Notification, type RawEmail, type Session, type Transaction, type User } from '@/lib/domain/types';
import { accountSchema, companySchema, exceptionDismissSchema, inviteSchema, issueMessages, loanSchema, observationSchema, thresholdSchema, transactionCandidateSchema, type ThresholdInput } from '@/lib/domain/validate';
import {
  AccessDeniedError,
  AppError,
  InvalidTransitionError,
  NotFoundError,
  ValidationError,
  type CompanySummary,
  type ExceptionView,
  type CounterpartySummary,
  type ImportInput,
  type ImportReport,
  type LoanPortfolioItem,
  type MonitoringApp,
  type Period,
  type RiskCheckResult,
  type StatementView,
  type TransactionView,
} from './contract';
import type { Clock, IdGenerator, Store } from './ports';

/** Outbound alert delivery (email or webhook). Optional; absent means in-app only. */
export interface Notifier {
  send(message: { to: string[]; subject: string; text: string }): Promise<void>;
}

export interface AppDeps {
  store: Store;
  clock: Clock;
  ids: IdGenerator;
  notifier?: Notifier;
  /** Hashes a password for invited users. Injected so the app layer stays crypto-agnostic. */
  hashPassword?: (password: string) => Promise<string>;
  /** Generates a temporary password for invited users. */
  randomPassword?: () => string;
}

/** Upload limit: the supplied export is ~130 KB; this leaves room for a year of notifications. */
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export const accountLabel = (a: Pick<BankAccount, 'bank' | 'accountSuffix'>) => `${BANK_LABEL[a.bank]} ···${a.accountSuffix}`;

const identityKey = (t: Pick<Transaction, 'bank' | 'accountSuffix' | 'reference'>) => `${t.bank}:${t.accountSuffix}:${t.reference}`;

const newestFirst = <T extends { createdAt: string }>(rows: T[]) => [...rows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

export function createMonitoringApp({ store, clock, ids, notifier, hashPassword, randomPassword }: AppDeps): MonitoringApp {
  // ---------- access ----------

  const requireOfficer = (session: Session) => {
    if (session.role !== 'officer') throw new AccessDeniedError('Only monitoring officers can do that.');
  };

  const visibleCompanies = async (session: Session): Promise<Company[]> => {
    const all = await store.companies.all();
    if (session.role === 'company') return all.filter((c) => c.id === session.partyId);
    return all;
  };

  const visibleCompany = async (session: Session, companyId: string): Promise<Company> => {
    const company = (await visibleCompanies(session)).find((c) => c.id === companyId);
    if (!company) throw new NotFoundError('Company', companyId);
    return company;
  };

  const audit = async (session: Session | null, action: string, entityType: string, entityId: string, details: Record<string, unknown> = {}) => {
    const entry: AuditEntry = { id: ids.next('audit'), actorUserId: session?.userId ?? 'system', action, entityType, entityId, at: clock.now(), details };
    await store.auditLog.insert(entry);
  };

  // ---------- ledgers and views ----------

  const companyLedger = async (company: Company): Promise<CompanyLedger> => {
    const [accounts, loans] = await Promise.all([store.accounts.where({ companyId: company.id }), store.loans.where({ companyId: company.id })]);
    const withEntries = await Promise.all(
      accounts.map(async (account) => ({ account, entries: runLedger(account, await store.transactions.where({ accountId: account.id })) })),
    );
    return { company, accounts: withEntries, loans };
  };

  const toView = (t: Transaction, companies: Map<string, Company>, accounts: Map<string, BankAccount>, subjects: Map<string, string>): TransactionView => ({
    transaction: t,
    companyName: companies.get(t.companyId)?.name ?? t.companyId,
    accountLabel: accounts.get(t.accountId) ? accountLabel(accounts.get(t.accountId)!) : `${BANK_LABEL[t.bank]} ···${t.accountSuffix}`,
    emailSubject: subjects.get(t.sourceEmailId) ?? '',
    category: categorise(t.description, t.direction),
  });

  const lookups = async () => {
    const [companies, accounts] = await Promise.all([store.companies.all(), store.accounts.all()]);
    return { companies: new Map(companies.map((c) => [c.id, c])), accounts: new Map(accounts.map((a) => [a.id, a])) };
  };

  const subjectsFor = async (txns: Transaction[]): Promise<Map<string, string>> => {
    const emails = await store.emails.getMany(txns.map((t) => t.sourceEmailId));
    return new Map(emails.map((e) => [e.id, e.subject]));
  };

  const summarise = (ledger: CompanyLedger, alerts: Alert[], period?: Period): CompanySummary => {
    const positions = ledger.accounts.map(({ account, entries }) => accountPosition(account, entries));
    const flows = ledger.accounts.map(({ entries }) => flowMetrics(inPeriod(entries.map((e) => e.transaction), period?.from, period?.to))).reduce(addFlows, emptyFlows());
    const estimated = positions.reduce((n, p) => n + p.estimatedBalanceKobo, 0);
    const lastAt = positions.map((p) => p.lastTransactionAt).filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
    return {
      company: ledger.company,
      estimatedBalanceKobo: estimated,
      flows,
      openAlerts: alerts.filter((a) => a.status !== 'resolved').length,
      transactionCount: positions.reduce((n, p) => n + p.transactionCount, 0),
      lastTransactionAt: lastAt,
      mismatchCount: positions.reduce((n, p) => n + p.mismatchCount, 0),
      belowFloor: estimated < ledger.company.liquidityFloorKobo,
    };
  };

  const recentViews = async (txns: Transaction[], limit: number): Promise<TransactionView[]> => {
    const latest = orderTransactions(txns).reverse().slice(0, limit);
    const { companies, accounts } = await lookups();
    return latest.map((t) => toView(t, companies, accounts, new Map()));
  };

  // ---------- notifications ----------

  /** Everyone who should hear about a company's alert: officers, managers, and that company's own users. */
  const recipientsFor = async (companyId: string): Promise<User[]> => (await store.users.all()).filter((u) => u.role !== 'company' || u.partyId === companyId);

  const notify = async (users: User[], n: Omit<Notification, 'id' | 'userId' | 'createdAt' | 'readAt'>) => {
    for (const u of users) await store.notifications.insert({ id: ids.next('ntf'), userId: u.id, createdAt: clock.now(), readAt: null, ...n });
  };

  const notifyAlert = async (company: Company, alert: Alert) => {
    const users = await recipientsFor(company.id);
    const title = `${company.name}: ${alert.rule.replace(/_/g, ' ')}`;
    await notify(users, { kind: 'alert_raised', title, message: alert.message, href: `/alerts/${alert.id}` });
    if (notifier && alert.severity === 'high') {
      const to = users.filter((u) => u.role === 'officer').map((u) => u.email);
      if (to.length > 0) await notifier.send({ to, subject: `[Ark Sentinel] High-severity alert: ${title}`, text: `${alert.message}\n\nOpen the alert in Ark Sentinel to review it.` }).catch(() => undefined);
    }
  };

  // ---------- alert sync ----------

  const syncCompanyAlerts = async (session: Session | null, company: Company, importRunId: string | null = null): Promise<{ raised: number; autoResolved: number }> => {
    const ledger = await companyLedger(company);
    // The repayment rule needs the calendar date; it comes from the injected clock so the domain stays pure.
    const candidates = evaluateRules(ledger, effectiveSettings(company), watDate(clock.now()));
    const existing = await store.alerts.where({ companyId: company.id });
    const byFingerprint = new Map(existing.map((a) => [a.fingerprint, a]));
    let raised = 0;
    for (const c of candidates) {
      if (byFingerprint.has(c.fingerprint)) continue;
      const alert = await store.alerts.insert({ ...candidateToAlert(c), id: ids.next('alert'), createdAt: clock.now() });
      byFingerprint.set(alert.fingerprint, alert);
      await audit(session, 'alert.raised', 'alert', alert.id, { rule: alert.rule, companyId: company.id, fingerprint: alert.fingerprint, importRunId });
      await notifyAlert(company, alert);
      raised++;
    }
    // Open alerts whose trigger no longer exists (threshold raised, data corrected) close themselves with a note.
    const live = new Set(candidates.map((c) => c.fingerprint));
    let autoResolved = 0;
    for (const a of existing) {
      if (a.status === 'resolved' || live.has(a.fingerprint)) continue;
      await store.alerts.update(a.id, { status: 'resolved', resolvedAt: clock.now(), resolutionNote: 'No longer triggered after re-evaluation (threshold or data changed).' });
      await audit(session, 'alert.auto_resolved', 'alert', a.id, { rule: a.rule });
      autoResolved++;
    }
    return { raised, autoResolved };
  };

  const candidateToAlert = (c: AlertCandidate): Omit<Alert, 'id' | 'createdAt'> => ({
    companyId: c.companyId,
    accountId: c.accountId,
    rule: c.rule,
    severity: c.severity,
    status: 'open',
    message: c.message,
    data: c.data,
    transactionIds: c.transactionIds,
    fingerprint: c.fingerprint,
    resolvedAt: null,
    resolutionNote: null,
  });

  // ---------- import pipeline ----------

  const parseExport = (input: ImportInput): { format: ImportFormat; messages: EmailMessage[] } => {
    const ext = input.fileName.toLowerCase().split('.').pop();
    const format: ImportFormat | undefined = input.format ?? (ext === 'mbox' ? 'mbox' : ext === 'csv' ? 'csv' : undefined);
    if (!format) throw new ValidationError(['file: Upload a .mbox or .csv export.']);
    if (input.content.length === 0) throw new ValidationError(['file: The file is empty.']);
    if (input.content.length > MAX_IMPORT_BYTES) throw new ValidationError([`file: The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`]);
    try {
      const messages = format === 'mbox' ? parseMbox(input.content) : parseEmailCsv(input.content);
      if (messages.length === 0) throw new ValidationError(['file: No emails were found in the file.']);
      return { format, messages };
    } catch (e) {
      if (e instanceof ValidationError) throw e;
      throw new ValidationError([`file: ${e instanceof Error ? e.message : 'The file could not be read.'}`]);
    }
  };

  /** `known` is every stored email by content hash, loaded once per import so a re-upload costs one query, not one per email. */
  const storeEmail = async (runId: string, m: EmailMessage, known: Map<string, RawEmail>): Promise<RawEmail> => {
    const contentHash = await sha256Hex(`${m.messageId}\n${m.body}`);
    const same = known.get(contentHash);
    if (same) return same;
    const stored = await store.emails.insert({
      id: ids.next('email'),
      importRunId: runId,
      messageId: m.messageId,
      fromAddress: m.fromAddress,
      fromName: m.fromName,
      toAddress: m.toAddress,
      subject: m.subject,
      receivedAt: headerDateToIso(m.date) ?? clock.now(),
      contentType: m.contentType,
      body: m.body,
      bodyText: bodyToText(m.body, m.contentType),
      contentHash,
    });
    known.set(contentHash, stored);
    return stored;
  };

  const buildReport = async (run: ImportRun, alertsRaised: number): Promise<ImportReport> => {
    const [exceptions, posted, { companies, accounts }] = await Promise.all([listExceptionsFor(run.id), store.transactions.where({ importRunId: run.id }), lookups()]);
    const byAccount = new Map<string, { posted: number; inflowsKobo: number; outflowsKobo: number }>();
    for (const t of posted) {
      const cur = byAccount.get(t.accountId) ?? { posted: 0, inflowsKobo: 0, outflowsKobo: 0 };
      cur.posted++;
      if (t.direction === 'credit') cur.inflowsKobo += t.amountKobo;
      else cur.outflowsKobo += t.amountKobo;
      byAccount.set(t.accountId, cur);
    }
    const subjects = await subjectsFor(posted);
    return {
      run,
      exceptions,
      posted: orderTransactions(posted)
        .reverse()
        .map((t) => toView(t, companies, accounts, subjects)),
      postedByAccount: [...byAccount.entries()]
        .map(([accountId, sums]) => {
          const account = accounts.get(accountId)!;
          return { account, companyName: companies.get(account.companyId)?.name ?? account.companyId, ...sums };
        })
        .sort((a, b) => a.companyName.localeCompare(b.companyName)),
      alertsRaised,
    };
  };

  const listExceptionsFor = async (importRunId?: string): Promise<ExceptionView[]> => {
    const rows = importRunId ? await store.exceptions.where({ importRunId }) : await store.exceptions.all();
    const { companies, accounts } = await lookups();
    const byKey = new Map([...accounts.values()].map((a) => [`${a.bank}:${a.accountSuffix}`, a]));
    const emails = new Map((await store.emails.getMany(rows.map((e) => e.emailId))).map((e) => [e.id, e]));
    return Promise.all(
      rows.map(async (exception) => {
        const account = exception.bank && exception.accountSuffix ? byKey.get(`${exception.bank}:${exception.accountSuffix}`) : undefined;
        return { exception, email: emails.get(exception.emailId) ?? null, companyName: account ? (companies.get(account.companyId)?.name ?? null) : null };
      }),
    );
  };

  // ---------- bank statements ----------

  /**
   * Builds the full view of one stored statement: its account and company,
   * the per-line match results in file order, and the register transactions
   * the statement missed, resolved to views in posting order.
   */
  const buildStatementView = async (statement: BankStatement): Promise<StatementView> => {
    const [account, company, lines] = await Promise.all([store.accounts.get(statement.accountId), store.companies.get(statement.companyId), store.statementLines.where({ statementId: statement.id })]);
    if (!account || !company) throw new NotFoundError('Statement', statement.id);
    const missingTxns = await store.transactions.getMany(statement.missingTransactionIds);
    const [{ companies, accounts }, subjects] = await Promise.all([lookups(), subjectsFor(missingTxns)]);
    return {
      statement,
      account,
      company,
      lines: [...lines].sort((a, b) => a.line - b.line),
      missing: orderTransactions(missingTxns).map((t) => toView(t, companies, accounts, subjects)),
    };
  };

  async function importNotifications(session: Session, input: ImportInput): Promise<ImportReport> {
    requireOfficer(session);
    const { format, messages } = parseExport(input);
    const run = await store.importRuns.insert({
      id: ids.next('import'),
      fileName: input.fileName,
      format,
      actorUserId: session.userId,
      startedAt: clock.now(),
      finishedAt: null,
      status: 'completed',
      emailsRead: messages.length,
      posted: 0,
      duplicates: 0,
      setAside: 0,
      error: null,
    });

    const accounts = await store.accounts.all();
    const registry = new Map(accounts.map((a) => [`${a.bank}:${a.accountSuffix}`, a]));
    const known = new Map((await store.transactions.all()).map((t) => [identityKey(t), t]));
    const knownEmails = new Map((await store.emails.all()).map((e) => [e.contentHash, e]));
    const touched = new Set<string>();
    const counts = { posted: 0, duplicates: 0, setAside: 0 };

    const setAside = async (email: RawEmail, e: Omit<ImportException, 'id' | 'importRunId' | 'emailId' | 'status' | 'resolvedAt' | 'resolvedBy' | 'resolutionNote' | 'postedTransactionId'>) => {
      await store.exceptions.insert({ id: ids.next('exc'), importRunId: run.id, emailId: email.id, status: 'open', resolvedAt: null, resolvedBy: null, resolutionNote: null, postedTransactionId: null, ...e });
      if (e.reason === 'duplicate') counts.duplicates++;
      else counts.setAside++;
    };

    try {
      for (const message of messages) {
        const email = await storeEmail(run.id, message, knownEmails);
        const extraction = extractTransaction(message);
        if (extraction.kind === 'not_transaction') {
          await setAside(email, { reason: 'not_a_transaction', message: extraction.message, bank: null, accountSuffix: null, reference: null, duplicateOfTransactionId: null, candidate: null });
          continue;
        }
        if (extraction.kind === 'rejected') {
          const { reason, message: why, bank, accountSuffix, reference } = extraction;
          await setAside(email, { reason, message: why, bank, accountSuffix, reference, duplicateOfTransactionId: null, candidate: { ...(bank ? { bank } : {}), ...(accountSuffix ? { accountSuffix } : {}), ...(reference ? { reference } : {}) } });
          continue;
        }
        const c = extraction.candidate;
        const account = registry.get(`${c.bank}:${c.accountSuffix}`);
        if (!account) {
          await setAside(email, {
            reason: 'unknown_account',
            message: `${BANK_LABEL[c.bank]} account ending ${c.accountSuffix} is not in the registry; nothing was posted.`,
            bank: c.bank,
            accountSuffix: c.accountSuffix,
            reference: c.reference,
            duplicateOfTransactionId: null,
            candidate: c,
          });
          continue;
        }
        const parsed = transactionCandidateSchema.safeParse(c);
        if (!parsed.success) {
          await setAside(email, { reason: 'unparseable', message: issueMessages(parsed.error).join('; '), bank: c.bank, accountSuffix: c.accountSuffix, reference: c.reference, duplicateOfTransactionId: null, candidate: c });
          continue;
        }
        const key = identityKey(c);
        const seen = known.get(key);
        if (seen) {
          const sameContent = seen.amountKobo === c.amountKobo && seen.direction === c.direction && seen.occurredAt === c.occurredAt;
          await setAside(email, {
            reason: 'duplicate',
            message: sameContent
              ? `Reference ${c.reference} was already posted from an earlier notification; this copy was not posted again.`
              : `Reference ${c.reference} was already posted with different details (amount or time); this copy was not posted. Review both emails.`,
            bank: c.bank,
            accountSuffix: c.accountSuffix,
            reference: c.reference,
            duplicateOfTransactionId: seen.id,
            candidate: c,
          });
          continue;
        }
        const transaction = await store.transactions.insert({
          id: ids.next('txn'),
          companyId: account.companyId,
          accountId: account.id,
          ...parsed.data,
          sourceEmailId: email.id,
          importRunId: run.id,
          postedAt: clock.now(),
        });
        known.set(key, transaction);
        touched.add(account.companyId);
        counts.posted++;
      }
    } catch (e) {
      const failed = await store.importRuns.update(run.id, { ...counts, status: 'failed', finishedAt: clock.now(), error: e instanceof Error ? e.message : String(e) });
      await audit(session, 'import.failed', 'import_run', run.id, { fileName: input.fileName, error: failed.error });
      throw e;
    }

    const finished = await store.importRuns.update(run.id, { ...counts, status: 'completed', finishedAt: clock.now() });
    await audit(session, 'import.completed', 'import_run', run.id, { fileName: input.fileName, format, emailsRead: messages.length, ...counts });
    await notify((await store.users.all()).filter((u) => u.role === 'officer'), {
      kind: 'import_completed',
      title: `Import of ${input.fileName} completed`,
      message: `${counts.posted} posted, ${counts.duplicates} duplicates, ${counts.setAside} set aside.`,
      href: `/imports/${run.id}`,
    });

    let alertsRaised = 0;
    for (const companyId of touched) {
      const company = await store.companies.get(companyId);
      if (company) alertsRaised += (await syncCompanyAlerts(session, company, run.id)).raised;
    }
    return buildReport(finished, alertsRaised);
  }

  // ---------- public API ----------

  return {
    importNotifications,

    async listImportRuns(session) {
      requireOfficer(session);
      return (await store.importRuns.all()).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    },

    async getImportRun(session, id) {
      requireOfficer(session);
      const run = await store.importRuns.get(id);
      if (!run) throw new NotFoundError('Import', id);
      const raised = (await store.auditLog.where({ action: 'alert.raised' })).filter((e) => e.details.importRunId === run.id).length;
      return buildReport(run, raised);
    },

    async listExceptions(session, importRunId) {
      requireOfficer(session);
      return listExceptionsFor(importRunId);
    },

    async postException(session, exceptionId, input) {
      requireOfficer(session);
      const exception = await store.exceptions.get(exceptionId);
      if (!exception) throw new NotFoundError('Exception', exceptionId);
      if (exception.status !== 'open') throw new InvalidTransitionError(`This email was already ${exception.status}.`);
      if (exception.reason === 'duplicate') throw new InvalidTransitionError('Duplicates are informational; the original transaction is already posted.');
      const parsed = transactionCandidateSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const c = parsed.data;
      const [account] = await store.accounts.where({ bank: c.bank, accountSuffix: c.accountSuffix });
      if (!account) throw new ValidationError([`accountSuffix: ${BANK_LABEL[c.bank]} account ending ${c.accountSuffix} is not in the registry. Add it to the company first, then post.`]);
      const clash = (await store.transactions.all()).find((t) => identityKey(t) === identityKey(c));
      if (clash) throw new ValidationError([`reference: ${c.reference} is already posted on this account (${clash.id}). Dismiss this email as a duplicate instead.`]);
      const transaction = await store.transactions.insert({
        id: ids.next('txn'),
        companyId: account.companyId,
        accountId: account.id,
        ...c,
        sourceEmailId: exception.emailId,
        importRunId: exception.importRunId,
        postedAt: clock.now(),
      });
      await store.exceptions.update(exception.id, { status: 'posted', postedTransactionId: transaction.id, resolvedAt: clock.now(), resolvedBy: session.userId, resolutionNote: null });
      await audit(session, 'exception.posted', 'exception', exception.id, { reason: exception.reason, transactionId: transaction.id, reference: c.reference, amountKobo: c.amountKobo, direction: c.direction, companyId: account.companyId, importRunId: exception.importRunId });
      const company = await store.companies.get(account.companyId);
      if (company) await syncCompanyAlerts(session, company, exception.importRunId);
      return transaction;
    },

    async dismissException(session, exceptionId, note) {
      requireOfficer(session);
      const exception = await store.exceptions.get(exceptionId);
      if (!exception) throw new NotFoundError('Exception', exceptionId);
      if (exception.status !== 'open') throw new InvalidTransitionError(`This email was already ${exception.status}.`);
      const parsed = exceptionDismissSchema.safeParse({ note });
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const updated = await store.exceptions.update(exception.id, { status: 'dismissed', resolvedAt: clock.now(), resolvedBy: session.userId, resolutionNote: parsed.data.note });
      await audit(session, 'exception.dismissed', 'exception', exception.id, { reason: exception.reason, reference: exception.reference, note: parsed.data.note, importRunId: exception.importRunId });
      return updated;
    },

    async getEmail(session, id) {
      const email = await store.emails.get(id);
      if (!email) throw new NotFoundError('Email', id);
      if (session.role !== 'officer') {
        // Managers and company users may only open emails behind transactions they can see.
        const txns = await store.transactions.where({ sourceEmailId: id });
        const visible = new Set((await visibleCompanies(session)).map((c) => c.id));
        if (!txns.some((t) => visible.has(t.companyId))) throw new NotFoundError('Email', id);
      }
      return email;
    },

    async portfolio(session, period) {
      const companies = await visibleCompanies(session);
      const ledgers = await Promise.all(companies.map(companyLedger));
      const alerts = (await Promise.all(companies.map((c) => store.alerts.where({ companyId: c.id })))).flat();
      const summaries = ledgers.map((l) => summarise(l, alerts.filter((a) => a.companyId === l.company.id), period));
      const allTxns = ledgers.flatMap((l) => l.accounts.flatMap((a) => a.entries.map((e) => e.transaction)));
      const series = mergeDailySeries(ledgers.flatMap((l) => l.accounts.map(({ account, entries }) => dailySeries(account.openingBalanceKobo, account.openingDate, entries, period?.to))));
      return {
        companies: summaries.sort((a, b) => a.company.name.localeCompare(b.company.name)),
        estimatedBalanceKobo: summaries.reduce((n, s) => n + s.estimatedBalanceKobo, 0),
        flows: summaries.map((s) => s.flows).reduce(addFlows, emptyFlows()),
        openAlerts: alerts.filter((a) => a.status !== 'resolved').length,
        transactionCount: allTxns.length,
        series: period?.from ? series.filter((p) => p.date >= period.from!) : series,
        recent: await recentViews(allTxns, 10),
        alerts: newestFirst(alerts.filter((a) => a.status !== 'resolved')),
      };
    },

    async listCompanies(session, period) {
      const companies = await visibleCompanies(session);
      const out = await Promise.all(
        companies.map(async (company) => summarise(await companyLedger(company), await store.alerts.where({ companyId: company.id }), period)),
      );
      return out.sort((a, b) => a.company.name.localeCompare(b.company.name));
    },

    async getCompany(session, companyId, period) {
      const company = await visibleCompany(session, companyId);
      const ledger = await companyLedger(company);
      const alerts = await store.alerts.where({ companyId });
      const summary = summarise(ledger, alerts, period);
      const txns = ledger.accounts.flatMap((a) => a.entries.map((e) => e.transaction));
      const series = mergeDailySeries(ledger.accounts.map(({ account, entries }) => dailySeries(account.openingBalanceKobo, account.openingDate, entries, period?.to)));
      // The schedule is judged against the clock's date, the same asOf the repayment rule uses.
      const asOf = watDate(clock.now());
      const loans = ledger.loans ?? [];
      return {
        ...summary,
        loans: loans.map((loan) => ({ loan, schedule: loanSchedule(loan, txns, asOf, loans) })),
        accounts: ledger.accounts.map(({ account, entries }) => ({
          account,
          position: accountPosition(account, entries),
          flows: flowMetrics(inPeriod(entries.map((e) => e.transaction), period?.from, period?.to)),
        })),
        series: period?.from ? series.filter((p) => p.date >= period.from!) : series,
        recent: await recentViews(txns, 10),
        alerts: newestFirst(alerts),
      };
    },

    async updateThresholds(session, companyId, input) {
      requireOfficer(session);
      const company = await visibleCompany(session, companyId);
      const parsed = thresholdSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const updated = await store.companies.update(companyId, parsed.data as ThresholdInput);
      await audit(session, 'company.thresholds_updated', 'company', companyId, {
        before: { liquidityFloorKobo: company.liquidityFloorKobo, largeTransferThresholdKobo: company.largeTransferThresholdKobo },
        after: parsed.data,
      });
      await syncCompanyAlerts(session, updated);
      return updated;
    },

    async listTransactions(session, filter = {}) {
      const visible = new Set((await visibleCompanies(session)).map((c) => c.id));
      if (filter.companyId && !visible.has(filter.companyId)) return [];
      let rows = filter.accountId
        ? await store.transactions.where({ accountId: filter.accountId })
        : filter.companyId
          ? await store.transactions.where({ companyId: filter.companyId })
          : await store.transactions.all();
      rows = rows.filter((t) => visible.has(t.companyId));
      if (filter.direction) rows = rows.filter((t) => t.direction === filter.direction);
      rows = inPeriod(rows, filter.from, filter.to);
      if (filter.q) {
        const needle = filter.q.trim().toLowerCase();
        rows = rows.filter((t) => `${t.reference} ${t.description} ${t.counterparty ?? ''}`.toLowerCase().includes(needle));
      }
      if (filter.category) rows = rows.filter((t) => categorise(t.description, t.direction) === filter.category);
      const [{ companies, accounts }, subjects] = await Promise.all([lookups(), subjectsFor(rows)]);
      return orderTransactions(rows)
        .reverse()
        .map((t) => toView(t, companies, accounts, subjects));
    },

    async getTransaction(session, id) {
      const transaction = await store.transactions.get(id);
      if (!transaction) throw new NotFoundError('Transaction', id);
      const company = await visibleCompany(session, transaction.companyId).catch(() => {
        throw new NotFoundError('Transaction', id);
      });
      const [account, email, importRun] = await Promise.all([store.accounts.get(transaction.accountId), store.emails.get(transaction.sourceEmailId), store.importRuns.get(transaction.importRunId)]);
      if (!account || !email) throw new NotFoundError('Transaction', id);
      const entries = runLedger(account, await store.transactions.where({ accountId: account.id }));
      const entry = entries.find((e: LedgerEntry) => e.transaction.id === id);
      return { transaction, company, account, email, importRun, balanceAfterKobo: entry?.balanceAfterKobo ?? account.openingBalanceKobo, mismatch: entry?.mismatch ?? false };
    },

    async importStatement(session, input) {
      requireOfficer(session);
      if (!input.fileName.toLowerCase().endsWith('.csv')) throw new ValidationError(['file: Upload a .csv bank statement.']);
      if (input.content.length === 0) throw new ValidationError(['file: The file is empty.']);
      if (input.content.length > MAX_IMPORT_BYTES) throw new ValidationError([`file: The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`]);
      const account = await store.accounts.get(input.accountId);
      if (!account) throw new NotFoundError('Account', input.accountId);
      const contentHash = await sha256Hex(input.content);
      // Duplicate policy: the same file bytes for the same account are rejected, because a stored
      // statement is audit evidence and replacing it would orphan its audit entry. A corrected file
      // (different bytes) creates a new statement. The unique index statements_account_hash_uq backs
      // this check under concurrent uploads; a lost race surfaces as the insert's constraint error.
      const [dup] = await store.statements.where({ accountId: account.id, contentHash });
      if (dup) throw new ValidationError([`file: This exact file was already reconciled for this account as statement ${dup.id}; open that statement instead.`]);
      const { lines, issues } = parseStatementCsv(input.content);
      if (lines.length === 0) throw new ValidationError(issues.length ? issues.map((i) => `file: ${i}`) : ['file: No statement lines were found.']);
      const entries = runLedger(account, await store.transactions.where({ accountId: account.id }));
      const result = reconcileStatement(lines, entries, account.openingBalanceKobo);
      // One insert per row through the Table port, like the email loop: a statement is a few
      // hundred lines at most. The line rows go in first and the statements row last, so a crash
      // mid-loop leaves only orphan lines (never read: every line query goes through a statement
      // id) and re-uploading the same file still passes the duplicate check above.
      const statementId = ids.next('stm');
      const matchedByLine = new Map(result.matched.map((m) => [m.line.line, m]));
      const mismatchedByLine = new Map(result.mismatched.map((m) => [m.line.line, m]));
      for (const line of lines) {
        const hit = matchedByLine.get(line.line);
        const miss = mismatchedByLine.get(line.line);
        await store.statementLines.insert({
          id: ids.next('stl'),
          statementId,
          line: line.line,
          date: line.date,
          description: line.description,
          reference: line.reference,
          direction: line.direction,
          amountKobo: line.amountKobo,
          balanceKobo: line.balanceKobo,
          status: hit ? 'matched' : miss ? 'mismatched' : 'statement_only',
          matchedTransactionId: hit?.transactionId ?? miss?.transactionId ?? null,
          ledgerAmountKobo: miss?.ledgerKobo ?? null,
          ledgerDirection: miss?.ledgerDirection ?? null,
        });
      }
      const statement = await store.statements.insert({
        id: statementId,
        accountId: account.id,
        companyId: account.companyId,
        fileName: input.fileName,
        contentHash,
        uploadedBy: session.userId,
        createdAt: clock.now(),
        periodFrom: result.periodFrom,
        periodTo: result.periodTo,
        linesRead: lines.length,
        matched: result.matched.length,
        mismatched: result.mismatched.length,
        statementOnly: result.statementOnly.length,
        ledgerOnly: result.ledgerOnly.length,
        issues,
        missingTransactionIds: result.ledgerOnly.map((t) => t.id),
        statementOpeningKobo: result.statementOpeningKobo,
        statementClosingKobo: result.statementClosingKobo,
        ledgerOpeningKobo: result.ledgerOpeningKobo,
        ledgerClosingKobo: result.ledgerClosingKobo,
        differenceKobo: result.differenceKobo,
      });
      // Reconciliation posts nothing to the register, so no alert sync and no notifications here.
      await audit(session, 'statement.imported', 'statement', statement.id, {
        accountId: account.id,
        companyId: account.companyId,
        fileName: input.fileName,
        linesRead: statement.linesRead,
        matched: statement.matched,
        mismatched: statement.mismatched,
        statementOnly: statement.statementOnly,
        ledgerOnly: statement.ledgerOnly,
        differenceKobo: statement.differenceKobo,
      });
      return buildStatementView(statement);
    },

    async listStatements(session, filter = {}) {
      // Same policy as listReports: officers and managers read every statement; company
      // users are excluded because a statement is the officer's working evidence.
      if (session.role === 'company') return [];
      const rows = filter.accountId
        ? await store.statements.where({ accountId: filter.accountId })
        : filter.companyId
          ? await store.statements.where({ companyId: filter.companyId })
          : await store.statements.all();
      const { companies, accounts } = await lookups();
      return newestFirst(rows).flatMap((statement) => {
        const account = accounts.get(statement.accountId);
        return account ? [{ statement, account, companyName: companies.get(statement.companyId)?.name ?? statement.companyId }] : [];
      });
    },

    async getStatement(session, id) {
      if (session.role === 'company') throw new NotFoundError('Statement', id);
      const statement = await store.statements.get(id);
      if (!statement) throw new NotFoundError('Statement', id);
      return buildStatementView(statement);
    },

    async listAlerts(session, filter = {}) {
      const companies = await visibleCompanies(session);
      const wanted = filter.companyId ? companies.filter((c) => c.id === filter.companyId) : companies;
      let rows = (await Promise.all(wanted.map((c) => store.alerts.where({ companyId: c.id })))).flat();
      if (filter.status) rows = rows.filter((a) => a.status === filter.status);
      if (filter.rule) rows = rows.filter((a) => a.rule === filter.rule);
      return newestFirst(rows);
    },

    async getAlert(session, id) {
      const alert = await store.alerts.get(id);
      if (!alert) throw new NotFoundError('Alert', id);
      const company = await visibleCompany(session, alert.companyId).catch(() => {
        throw new NotFoundError('Alert', id);
      });
      const [observations, txns, { companies, accounts }] = await Promise.all([
        store.observations.where({ alertId: id }),
        Promise.all(alert.transactionIds.map((tid) => store.transactions.get(tid))),
        lookups(),
      ]);
      const present = txns.filter((t): t is Transaction => Boolean(t));
      const subjects = await subjectsFor(present);
      return {
        alert,
        company,
        observations: observations.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
        transactions: orderTransactions(present).map((t) => toView(t, companies, accounts, subjects)),
      };
    },

    async acknowledgeAlert(session, id) {
      requireOfficer(session);
      const alert = await store.alerts.get(id);
      if (!alert) throw new NotFoundError('Alert', id);
      if (alert.status !== 'open') throw new InvalidTransitionError(`Only an open alert can be acknowledged (this one is ${alert.status}).`);
      const updated = await store.alerts.update(id, { status: 'acknowledged' });
      await audit(session, 'alert.acknowledged', 'alert', id, { rule: alert.rule });
      return updated;
    },

    async resolveAlert(session, id, note) {
      requireOfficer(session);
      const alert = await store.alerts.get(id);
      if (!alert) throw new NotFoundError('Alert', id);
      if (alert.status === 'resolved') throw new InvalidTransitionError('This alert is already resolved.');
      const parsed = observationSchema.safeParse({ text: note });
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error).map((m) => m.replace(/^text:/, 'note:')));
      const updated = await store.alerts.update(id, { status: 'resolved', resolvedAt: clock.now(), resolutionNote: parsed.data.text });
      await store.observations.insert({ id: ids.next('obs'), alertId: id, authorUserId: session.userId, text: `Resolved: ${parsed.data.text}`, createdAt: clock.now() });
      await audit(session, 'alert.resolved', 'alert', id, { rule: alert.rule, note: parsed.data.text });
      return updated;
    },

    async reopenAlert(session, id) {
      requireOfficer(session);
      const alert = await store.alerts.get(id);
      if (!alert) throw new NotFoundError('Alert', id);
      if (alert.status !== 'resolved') throw new InvalidTransitionError('Only a resolved alert can be reopened.');
      const updated = await store.alerts.update(id, { status: 'open', resolvedAt: null, resolutionNote: null });
      await audit(session, 'alert.reopened', 'alert', id, { rule: alert.rule });
      return updated;
    },

    async addObservation(session, alertId, text) {
      requireOfficer(session);
      const alert = await store.alerts.get(alertId);
      if (!alert) throw new NotFoundError('Alert', alertId);
      const parsed = observationSchema.safeParse({ text });
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const observation: AlertObservation = { id: ids.next('obs'), alertId, authorUserId: session.userId, text: parsed.data.text, createdAt: clock.now() };
      await store.observations.insert(observation);
      await audit(session, 'alert.observation_added', 'alert', alertId, { observationId: observation.id });
      return observation;
    },

    async runRiskCheck(session) {
      requireOfficer(session);
      const companies = await visibleCompanies(session);
      const result: RiskCheckResult = { raised: 0, autoResolved: 0, companies: companies.length };
      for (const company of companies) {
        const r = await syncCompanyAlerts(session, company);
        result.raised += r.raised;
        result.autoResolved += r.autoResolved;
      }
      await audit(session, 'risk_check.completed', 'portfolio', 'all', { ...result });
      return result;
    },

    async listAuditLog(session, filter = {}) {
      requireOfficer(session);
      const f = typeof filter === 'number' ? { limit: filter } : filter;
      let rows = (await store.auditLog.all()).sort((a, b) => (a.at < b.at ? 1 : -1));
      if (f.action) rows = rows.filter((e) => e.action === f.action || e.action.startsWith(`${f.action}.`));
      if (f.actorUserId) rows = rows.filter((e) => e.actorUserId === f.actorUserId);
      if (f.from) rows = rows.filter((e) => e.at >= `${f.from}T00:00:00`);
      if (f.to) rows = rows.filter((e) => e.at <= `${f.to}T23:59:59.999Z`);
      if (f.q) {
        const needle = f.q.toLowerCase();
        rows = rows.filter((e) => `${e.action} ${e.entityType} ${e.entityId} ${JSON.stringify(e.details)}`.toLowerCase().includes(needle));
      }
      return rows.slice(0, f.limit ?? 200);
    },

    async createCompany(session, input) {
      requireOfficer(session);
      const parsed = companySchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const company = await store.companies.insert({ id: ids.next('co'), ...parsed.data });
      await audit(session, 'company.created', 'company', company.id, { name: company.name });
      return company;
    },

    async updateCompany(session, companyId, input) {
      requireOfficer(session);
      const before = await visibleCompany(session, companyId);
      const parsed = companySchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const updated = await store.companies.update(companyId, parsed.data);
      await audit(session, 'company.updated', 'company', companyId, {
        before: { name: before.name, sector: before.sector, liquidityFloorKobo: before.liquidityFloorKobo, largeTransferThresholdKobo: before.largeTransferThresholdKobo, ruleSettings: before.ruleSettings },
        after: parsed.data,
      });
      await syncCompanyAlerts(session, updated);
      return updated;
    },

    async addAccount(session, input) {
      requireOfficer(session);
      await visibleCompany(session, input.companyId);
      const parsed = accountSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const clash = (await store.accounts.all()).find((a) => a.bank === parsed.data.bank && a.accountSuffix === parsed.data.accountSuffix);
      if (clash) throw new ValidationError([`accountSuffix: ${BANK_LABEL[parsed.data.bank]} account ending ${parsed.data.accountSuffix} is already registered.`]);
      const account = await store.accounts.insert({ id: ids.next('acct'), ...parsed.data });
      await audit(session, 'account.created', 'account', account.id, { companyId: account.companyId, bank: account.bank, accountSuffix: account.accountSuffix });
      return account;
    },

    async listLoans(session) {
      const companies = await visibleCompanies(session);
      const out: LoanPortfolioItem[] = [];
      for (const company of companies) {
        const loans = await store.loans.where({ companyId: company.id });
        if (loans.length === 0) continue;
        const txns = (await Promise.all((await store.accounts.where({ companyId: company.id })).map((a) => store.transactions.where({ accountId: a.id })))).flat();
        const asOf = watDate(clock.now());
        for (const loan of loans) out.push({ loan, schedule: loanSchedule(loan, txns, asOf, loans), companyName: company.name });
      }
      return out;
    },

    async addLoan(session, input) {
      requireOfficer(session);
      const company = await visibleCompany(session, input.companyId);
      const parsed = loanSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      if (parsed.data.instalmentKobo > parsed.data.principalKobo) throw new ValidationError(['instalmentKobo: An instalment cannot exceed the principal.']);
      const loan = await store.loans.insert({ id: ids.next('loan'), ...parsed.data, createdAt: clock.now() });
      await audit(session, 'loan.created', 'loan', loan.id, { companyId: loan.companyId, lender: loan.lender, reference: loan.reference, instalmentKobo: loan.instalmentKobo, frequency: loan.frequency, firstDueDate: loan.firstDueDate, instalments: loan.instalments });
      await syncCompanyAlerts(session, company);
      return loan;
    },

    async listUsers(session) {
      requireOfficer(session);
      return (await store.users.all()).sort((a, b) => a.name.localeCompare(b.name));
    },

    async inviteUser(session, input) {
      requireOfficer(session);
      if (!hashPassword || !randomPassword) throw new AppError('Invitations are not configured on this deployment.', 'not_configured');
      const parsed = inviteSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(issueMessages(parsed.error));
      const email = parsed.data.email.toLowerCase();
      if ((await store.users.where({ email })).length > 0) throw new ValidationError(['email: A user with this email already exists.']);
      if (parsed.data.role === 'company' && !parsed.data.partyId) throw new ValidationError(['partyId: Choose the company this user belongs to.']);
      if (parsed.data.partyId && !(await store.companies.get(parsed.data.partyId))) throw new ValidationError(['partyId: Unknown company.']);
      const temporaryPassword = randomPassword();
      const user = await store.users.insert({ id: ids.next('u'), email, name: parsed.data.name, role: parsed.data.role, partyId: parsed.data.role === 'company' ? parsed.data.partyId : null });
      await store.credentials.insert({ id: user.id, passwordHash: await hashPassword(temporaryPassword) });
      await audit(session, 'user.invited', 'user', user.id, { email, role: user.role, partyId: user.partyId });
      return { user, temporaryPassword };
    },

    async listCounterparties(session, period) {
      const visible = await visibleCompanies(session);
      const names = new Map(visible.map((c) => [c.id, c.name]));
      const rows = inPeriod((await store.transactions.all()).filter((t) => names.has(t.companyId)), period?.from, period?.to);
      const totalOut = rows.filter((t) => t.direction === 'debit').reduce((n, t) => n + t.amountKobo, 0);
      const map = new Map<string, CounterpartySummary>();
      for (const t of rows) {
        const label = (t.counterparty ?? t.description).trim() || '(no description)';
        const key = label.toLowerCase();
        const cur = map.get(key) ?? { name: label, category: categorise(t.description, t.direction), companies: [], inflowsKobo: 0, outflowsKobo: 0, credits: 0, debits: 0, outflowShare: 0, firstSeenAt: t.occurredAt, lastSeenAt: t.occurredAt, transactionIds: [] };
        if (t.direction === 'credit') {
          cur.inflowsKobo += t.amountKobo;
          cur.credits++;
        } else {
          cur.outflowsKobo += t.amountKobo;
          cur.debits++;
        }
        const company = names.get(t.companyId)!;
        if (!cur.companies.includes(company)) cur.companies.push(company);
        if (t.occurredAt < cur.firstSeenAt) cur.firstSeenAt = t.occurredAt;
        if (t.occurredAt > cur.lastSeenAt) cur.lastSeenAt = t.occurredAt;
        cur.transactionIds.push(t.id);
        map.set(key, cur);
      }
      return [...map.values()]
        .map((c) => ({ ...c, outflowShare: totalOut === 0 ? 0 : c.outflowsKobo / totalOut }))
        .sort((a, b) => b.outflowsKobo + b.inflowsKobo - (a.outflowsKobo + a.inflowsKobo));
    },

    async listNotifications(session, unreadOnly = false) {
      const rows = await store.notifications.where({ userId: session.userId });
      return newestFirst(unreadOnly ? rows.filter((n) => n.readAt === null) : rows);
    },

    async markNotificationsRead(session, idsToMark) {
      const rows = (await store.notifications.where({ userId: session.userId })).filter((n) => n.readAt === null && (!idsToMark || idsToMark.includes(n.id)));
      for (const n of rows) await store.notifications.update(n.id, { readAt: clock.now() });
      return rows.length;
    },

    async recordInsight(session, insight) {
      if (insight.companyId) await visibleCompany(session, insight.companyId);
      const row = await store.insights.insert({ ...insight, id: ids.next('ins'), createdAt: clock.now(), createdBy: session.userId });
      await audit(session, 'insight.generated', 'insight', row.id, { kind: row.kind, companyId: row.companyId, alertId: row.alertId, model: row.model, dropped: row.droppedCount });
      return row;
    },

    async listInsights(session, filter = {}) {
      const visible = new Set((await visibleCompanies(session)).map((c) => c.id));
      let rows = filter.alertId ? await store.insights.where({ alertId: filter.alertId }) : filter.companyId ? await store.insights.where({ companyId: filter.companyId }) : await store.insights.all();
      rows = rows.filter((i) => i.companyId === null || visible.has(i.companyId));
      if (filter.kind) rows = rows.filter((i) => i.kind === filter.kind);
      if (session.role === 'company') rows = rows.filter((i) => i.companyId !== null);
      return newestFirst(rows).slice(0, filter.limit ?? 50);
    },

    async createReport(session, input) {
      requireOfficer(session);
      const report = await store.reports.insert({ id: ids.next('rpt'), ...input, createdAt: clock.now(), createdBy: session.userId });
      await audit(session, 'report.created', 'report', report.id, { title: report.title, periodFrom: report.periodFrom, periodTo: report.periodTo, model: report.model });
      await notify((await store.users.all()).filter((u) => u.role !== 'company'), { kind: 'report_ready', title: report.title, message: 'A new portfolio monitoring report is ready.', href: `/reports/${report.id}` });
      return report;
    },

    async listReports(session) {
      if (session.role === 'company') return [];
      return newestFirst(await store.reports.all());
    },

    async getReport(session, id) {
      if (session.role === 'company') throw new NotFoundError('Report', id);
      const report = await store.reports.get(id);
      if (!report) throw new NotFoundError('Report', id);
      return report;
    },
  };
}
