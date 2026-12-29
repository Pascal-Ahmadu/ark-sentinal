/**
 * The company / account registry from data/README.txt and the demo accounts.
 * These are configured test inputs: the brief says they are never to be
 * inferred. Amounts are naira here and converted to kobo when seeded.
 */

import type { BankAccount, Company, LoanFacility, Role } from '@/lib/domain/types';

export interface RegistryCompany {
  company: Company;
  accounts: BankAccount[];
}

const naira = (n: number) => n * 100;

export const OPENING_DATE = '2026-12-21';

export const REGISTRY: RegistryCompany[] = [
  {
    company: {
      id: 'co-alpha',
      name: 'Alpha Commodities',
      sector: 'Commodities trading',
      liquidityFloorKobo: naira(2_000_000),
      largeTransferThresholdKobo: naira(5_000_000),
      ruleSettings: null,
    },
    accounts: [{ id: 'acct-alpha-a-1234', companyId: 'co-alpha', bank: 'bank_a', accountSuffix: '1234', openingBalanceKobo: naira(8_000_000), openingDate: OPENING_DATE }],
  },
  {
    company: {
      id: 'co-horizon',
      name: 'Horizon Trading',
      sector: 'Wholesale distribution',
      liquidityFloorKobo: naira(5_000_000),
      largeTransferThresholdKobo: naira(10_000_000),
      ruleSettings: null,
    },
    accounts: [{ id: 'acct-horizon-b-5678', companyId: 'co-horizon', bank: 'bank_b', accountSuffix: '5678', openingBalanceKobo: naira(15_000_000), openingDate: OPENING_DATE }],
  },
];

/**
 * Synthetic loan facilities so repayment monitoring has something to show.
 * The dataset carries no repayment narrations: Alpha's first instalment is
 * due after the data ends (upcoming); Horizon's fell on 21 Dec with two grace
 * days and nothing was paid, so it shows as missed from 24 Dec onwards.
 */
export const LOANS: LoanFacility[] = [
  { id: 'loan-alpha-wc', companyId: 'co-alpha', lender: 'Ark Capital', reference: 'ARKWC-ALPHA', principalKobo: naira(18_000_000), instalmentKobo: naira(1_500_000), frequency: 'monthly', firstDueDate: '2027-01-15', instalments: 12, graceDays: 5, createdAt: '2026-12-21T00:00:00.000Z' },
  { id: 'loan-horizon-tf', companyId: 'co-horizon', lender: 'Ark Capital', reference: 'ARKTF-HZN', principalKobo: naira(24_000_000), instalmentKobo: naira(2_000_000), frequency: 'monthly', firstDueDate: '2026-12-21', instalments: 12, graceDays: 2, createdAt: '2026-12-21T00:00:00.000Z' },
];

export interface DemoUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  partyId: string | null;
  password: string;
}

/** Dedicated test credentials for the reviewers. Synthetic; listed in the README. */
export const DEMO_USERS: DemoUser[] = [
  { id: 'u-officer', email: 'officer@arkcapital.test', name: 'Amara Okafor', role: 'officer', partyId: null, password: 'Officer!2026' },
  { id: 'u-portfolio', email: 'portfolio@arkcapital.test', name: 'Tunde Bello', role: 'manager', partyId: null, password: 'Portfolio!2026' },
  { id: 'u-alpha', email: 'finance@alphacommodities.test', name: 'Ngozi Eze', role: 'company', partyId: 'co-alpha', password: 'Alpha!2026' },
  { id: 'u-horizon', email: 'finance@horizontrading.test', name: 'Ibrahim Musa', role: 'company', partyId: 'co-horizon', password: 'Horizon!2026' },
];
