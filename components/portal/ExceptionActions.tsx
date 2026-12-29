'use client';

import { ArchiveBoxXMarkIcon, PaperAirplaneIcon } from '@heroicons/react/24/outline';
import { dismissExceptionAction, postExceptionAction } from '@/app/(portal)/officer/actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { InputField } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SelectField } from '@/components/ui/select';
import { TextareaField } from '@/components/ui/textarea';
import { useActionModal } from '@/components/ui/use-action-modal';
import type { ImportException } from '@/lib/domain/types';
import { fieldError } from '@/lib/utils/form-errors';
import { isoToWatLocal } from '@/lib/utils/wat';

const BTN = 'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded px-2.5 text-sm leading-5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100';
const PRIMARY = `${BTN} bg-brand-600 font-bold text-[#FDFDFD] hover:bg-brand-700`;
const SECONDARY = `${BTN} bg-[#F1F1F1] font-normal text-[#292929] hover:bg-[#E5E5E5]`;

/**
 * The two ways out of a set-aside email: correct the fields and post it, or
 * close it with a reason. The email's own text sits above the form so the
 * officer corrects from what the bank wrote, not from memory.
 */
export function ExceptionActions({ exception, emailText }: { exception: ImportException; emailText: string }) {
  const post = useActionModal(postExceptionAction);
  const dismiss = useActionModal(dismissExceptionAction);
  const c = exception.candidate ?? {};
  const pv = (name: string, fallback: string) => post.values?.[name] ?? fallback;
  const perr = (name: string, alias?: string) => fieldError(post.state, post.pending, name, alias);
  const guessDirection = c.direction ?? (/credit|received|inflow/i.test(emailText.slice(0, 400)) ? 'credit' : 'debit');

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={post.show} className={PRIMARY}>
        <PaperAirplaneIcon className="h-4 w-4" aria-hidden />
        Post
      </button>
      <button type="button" onClick={dismiss.show} className={SECONDARY}>
        <ArchiveBoxXMarkIcon className="h-4 w-4" aria-hidden />
        Dismiss
      </button>

      <ActionFeedback state={post.state} pending={post.pending} successTitle="Transaction posted" />
      <Modal open={post.visible} onClose={post.hide} icon={PaperAirplaneIcon} title="Correct and post" description="Fill in what the bank's email states. The row posts to the register with this email as its source, and the company's alerts are re-evaluated." width={640} actions={<Actions modal={post} formId={`post-${exception.id}`} label="Post transaction" busy="Posting…" />}>
        <form id={`post-${exception.id}`} action={post.formAction} className="flex flex-col gap-4">
          <input type="hidden" name="exceptionId" value={exception.id} />
          <details className="rounded-lg border border-[#DCDCDC] bg-[#F6F6F6]">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-[#292929]">What the bank wrote</summary>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap border-t border-[#DCDCDC] px-3 py-2 font-mono text-xs leading-5 text-[#525252]">{emailText || '(empty body)'}</pre>
          </details>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField id={`x-bank-${exception.id}`} name="bank" label="Bank" defaultValue={pv('bank', c.bank ?? 'bank_a')} options={[{ value: 'bank_a', label: 'Bank A' }, { value: 'bank_b', label: 'Bank B' }]} />
            <InputField id={`x-suffix-${exception.id}`} name="accountSuffix" label="Account suffix" placeholder="e.g. 1234" defaultValue={pv('accountSuffix', c.accountSuffix ?? '')} error={perr('accountSuffix')} hint="Must already be in the registry." required />
            <InputField id={`x-ref-${exception.id}`} name="reference" label="Reference" defaultValue={pv('reference', c.reference ?? exception.reference ?? '')} error={perr('reference')} required />
            <SelectField id={`x-dir-${exception.id}`} name="direction" label="Type" defaultValue={pv('direction', guessDirection)} options={[{ value: 'credit', label: 'Credit (money in)' }, { value: 'debit', label: 'Debit (money out)' }]} />
            <InputField id={`x-amount-${exception.id}`} name="amount" type="number" min={0.01} step={0.01} addon="₦" label="Amount" defaultValue={pv('amount', c.amountKobo ? String(c.amountKobo / 100) : '')} error={perr('amount', 'amountKobo')} required />
            <InputField id={`x-at-${exception.id}`} name="occurredAt" type="datetime-local" label="Date and time (WAT)" defaultValue={pv('occurredAt', c.occurredAt ? isoToWatLocal(c.occurredAt) : '')} error={perr('occurredAt')} required />
            <InputField id={`x-desc-${exception.id}`} name="description" label="Description" defaultValue={pv('description', c.description ?? '')} error={perr('description')} className="sm:col-span-2" />
            <InputField id={`x-cp-${exception.id}`} name="counterparty" label="Counterparty" defaultValue={pv('counterparty', c.counterparty ?? '')} error={perr('counterparty')} hint="Leave empty if the narration names none." />
            <InputField id={`x-bal-${exception.id}`} name="reportedBalance" type="number" step={0.01} addon="₦" label="Balance the bank stated" defaultValue={pv('reportedBalance', c.reportedBalanceKobo != null ? String(c.reportedBalanceKobo / 100) : '')} error={perr('reportedBalance', 'reportedBalanceKobo')} hint="Optional. Never used for the estimate." />
          </div>
          {post.message ? <p className="text-sm text-error-600">{post.message}</p> : null}
        </form>
      </Modal>

      <ActionFeedback state={dismiss.state} pending={dismiss.pending} successTitle="Email dismissed" />
      <Modal open={dismiss.visible} onClose={dismiss.hide} icon={ArchiveBoxXMarkIcon} iconTone="danger" title="Dismiss without posting" description="Nothing is posted. The reason is kept with the email and in the audit log." width={560} actions={<Actions modal={dismiss} formId={`dismiss-${exception.id}`} label="Dismiss email" busy="Saving…" />}>
        <form id={`dismiss-${exception.id}`} action={dismiss.formAction} className="flex flex-col gap-4">
          <input type="hidden" name="exceptionId" value={exception.id} />
          <TextareaField id={`x-note-${exception.id}`} name="note" label="Reason" rows={3} placeholder="e.g. Bank confirmed the transfer failed; nothing left the account." defaultValue={dismiss.values?.note ?? ''} error={fieldError(dismiss.state, dismiss.pending, 'note')} required />
          {dismiss.message ? <p className="text-sm text-error-600">{dismiss.message}</p> : null}
        </form>
      </Modal>
    </span>
  );
}

function Actions({ modal, formId, label, busy }: { modal: ReturnType<typeof useActionModal>; formId: string; label: string; busy: string }) {
  return (
    <>
      <Button type="button" variant="secondary" size="md" onClick={modal.hide} disabled={modal.pending}>
        Cancel
      </Button>
      <Button type="submit" form={formId} size="md" disabled={modal.pending} aria-busy={modal.pending}>
        {modal.pending ? busy : label}
      </Button>
    </>
  );
}
