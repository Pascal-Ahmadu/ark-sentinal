'use client';

import { useActionState, useState } from 'react';
import { importAction } from '@/app/(portal)/officer/actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { FileDropzone } from '@/components/ui/file-dropzone';
import type { ActionState } from '@/lib/server/actions';

/** Upload an .mbox or .csv export. The button stays disabled until a file is chosen and while the import runs. */
export function ImportForm() {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(importAction, {});
  const [file, setFile] = useState<File | null>(null);
  return (
    <ActionFeedback state={state} pending={pending}>
      <form action={formAction} className="flex flex-col gap-4">
        <FileDropzone name="file" accept=".mbox,.csv,text/csv,application/mbox" hint="MBOX or CSV email export, up to 10 MB" onFile={setFile} disabled={pending} />
        {!pending && state.fieldErrors?.file ? <p className="text-sm text-error-600">{state.fieldErrors.file}</p> : null}
        <div className="flex items-center gap-3">
          <Button type="submit" size="md" disabled={pending || !file} aria-busy={pending}>
            {pending ? 'Importing…' : 'Import notifications'}
          </Button>
          {pending ? <span className="text-sm text-neutral-600">Parsing, validating and posting. This takes a few seconds for a few hundred emails.</span> : null}
        </div>
      </form>
    </ActionFeedback>
  );
}
