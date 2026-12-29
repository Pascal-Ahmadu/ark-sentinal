'use client';

import { useState } from 'react';
import { ArrowUpTrayIcon } from '@heroicons/react/20/solid';
import { CloudArrowUpIcon } from '@heroicons/react/24/outline';
import { importAction } from '@/app/(portal)/officer/actions';
import { Button } from '@/components/ui/button';
import { FileDropzone } from '@/components/ui/file-dropzone';
import { Modal } from '@/components/ui/modal';
import { useActionModal } from '@/components/ui/use-action-modal';

/**
 * "New import" per the table spec's filled header button: opens a modal
 * holding the upload dropzone. A successful import redirects to its report;
 * a failure keeps the modal open with the message.
 */
export function ImportModal() {
  const modal = useActionModal(importAction);
  const [file, setFile] = useState<File | null>(null);
  const fileError = modal.errors?.file;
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
        New import
      </button>
      <Modal
        open={modal.visible}
        onClose={close}
        icon={CloudArrowUpIcon}
        title="Import notifications"
        description="Upload a bank email export: the .mbox mailbox export or the .csv raw export. Every email is parsed, validated and either posted, skipped as a duplicate or set aside with a reason."
        width={560}
        actions={
          <>
            <Button type="button" variant="secondary" size="md" onClick={close} disabled={modal.pending}>
              Cancel
            </Button>
            <Button type="submit" form="import-form" size="md" disabled={modal.pending || !file} aria-busy={modal.pending}>
              {modal.pending ? 'Importing…' : 'Import notifications'}
            </Button>
          </>
        }
      >
        <form id="import-form" action={modal.formAction} className="flex flex-col gap-3">
          <FileDropzone name="file" accept=".mbox,.csv,text/csv,application/mbox" hint="MBOX or CSV email export, up to 10 MB" onFile={setFile} disabled={modal.pending} />
          {fileError ? <p className="text-sm text-error-600">{fileError}</p> : null}
          {modal.message ? (
            <p role="alert" className="rounded-lg border border-error-500/30 bg-error-500/5 px-3.5 py-2.5 text-sm text-error-600">
              {modal.message}
              {modal.issues?.length ? <span className="block text-xs">{modal.issues.join(' · ')}</span> : null}
            </p>
          ) : null}
          {modal.pending ? <p className="text-sm text-neutral-600">Parsing, validating and posting. A few hundred emails take a few seconds.</p> : null}
        </form>
      </Modal>
    </>
  );
}
