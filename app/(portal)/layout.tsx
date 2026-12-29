import Link from 'next/link';
import { Suspense } from 'react';
import { Logo, LogoMark, PRODUCT_NAME } from '@/components/ui/logo';
import { logoutAction } from '@/app/(auth)/login/actions';
import { AlertPopup } from '@/components/portal/AlertPopup';
import { PortalFooter } from '@/components/portal/PortalFooter';
import { requireSession, ROLE_LABEL } from '@/lib/server/session';
import { getServices } from '@/lib/server/context';
import type { Role } from '@/lib/domain/types';
import { HeaderActions } from './_components/HeaderActions';
import { MobileMenu } from './_components/MobileMenu';
import { PortalNav, type NavItem } from './_components/PortalNav';
import { UserMenu } from './_components/UserMenu';

const NAV: Record<Role, NavItem[]> = {
  officer: [
    { href: '/officer', label: 'Dashboard', exact: true },
    {
      href: '/officer/companies',
      label: 'Portfolio',
      children: [
        { href: '/officer/companies', label: 'Companies' },
        { href: '/officer/loans', label: 'Loans' },
        { href: '/officer/counterparties', label: 'Counterparties' },
      ],
    },
    {
      href: '/officer/transactions',
      label: 'Transactions',
      children: [
        { href: '/officer/transactions', label: 'Register' },
        { href: '/officer/ask', label: 'Ask the register' },
      ],
    },
    {
      href: '/officer/imports',
      label: 'Data',
      children: [
        { href: '/officer/imports', label: 'Imports' },
        { href: '/officer/statements', label: 'Statements' },
      ],
    },
    {
      href: '/officer/alerts',
      label: 'Monitoring',
      children: [
        { href: '/officer/alerts', label: 'Alerts' },
        { href: '/officer/reports', label: 'Reports' },
        { href: '/officer/audit', label: 'Audit log' },
      ],
    },
  ],
  manager: [
    { href: '/manager', label: 'Portfolio', exact: true },
    {
      href: '/manager/companies',
      label: 'Companies',
      children: [
        { href: '/manager/companies', label: 'Companies' },
        { href: '/manager/loans', label: 'Loans' },
        { href: '/manager/counterparties', label: 'Counterparties' },
      ],
    },
    {
      href: '/manager/transactions',
      label: 'Transactions',
      children: [
        { href: '/manager/transactions', label: 'Register' },
        { href: '/manager/ask', label: 'Ask the register' },
      ],
    },
    {
      href: '/manager/alerts',
      label: 'Monitoring',
      children: [
        { href: '/manager/alerts', label: 'Alerts' },
        { href: '/manager/reports', label: 'Reports' },
        { href: '/manager/statements', label: 'Statements' },
      ],
    },
  ],
  company: [
    { href: '/company', label: 'Overview', exact: true },
    { href: '/company/transactions', label: 'Transactions' },
    { href: '/company/alerts', label: 'Alerts' },
    { href: '/company/ask', label: 'Ask the register' },
  ],
};

/**
 * Portal shell: brand bar with logo, tab navigation, header actions (search,
 * settings, the notifications bell) and the account menu; a drawer on phones;
 * a fixed footer. The session is read here only for display; every page
 * re-checks it with requireSession(role) next to its data.
 */
export default async function PortalLayout({ children }: LayoutProps<'/'>) {
  const session = await requireSession();
  const { store, app } = await getServices();
  const [user, unread] = await Promise.all([store.users.get(session.userId), app.listNotifications(session, true)]);
  const home = NAV[session.role][0].href;
  const notifications = unread.slice(0, 8).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    subject: n.kind === 'alert_raised' ? 'Alert' : n.kind === 'import_completed' ? 'Import' : 'Report',
    severity: (n.kind === 'alert_raised' ? 'high' : 'low') as 'high' | 'low',
    status: 'open' as const,
    at: n.createdAt,
    href: `${home}${n.href}`,
  }));
  const popupAlerts = unread.filter((n) => n.kind === 'alert_raised').map((n) => ({ id: n.id, title: n.title, message: n.message, href: `${home}${n.href}`, at: n.createdAt }));
  const items = NAV[session.role];
  const name = user?.name ?? session.userId;
  const roleLabel = ROLE_LABEL[session.role];

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-30 bg-brand-700 text-white">
        <div className="mx-auto hidden h-[114px] w-full max-w-[1280px] items-center justify-between gap-4 px-8 lg:flex">
          <div className="flex h-full min-w-0 items-stretch gap-6">
            <Link href={home} aria-label={`${PRODUCT_NAME} home`} className="flex items-center">
              <Logo tone="light" height={52} />
            </Link>
            <Suspense fallback={null}>
              <PortalNav items={items} />
            </Suspense>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <HeaderActions searchPath={`${home}/transactions`} settingsPath="/settings" alertsPath={`${home}/notifications`} openAlerts={unread.length} notifications={notifications} />
            <UserMenu name={name} email={user?.email ?? ''} roleLabel={roleLabel} logout={logoutAction} />
          </div>
        </div>

        <div className="flex h-[84px] items-center justify-between py-3 pl-4 pr-2 shadow-sm lg:hidden">
          <Link href={home} aria-label={`${PRODUCT_NAME} home`} className="flex items-center">
            <LogoMark tone="light" size={42} />
          </Link>
          <MobileMenu items={items} name={name} email={user?.email ?? ''} roleLabel={roleLabel} searchPath={`${home}/transactions`} settingsPath="/settings" alertsPath={`${home}/notifications`} openAlerts={unread.length} logout={logoutAction} />
        </div>
        <div className="hidden h-px bg-brand-600 lg:block" aria-hidden />
      </header>
      <main className="flex w-full flex-1 flex-col gap-8 pb-24 pt-8 lg:pb-32 lg:pt-12">{children}</main>
      <AlertPopup initial={popupAlerts} />
      <PortalFooter home={home} auditHref={session.role === 'officer' ? `${home}/audit` : undefined} />
    </div>
  );
}
