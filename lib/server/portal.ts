/**
 * Every portal has the same pages under its own prefix (/officer, /manager,
 * /company). Components take these paths instead of hard-coding a role, so
 * one set of views serves all three.
 */

import type { Role } from '@/lib/domain/types';
import { HOME_BY_ROLE } from './session';

export interface PortalPaths {
  role: Role;
  home: string;
  homeLabel: string;
  companies: string;
  company: (id: string) => string;
  transactions: string;
  transaction: (id: string) => string;
  alerts: string;
  alert: (id: string) => string;
  imports: string;
  importRun: (id: string) => string;
  statements: string;
  loans: string;
  statement: (id: string) => string;
  audit: string;
}

export function portalPaths(role: Role): PortalPaths {
  const home = HOME_BY_ROLE[role];
  return {
    role,
    home,
    homeLabel: role === 'officer' ? 'Dashboard' : role === 'manager' ? 'Portfolio' : 'Overview',
    companies: `${home}/companies`,
    // A company user has exactly one company: its profile is the portal home.
    company: (id) => (role === 'company' ? home : `${home}/companies/${id}`),
    transactions: `${home}/transactions`,
    transaction: (id) => `${home}/transactions/${id}`,
    alerts: `${home}/alerts`,
    alert: (id) => `${home}/alerts/${id}`,
    imports: `${home}/imports`,
    importRun: (id) => `${home}/imports/${id}`,
    // Every role gets the path strings (like imports); only officer and manager get the pages.
    statements: `${home}/statements`,
    // Company users see their own facilities on the overview; officers and managers get the portfolio list.
    loans: role === 'company' ? `${home}#loans` : `${home}/loans`,
    statement: (id) => `${home}/statements/${id}`,
    audit: `${home}/audit`,
  };
}
