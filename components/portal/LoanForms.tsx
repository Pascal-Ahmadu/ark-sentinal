'use client';

import { BanknotesIcon } from '@heroicons/react/24/outline';
import { addLoanAction } from '@/app/(portal)/officer/intelligence-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { InputField } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SelectField } from '@/components/ui/select';
import { useActionModal } from '@/components/ui/use-action-modal';
import { fieldError } from '@/lib/utils/form-errors';

const SECONDARY = 'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded bg-[#F1F1F1] px-3 text-sm leading-5 text-[#292929] hover:bg-[#E5E5E5] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100';

/** Registers a loan facility so its instalments are checked against the register after every import and nightly. */
export function AddLoanModal({ companyId }: { companyId: string }) {
  const modal = useActionModal(addLoanAction);
  const v = (name: string, fallback: string) => modal.values?.[name] ?? fallback;
  const err = (name: string, alias?: string) => fieldError(modal.state, modal.pending, name, alias);
  return (
    <>
      <button type="button" onClick={modal.show} className={SECONDARY}>
        <BanknotesIcon className="h-4 w-4" aria-hidden />
        Add facility
      </button>
      <ActionFeedback state={modal.state} pending={modal.pending} successTitle="Facility added" />
      <Modal open={modal.visible} onClose={modal.hide} icon={BanknotesIcon} title="Add loan facility" description="A repayment is recognised when a debit's narration or counterparty carries the lender reference or name, or reads as a loan repayment. Part payments count toward the instalment. The rules run again as soon as the facility is saved." width={640} actions={
        <>
          <Button type="button" variant="secondary" size="md" onClick={modal.hide} disabled={modal.pending}>
            Cancel
          </Button>
          <Button type="submit" form="loan-form" size="md" disabled={modal.pending} aria-busy={modal.pending}>
            {modal.pending ? 'Saving…' : 'Add facility'}
          </Button>
        </>
      }>
        <form id="loan-form" action={modal.formAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <input type="hidden" name="companyId" value={companyId} />
          <InputField id="l-lender" name="lender" label="Lender" defaultValue={v('lender', 'Ark Capital')} error={err('lender')} required />
          <InputField id="l-ref" name="reference" label="Narration reference" placeholder="e.g. ARKWC-ALPHA" defaultValue={v('reference', '')} error={err('reference')} hint="What the bank prints on a repayment." required />
          <InputField id="l-principal" name="principal" type="number" min={1} step={1} addon="₦" label="Principal" defaultValue={v('principal', '')} error={err('principal', 'principalKobo')} required />
          <InputField id="l-instalment" name="instalment" type="number" min={1} step={1} addon="₦" label="Instalment" defaultValue={v('instalment', '')} error={err('instalment', 'instalmentKobo')} required />
          <SelectField id="l-frequency" name="frequency" label="Frequency" defaultValue={v('frequency', 'monthly')} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: 'Quarterly' }]} />
          <InputField id="l-first" name="firstDueDate" type="date" label="First instalment due" defaultValue={v('firstDueDate', '')} error={err('firstDueDate')} required />
          <InputField id="l-count" name="instalments" type="number" min={1} max={360} step={1} label="Number of instalments" defaultValue={v('instalments', '12')} error={err('instalments')} required />
          <InputField id="l-grace" name="graceDays" type="number" min={0} max={60} step={1} label="Grace days" defaultValue={v('graceDays', '3')} error={err('graceDays')} hint="Days after the due date before it counts as missed." required />
          {modal.message ? <p className="text-sm text-error-600 sm:col-span-2">{modal.message}</p> : null}
        </form>
      </Modal>
    </>
  );
}
