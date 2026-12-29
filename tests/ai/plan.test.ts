import { describe, expect, it } from 'vitest';
import { heuristicPlan } from '@/lib/ai/service';

const companies = [{ id: 'co-alpha', name: 'Alpha Commodities' }, { id: 'co-horizon', name: 'Horizon Trading' }];

describe('heuristicPlan (no model configured)', () => {
  it('reads company, direction, category, references and intent from the question', () => {
    expect(heuristicPlan('Largest debits for Alpha Commodities', companies)).toMatchObject({ company_id: 'co-alpha', direction: 'debit', intent: 'largest', search: null });
    expect(heuristicPlan('How much did Horizon receive from Global Trading Ltd?', companies)).toMatchObject({ company_id: 'co-horizon', direction: 'credit', intent: 'sum' });
    expect(heuristicPlan('Total outflows on fuel and logistics', companies)).toMatchObject({ direction: 'debit', categories: expect.arrayContaining(['fuel_energy', 'logistics']), intent: 'sum' });
    expect(heuristicPlan('diesel payments this month', companies)).toMatchObject({ direction: 'debit', categories: ['fuel_energy'] });
    expect(heuristicPlan('what happened with TXN034', companies)).toMatchObject({ search: 'TXN034' });
  });
});
