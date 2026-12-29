/**
 * Deterministic business-activity categorisation from the bank's narration.
 * Keyword rules, in priority order; the first match wins. Transparent and
 * reproducible, which matters more here than a model's guess.
 */

import type { Direction, TransactionCategory } from './types';

const RULES: { category: TransactionCategory; direction?: Direction; pattern: RegExp }[] = [
  // First so a repayment narration beats 'services' and 'bank_fees'. Deterministic keyword
  // trade-off: any debit narration carrying these words is categorised as a loan repayment.
  // Debits only: an inbound disbursement ('Loan drawdown from Ark Capital') is not a repayment.
  { category: 'loan_repayment', direction: 'debit', pattern: /\b(loan|repayment|repaid|repay)\b/i },
  { category: 'export_proceeds', direction: 'credit', pattern: /\bexport\b/i },
  { category: 'sales_receipts', direction: 'credit', pattern: /\b(sales?|receipts?|proceeds|retail settlement|trade settlement)\b/i },
  { category: 'customer_payment', direction: 'credit', pattern: /\b(customer|buyer|distributor|trading|merchants?|ltd|limited|plc|settlement)\b/i },
  { category: 'bank_fees', pattern: /\b(bank|operational|charges?|fees?)\b/i },
  { category: 'fuel_energy', pattern: /\b(fuel|diesel|petrol|energy|power|generator)\b/i },
  { category: 'logistics', pattern: /\b(haulage|logistics|transport|freight|delivery|loading|shipping|courier)\b/i },
  { category: 'rent_utilities', pattern: /\b(rent|utilit(y|ies)|warehouse (rent|charges|settlement)|electricity|water)\b/i },
  { category: 'inventory', pattern: /\b(inventory|stock|purchase|purchasing|bulk|seed|packaging|restock)\b/i },
  { category: 'services', pattern: /\b(services?|contractor|maintenance|inspection|depot|consult)\b/i },
  { category: 'supplier_payment', pattern: /\b(suppliers?|vendors?|supply)\b/i },
];

export function categorise(description: string, direction: Direction): TransactionCategory {
  for (const r of RULES) {
    if (r.direction && r.direction !== direction) continue;
    if (r.pattern.test(description)) return r.category;
  }
  return direction === 'credit' ? 'customer_payment' : 'other';
}

export const CATEGORY_LABEL: Record<TransactionCategory, string> = {
  sales_receipts: 'Sales receipts',
  customer_payment: 'Customer payments',
  export_proceeds: 'Export proceeds',
  supplier_payment: 'Supplier payments',
  inventory: 'Inventory and stock',
  logistics: 'Logistics and haulage',
  fuel_energy: 'Fuel and energy',
  bank_fees: 'Bank fees and charges',
  rent_utilities: 'Rent and utilities',
  services: 'Services and contractors',
  loan_repayment: 'Loan repayments',
  other: 'Other',
};

export const CATEGORIES = Object.keys(CATEGORY_LABEL) as TransactionCategory[];
