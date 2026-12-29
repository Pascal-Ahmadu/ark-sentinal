'use client';

import { BuildingOffice2Icon, CreditCardIcon, PencilSquareIcon, PlusIcon } from '@heroicons/react/24/outline';
import { addAccountAction, createCompanyAction, updateCompanyAction } from '@/app/(portal)/officer/intelligence-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { InputField } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SelectField } from '@/components/ui/select';
import { useActionModal } from '@/components/ui/use-action-modal';
import type { Company } from '@/lib/domain/types';
import { DEFAULT_RULE_SETTINGS } from '@/lib/domain/types';
import { fieldError } from '@/lib/utils/form-errors';

const BTN = 'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded px-3 text-sm leading-5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100';
const PRIMARY = `${BTN} bg-brand-600 font-bold text-[#FDFDFD] hover:bg-brand-700`;
const SECONDARY = `${BTN} bg-[#F1F1F1] font-normal text-[#292929] hover:bg-[#E5E5E5]`;

type ModalState = ReturnType<typeof useActionModal>;

function CompanyFields({ modal, company }: { modal: ModalState; company: Company | null }) {
  const v = (name: string, fallback: string) => modal.values?.[name] ?? fallback;
  const rs = { ...DEFAULT_RULE_SETTINGS, ...(company?.ruleSettings ?? {}) };
  const err = (name: string, alias?: string) => fieldError(modal.state, modal.pending, name, alias);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <InputField id="c-name" name="name" label="Company name" defaultValue={v('name', company?.name ?? '')} error={err('name')} required />
        <InputField id="c-sector" name="sector" label="Sector" defaultValue={v('sector', company?.sector ?? '')} error={err('sector')} required />
        <InputField id="c-floor" name="liquidityFloor" type="number" min={0} step={1} addon="₦" label="Minimum liquidity" defaultValue={v('liquidityFloor', company ? String(company.liquidityFloorKobo / 100) : '')} error={err('liquidityFloor', 'liquidityFloorKobo')} hint="Low-liquidity alert below this estimated balance." />
        <InputField id="c-large" name="largeTransferThreshold" type="number" min={1} step={1} addon="₦" label="Large outgoing transfer" defaultValue={v('largeTransferThreshold', company ? String(company.largeTransferThresholdKobo / 100) : '')} error={err('largeTransferThreshold', 'largeTransferThresholdKobo')} hint="Alert on any single debit strictly above this." />
      </div>
      <details className="rounded-lg border border-[#DCDCDC] p-3">
        <summary className="cursor-pointer text-sm font-medium text-[#292929]">Rule settings (advanced)</summary>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <InputField id="r-neg" name="negativeCashFlowDays" type="number" min={2} max={30} step={1} label="Negative cash flow: days" defaultValue={v('negativeCashFlowDays', String(rs.negativeCashFlowDays))} error={err('negativeCashFlowDays', 'ruleSettings.negativeCashFlowDays')} />
          <InputField id="r-share" name="concentrationShare" type="number" min={5} max={100} step={1} addon="%" label="Concentration: share" defaultValue={v('concentrationShare', String(Math.round(rs.concentrationShare * 100)))} error={err('concentrationShare', 'ruleSettings.concentrationShare')} />
          <InputField id="r-min" name="concentrationMinDebits" type="number" min={1} max={100} step={1} label="Concentration: min payments" defaultValue={v('concentrationMinDebits', String(rs.concentrationMinDebits))} error={err('concentrationMinDebits', 'ruleSettings.concentrationMinDebits')} />
          <InputField id="r-win" name="windowDays" type="number" min={1} max={30} step={1} label="Window: days" defaultValue={v('windowDays', String(rs.windowDays))} error={err('windowDays', 'ruleSettings.windowDays')} />
          <InputField id="r-drop" name="inflowDropShare" type="number" min={5} max={100} step={1} addon="%" label="Inflow drop: share" defaultValue={v('inflowDropShare', String(Math.round(rs.inflowDropShare * 100)))} error={err('inflowDropShare', 'ruleSettings.inflowDropShare')} />
          <InputField id="r-spike" name="outflowSpikeMultiplier" type="number" min={1.1} max={20} step={0.1} addon="×" label="Outflow spike: multiplier" defaultValue={v('outflowSpikeMultiplier', String(rs.outflowSpikeMultiplier))} error={err('outflowSpikeMultiplier', 'ruleSettings.outflowSpikeMultiplier')} />
          <InputField id="r-freq" name="frequencyZ" type="number" min={0.5} max={10} step={0.1} addon="σ" label="Frequency: z-score" defaultValue={v('frequencyZ', String(rs.frequencyZ))} error={err('frequencyZ', 'ruleSettings.frequencyZ')} />
          <InputField id="r-dev" name="deviationZ" type="number" min={0.5} max={10} step={0.1} addon="σ" label="Deviation: z-score" defaultValue={v('deviationZ', String(rs.deviationZ))} error={err('deviationZ', 'ruleSettings.deviationZ')} />
          <InputField id="r-samples" name="deviationMinSamples" type="number" min={3} max={500} step={1} label="Deviation: min samples" defaultValue={v('deviationMinSamples', String(rs.deviationMinSamples))} error={err('deviationMinSamples', 'ruleSettings.deviationMinSamples')} />
        </div>
      </details>
      {modal.message ? <p className="text-sm text-error-600">{modal.message}</p> : null}
    </div>
  );
}

/** Edit an existing company's name, sector, thresholds and rule settings. Saving re-evaluates its alerts. */
export function EditCompanyModal({ company }: { company: Company }) {
  const modal = useActionModal(updateCompanyAction);
  return (
    <>
      <button type="button" onClick={modal.show} className={SECONDARY}>
        <PencilSquareIcon className="h-4 w-4" aria-hidden />
        Edit company
      </button>
      <ActionFeedback state={modal.state} pending={modal.pending} successTitle="Company saved" />
      <Modal open={modal.visible} onClose={modal.hide} icon={BuildingOffice2Icon} title={`Edit ${company.name}`} description="Thresholds and rule settings apply to this company only. Saving re-runs the rules." width={640} actions={<FormActions modal={modal} formId="company-form" label="Save company" />}>
        <form id="company-form" action={modal.formAction}>
          <input type="hidden" name="companyId" value={company.id} />
          <CompanyFields modal={modal} company={company} />
        </form>
      </Modal>
    </>
  );
}

/** Register a new portfolio company. */
export function NewCompanyModal() {
  const modal = useActionModal(createCompanyAction);
  return (
    <>
      <button type="button" onClick={modal.show} className={PRIMARY}>
        <PlusIcon className="h-4 w-4" aria-hidden />
        New company
      </button>
      <ActionFeedback state={modal.state} pending={modal.pending} />
      <Modal open={modal.visible} onClose={modal.hide} icon={BuildingOffice2Icon} title="New portfolio company" description="Add the company, then its bank accounts; notifications for those accounts post from the next import." width={640} actions={<FormActions modal={modal} formId="new-company-form" label="Create company" />}>
        <form id="new-company-form" action={modal.formAction}>
          <CompanyFields modal={modal} company={null} />
        </form>
      </Modal>
    </>
  );
}

/** Add a bank account (bank + masked suffix + opening balance) to a company. */
export function AddAccountModal({ companyId }: { companyId: string }) {
  const modal = useActionModal(addAccountAction);
  const err = (name: string, alias?: string) => fieldError(modal.state, modal.pending, name, alias);
  return (
    <>
      <button type="button" onClick={modal.show} className={SECONDARY}>
        <CreditCardIcon className="h-4 w-4" aria-hidden />
        Add account
      </button>
      <ActionFeedback state={modal.state} pending={modal.pending} successTitle="Account added" />
      <Modal open={modal.visible} onClose={modal.hide} icon={CreditCardIcon} title="Add bank account" description="Only the masked suffix the bank prints is stored. The opening balance is a supplied assumption as of the opening date." width={560} actions={<FormActions modal={modal} formId="account-form" label="Add account" />}>
        <form id="account-form" action={modal.formAction} className="flex flex-col gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <SelectField id="a-bank" name="bank" label="Bank" defaultValue={modal.values?.bank ?? 'bank_a'} options={[{ value: 'bank_a', label: 'Bank A' }, { value: 'bank_b', label: 'Bank B' }]} />
          <InputField id="a-suffix" name="accountSuffix" label="Account suffix" placeholder="e.g. 1234" defaultValue={modal.values?.accountSuffix ?? ''} error={err('accountSuffix')} required />
          <InputField id="a-opening" name="openingBalance" type="number" step={1} addon="₦" label="Opening balance" defaultValue={modal.values?.openingBalance ?? ''} error={err('openingBalance', 'openingBalanceKobo')} required />
          <InputField id="a-date" name="openingDate" type="date" label="Opening date" defaultValue={modal.values?.openingDate ?? ''} error={err('openingDate')} required />
          {modal.message ? <p className="text-sm text-error-600">{modal.message}</p> : null}
        </form>
      </Modal>
    </>
  );
}

function FormActions({ modal, formId, label }: { modal: ModalState; formId: string; label: string }) {
  return (
    <>
      <Button type="button" variant="secondary" size="md" onClick={modal.hide} disabled={modal.pending}>
        Cancel
      </Button>
      <Button type="submit" form={formId} size="md" disabled={modal.pending} aria-busy={modal.pending}>
        {modal.pending ? 'Saving…' : label}
      </Button>
    </>
  );
}
