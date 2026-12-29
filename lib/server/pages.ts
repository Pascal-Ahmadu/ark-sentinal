/**
 * Shared page loaders: every portal renders the same views over the same
 * app calls, differing only in the role it requires and the paths it links.
 * A page is then one line: `return dashboardPage('manager', props)`.
 */

import 'server-only';
import { notFound } from 'next/navigation';
import { alertPack, companyPack, portfolioPack } from '@/lib/ai/context';
import { AccessDeniedError, NotFoundError } from '@/lib/app/contract';
import { accountLabel } from '@/lib/app/monitoring-app';
import { readRegisterQuery } from '@/components/portal/TransactionsRegister';
import { forecastBalance } from '@/lib/domain/forecast';
import { runLedger } from '@/lib/domain/ledger';
import type { Insight, Role } from '@/lib/domain/types';
import { first, periodFrom, type Search } from '@/lib/utils/search-params';
import { getServices } from './context';
import { portalPaths } from './portal';
import { requireSession } from './session';

export async function portal(role: Role) {
  const session = await requireSession(role);
  const services = await getServices();
  return { session, paths: portalPaths(role), ...services };
}

/** Turns the app layer's "not found / not allowed" into the neutral 404 so a viewer never learns whether a record exists. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof AccessDeniedError) notFound();
    throw e;
  }
}

/** The most recent insight of a kind, plus whether the figures it rested on have changed since. */
function latest(insights: Insight[], kind: Insight['kind'], currentHash: string): { insight: Insight | null; stale: boolean } {
  const insight = insights.find((i) => i.kind === kind) ?? null;
  return { insight, stale: insight !== null && insight.snapshotHash !== currentHash };
}

export async function loadDashboard(role: Role, searchParams: Promise<Search>) {
  const { session, paths, app, store, intelligence } = await portal(role);
  const period = periodFrom(await searchParams);
  const [summary, user, companies, insights, counterparties] = await Promise.all([app.portfolio(session, period), store.users.get(session.userId), store.companies.all(), app.listInsights(session, { kind: 'portfolio_briefing', limit: 1 }), app.listCounterparties(session, period)]);
  const txns = new Map<string, Awaited<ReturnType<typeof app.listTransactions>>>();
  for (const c of summary.companies) txns.set(c.company.id, await app.listTransactions(session, { companyId: c.company.id, ...period }));
  const pack = await portfolioPack(summary, txns, counterparties);
  return { session, paths, period, summary, user, companiesById: new Map(companies.map((c) => [c.id, c])), briefing: latest(insights, 'portfolio_briefing', pack.hash), aiConfigured: intelligence.configured };
}

export async function loadCompany(role: Role, companyId: string, searchParams: Promise<Search>) {
  const { session, paths, app, intelligence } = await portal(role);
  const period = periodFrom(await searchParams);
  const view = await orNotFound(app.getCompany(session, companyId, period));
  const [transactions, insights] = await Promise.all([app.listTransactions(session, { companyId }), app.listInsights(session, { companyId, kind: 'company_summary', limit: 1 })]);
  const forecast = forecastBalance(view.series, view.company.liquidityFloorKobo);
  const pack = await companyPack(view, transactions, forecast);
  return { session, paths, period, view, forecast, insight: latest(insights, 'company_summary', pack.hash), aiConfigured: intelligence.configured };
}

export async function loadRegister(role: Role, searchParams: Promise<Search>) {
  const { session, paths, app, store } = await portal(role);
  const sp = await searchParams;
  const query = readRegisterQuery(sp);
  const locked = role === 'company' && session.partyId ? session.partyId : undefined;
  const effective = { ...query, companyId: locked ?? query.companyId };
  const [views, companies, accounts] = await Promise.all([
    app.listTransactions(session, { companyId: effective.companyId || undefined, accountId: effective.accountId || undefined, direction: effective.direction || undefined, category: effective.category || undefined, from: effective.from, to: effective.to, q: effective.q || undefined }),
    app.listCompanies(session),
    store.accounts.all(),
  ]);
  const visible = new Set(companies.map((c) => c.company.id));
  return { session, paths, sp, query: effective, views, companies, accounts: accounts.filter((a) => visible.has(a.companyId)), lockedCompany: locked ? { id: locked, name: companies[0]?.company.name ?? '' } : undefined };
}

export async function loadTransaction(role: Role, id: string) {
  const { session, paths, app } = await portal(role);
  const detail = await orNotFound(app.getTransaction(session, id));
  return { session, paths, detail };
}

export async function loadAlerts(role: Role, searchParams: Promise<Search>) {
  const { session, paths, app, store } = await portal(role);
  const [sp, alerts, companies] = await Promise.all([searchParams, app.listAlerts(session), store.companies.all()]);
  const visible = new Set(alerts.map((a) => a.companyId));
  const mine = role === 'company' ? companies.filter((c) => c.id === session.partyId) : companies;
  return { session, paths, sp, alerts, companies: mine.filter((c) => role !== 'company' || visible.has(c.id) || c.id === session.partyId) };
}

export async function loadAlert(role: Role, id: string) {
  const { session, paths, app, store, intelligence } = await portal(role);
  const view = await orNotFound(app.getAlert(session, id));
  const authorIds = [...new Set(view.observations.map((o) => o.authorUserId))];
  const authors = new Map((await Promise.all(authorIds.map((uid) => store.users.get(uid)))).filter((u) => u !== null).map((u) => [u.id, u]));
  // Balance after each evidence transaction, from the account's full ledger.
  const balances = new Map<string, number>();
  const accountIds = [...new Set(view.transactions.map((t) => t.transaction.accountId))];
  for (const accountId of accountIds) {
    const account = await store.accounts.get(accountId);
    if (!account) continue;
    for (const e of runLedger(account, await store.transactions.where({ accountId }))) balances.set(e.transaction.id, e.balanceAfterKobo);
  }
  const [companyView, insights] = await Promise.all([app.getCompany(session, view.company.id), app.listInsights(session, { alertId: id, kind: 'alert_explanation', limit: 1 })]);
  const pack = await alertPack(view, balances, companyView);
  return { session, paths, view, authors, balances, explanation: latest(insights, 'alert_explanation', pack.hash), aiConfigured: intelligence.configured };
}

export async function userNames(store: Awaited<ReturnType<typeof getServices>>['store']): Promise<Map<string, string>> {
  return new Map((await store.users.all()).map((u) => [u.id, u.name]));
}

export async function loadLoans(role: Role, searchParams: Promise<Search>) {
  const { session, paths, app } = await portal(role);
  const sp = await searchParams;
  return { session, paths, sp, items: await app.listLoans(session) };
}

export async function loadStatements(role: Role, searchParams: Promise<Search>) {
  const { session, paths, app, store } = await portal(role);
  const sp = await searchParams;
  const filter = { accountId: first(sp.accountId) || undefined, companyId: first(sp.companyId) || undefined };
  const [items, users, accounts, companies] = await Promise.all([app.listStatements(session, filter), userNames(store), store.accounts.all(), store.companies.all()]);
  const names = new Map(companies.map((c) => [c.id, c.name]));
  // The label of an active ?companyId= / ?accountId= filter, so the view can show it as a removable chip.
  const filterAccount = filter.accountId ? accounts.find((a) => a.id === filter.accountId) : undefined;
  const filterLabel = filterAccount
    ? `${accountLabel(filterAccount)} · ${names.get(filterAccount.companyId) ?? filterAccount.companyId}`
    : filter.accountId
      ? filter.accountId
      : filter.companyId
        ? (names.get(filter.companyId) ?? filter.companyId)
        : undefined;
  return { session, paths, sp, items, users, filterLabel, accounts: accounts.map((account) => ({ account, companyName: names.get(account.companyId) ?? account.companyId })) };
}

export async function loadStatement(role: Role, id: string) {
  const { session, paths, app, store } = await portal(role);
  const [view, users] = await Promise.all([orNotFound(app.getStatement(session, id)), userNames(store)]);
  return { session, paths, view, users };
}
