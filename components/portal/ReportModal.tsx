'use client';

import { DocumentPlusIcon } from '@heroicons/react/24/outline';
import { createReportAction } from '@/app/(portal)/officer/intelligence-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { InputField } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Toggle } from '@/components/ui/toggle';
import { useActionModal } from '@/components/ui/use-action-modal';

/** Generate a portfolio monitoring report for a period, optionally with the AI briefing. Lands on the report when done. */
export function ReportModal({ aiConfigured }: { aiConfigured: boolean }) {
  const modal = useActionModal(createReportAction);
  return (
    <>
      <button type="button" onClick={modal.show} className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded bg-brand-600 px-3 text-sm font-bold leading-5 text-[#FDFDFD] hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100">
        <DocumentPlusIcon className="h-4 w-4" aria-hidden />
        New report
      </button>
      <ActionFeedback state={modal.state} pending={modal.pending} />
      <Modal
        open={modal.visible}
        onClose={modal.hide}
        icon={DocumentPlusIcon}
        title="Generate a monitoring report"
        description="Positions, flows, open alerts and counterparty concentration for the period, computed from the ledger. Leave the dates empty for all activity."
        width={560}
        actions={
          <>
            <Button type="button" variant="secondary" size="md" onClick={modal.hide} disabled={modal.pending}>
              Cancel
            </Button>
            <Button type="submit" form="report-form" size="md" disabled={modal.pending} aria-busy={modal.pending}>
              {modal.pending ? 'Generating…' : 'Generate report'}
            </Button>
          </>
        }
      >
        <form id="report-form" action={modal.formAction} className="flex flex-col gap-4">
          <InputField id="rp-title" name="title" label="Title" placeholder="Portfolio monitoring report" defaultValue={modal.values?.title ?? ''} />
          <div className="grid grid-cols-2 gap-4">
            <InputField id="rp-from" name="from" type="date" label="From" defaultValue={modal.values?.from ?? ''} />
            <InputField id="rp-to" name="to" type="date" label="To" defaultValue={modal.values?.to ?? ''} />
          </div>
          <Toggle name="briefing" label={aiConfigured ? 'Include the AI briefing' : 'Include the rule-based briefing'} description="Companies ranked by risk with cited observations, appended as its own section." defaultChecked />
          {modal.message ? <p className="text-sm text-error-600">{modal.message}</p> : null}
          {modal.pending ? <p className="text-sm text-[#7C7C7C]">Computing the figures and writing the briefing. This can take up to a minute with a model.</p> : null}
        </form>
      </Modal>
    </>
  );
}
