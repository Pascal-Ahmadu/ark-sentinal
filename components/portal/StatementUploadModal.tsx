'use client';

import { useState } from 'react';
import { ArrowUpTrayIcon } from '@heroicons/react/20/solid';
import { ScaleIcon } from '@heroicons/react/24/outline';
import { importStatementAction } from '@/app/(portal)/officer/actions';
import { Button } from '@/components/ui/button';
import { FileDropzone } from '@/components/ui/file-dropzone';
import { Modal } from '@/components/ui/modal';
import { SelectField } from '@/components/ui/select';
import { useActionModal } from '@/components/ui/use-action-modal';
import { fieldError } from '@/lib/utils/form-errors';

/**
 * "Upload statement" in the statements table header: choose the account the
 * statement belongs to, drop the CSV, and the officer lands on the stored
 * reconciliation. A failure keeps the modal open with the message, including
 * the duplicate rejection when the same file is uploaded again.
 */
export function StatementUploadModal({ accounts }: { accounts: { id: string; label: string }[] }) {
  const modal = useActionModal(importStatementAction);
  const [file, setFile] = useState<File | null>(null);
  const [accountId, setAccountId] = useState('');
  const close = () => {
    if (modal.pending) return;
    setFile(null);
    modal.hide();
  };

  return (
    <>
      <button
        type="button"
        onClick={modal.show}
        className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded bg-brand-600 px-3 text-sm font-bold leading-5 text-[#FDFDFD] hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100"
      >
        <ArrowUpTrayIcon className="h-4 w-4" aria-hidden />
        Upload statement
      </button>
      <Modal
        open={modal.visible}
        onClose={close}
        icon={ScaleIcon}
        title="Reconcile a bank statement"
        description="Upload one account's statement export as CSV. Every line is matched against the posted register by reference, then by date, direction and amount; nothing is posted."
        width={560}
        actions={
          <>
            <Button type="button" variant="secondary" size="md" onClick={close} disabled={modal.pending}>
              Cancel
            </Button>
            <Button type="submit" form="statement-form" size="md" disabled={modal.pending || !file || !accountId} aria-busy={modal.pending}>
              {modal.pending ? 'Reconciling…' : 'Reconcile statement'}
            </Button>
          </>
        }
      >
        <form id="statement-form" action={modal.formAction} className="flex flex-col gap-4">
          <SelectField
            id="statement-account"
            name="accountId"
            label="Account"
            placeholder="Choose the account"
            options={accounts.map((a) => ({ value: a.id, label: a.label }))}
            error={fieldError(modal.state, modal.pending, 'accountId')}
            onChange={setAccountId}
            disabled={modal.pending}
            required
          />
          <FileDropzone name="file" accept=".csv,text/csv" hint="Bank statement CSV, up to 10 MB" onFile={setFile} disabled={modal.pending} />
          {fieldError(modal.state, modal.pending, 'file') ? <p className="text-sm text-error-600">{fieldError(modal.state, modal.pending, 'file')}</p> : null}
          {modal.message ? (
            <p role="alert" className="rounded-lg border border-error-500/30 bg-error-500/5 px-3.5 py-2.5 text-sm text-error-600">
              {modal.message}
              {modal.issues?.length ? <span className="block text-xs">{modal.issues.join(' · ')}</span> : null}
            </p>
          ) : null}
          {modal.pending ? <p className="text-sm text-neutral-600">Parsing and matching every line. A few hundred lines take a few seconds.</p> : null}
        </form>
      </Modal>
    </>
  );
}
