'use client';

import { useActionState, useState } from 'react';
import { ClipboardDocumentCheckIcon } from '@heroicons/react/24/outline';
import { acknowledgeAlertAction, addObservationAction, reopenAlertAction, resolveAlertAction } from '@/app/(portal)/officer/actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Badge, toneFor } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TextareaField } from '@/components/ui/textarea';
import type { AlertStatus, Insight } from '@/lib/domain/types';
import { explainAlertAction } from '@/app/(portal)/officer/intelligence-actions';
import { InsightPanel } from './InsightPanel';
import type { ActionState } from '@/lib/server/actions';
import { fieldError } from '@/lib/utils/form-errors';
import { titleCase } from '@/lib/utils/format';

export interface ReviewFact {
  label: string;
  text: string;
}

export interface ReviewNote {
  id: string;
  text: string;
  author: string;
  /** Already formatted for display. */
  at: string;
}

/**
 * The whole review in one modal, opened from the table header: what
 * triggered the alert, the note trail, a box to add a note, and the
 * acknowledge / resolve / reopen controls. Read-only for non-officers.
 */
export function AlertReviewModal({ alertId, status, severity, message, facts, notes, resolution, canEdit, canGenerate, explanation, aiConfigured, refBase }: { alertId: string; status: AlertStatus; severity: 'low' | 'medium' | 'high'; message: string; facts: ReviewFact[]; notes: ReviewNote[]; resolution: string | null; canEdit: boolean; canGenerate: boolean; explanation: { insight: Insight | null; stale: boolean }; aiConfigured: boolean; refBase: string }) {
  const [open, setOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [ackState, ack, ackPending] = useActionState<ActionState, FormData>(acknowledgeAlertAction, {});
  const [noteState, addNote, notePending] = useActionState<ActionState, FormData>(addObservationAction, {});
  const [resolveState, resolve, resolvePending] = useActionState<ActionState, FormData>(resolveAlertAction, {});
  const [reopenState, reopen, reopenPending] = useActionState<ActionState, FormData>(reopenAlertAction, {});
  const busy = ackPending || notePending || resolvePending || reopenPending;
  const close = () => {
    if (busy) return;
    setResolving(false);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded bg-brand-600 px-3 text-sm font-bold leading-5 text-[#FDFDFD] hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100"
      >
        <ClipboardDocumentCheckIcon className="h-4 w-4" aria-hidden />
        {canEdit ? 'Review' : 'Details'}
      </button>

      <ActionFeedback state={ackState} pending={ackPending} successTitle="Acknowledged" />
      <ActionFeedback state={noteState} pending={notePending} successTitle="Note saved" />
      <ActionFeedback state={resolveState} pending={resolvePending} successTitle="Alert resolved" />
      <ActionFeedback state={reopenState} pending={reopenPending} successTitle="Alert reopened" />

      <Modal
        open={open}
        onClose={close}
        icon={ClipboardDocumentCheckIcon}
        title="Alert review"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={toneFor.severity[severity]}>{titleCase(severity)}</Badge>
            <Badge tone={toneFor.alertStatus[status]}>{titleCase(status)}</Badge>
          </span>
        }
        width={640}
        actions={
          <>
            <Button type="button" variant="secondary" size="md" onClick={close} disabled={busy}>
              Close
            </Button>
            {canEdit && status === 'open' ? (
              <form action={ack}>
                <input type="hidden" name="alertId" value={alertId} />
                <Button type="submit" variant="secondary" size="md" disabled={busy} aria-busy={ackPending}>
                  {ackPending ? 'Acknowledging…' : 'Acknowledge'}
                </Button>
              </form>
            ) : null}
            {canEdit && status !== 'resolved' && !resolving ? (
              <Button type="button" size="md" onClick={() => setResolving(true)} disabled={busy}>
                Resolve…
              </Button>
            ) : null}
            {canEdit && status !== 'resolved' && resolving ? (
              <Button type="submit" form="resolve-form" size="md" disabled={busy} aria-busy={resolvePending}>
                {resolvePending ? 'Resolving…' : 'Mark as resolved'}
              </Button>
            ) : null}
            {canEdit && status === 'resolved' ? (
              <form action={reopen}>
                <input type="hidden" name="alertId" value={alertId} />
                <Button type="submit" variant="secondary" size="md" disabled={busy} aria-busy={reopenPending}>
                  {reopenPending ? 'Reopening…' : 'Reopen'}
                </Button>
              </form>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-[#292929]">What triggered it</h3>
            <p className="text-sm leading-5 text-[#292929]">{message}</p>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {facts.map((f) => (
                <div key={f.label} className="flex justify-between gap-4 border-b border-[#DCDCDC] py-1.5">
                  <dt className="text-[#7C7C7C]">{f.label}</dt>
                  <dd className="text-right tabular-nums text-[#292929]">{f.text}</dd>
                </div>
              ))}
            </dl>
            {resolution ? <p className="rounded-lg border border-[#10A957] bg-[#EFFEF5] px-3 py-2 text-sm text-[#10A957]">{resolution}</p> : null}
          </section>

          <section className="flex flex-col gap-3 border-t border-[#DCDCDC] pt-4">
            <InsightPanel title={aiConfigured ? 'AI explanation' : 'Rule-based explanation'} compact insight={explanation.insight} stale={explanation.stale} refBase={refBase} action={canGenerate ? { run: explainAlertAction, fields: { alertId }, label: 'Explain this alert' } : undefined} emptyText="Explain what triggered this alert, why it matters and what to verify, with the transactions cited." />
          </section>

          <section className="flex flex-col gap-3 border-t border-[#DCDCDC] pt-4">
            <h3 className="text-sm font-semibold text-[#292929]">Notes</h3>
            {notes.length === 0 ? (
              <p className="text-sm text-[#7C7C7C]">No notes yet.</p>
            ) : (
              <ul className="divide-y divide-[#DCDCDC] rounded-lg border border-[#DCDCDC]">
                {notes.map((n) => (
                  <li key={n.id} className="flex flex-col gap-0.5 px-3 py-2">
                    <p className="text-sm text-[#292929]">{n.text}</p>
                    <p className="text-xs text-[#BDBDBD]">
                      {n.author} · {n.at}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && status !== 'resolved' && !resolving ? (
              <form key={noteState.ok ? String(noteState.message) : 'fresh'} action={addNote} className="flex flex-col gap-2">
                <input type="hidden" name="alertId" value={alertId} />
                <TextareaField id="observation" name="text" label="Add a note" rows={2} placeholder="What you checked and what you found." defaultValue={noteState.ok ? '' : (noteState.values?.text ?? '')} error={fieldError(noteState, notePending, 'text')} />
                <Button type="submit" variant="secondary" size="md" disabled={busy} aria-busy={notePending} className="self-end">
                  {notePending ? 'Saving…' : 'Save note'}
                </Button>
              </form>
            ) : null}
          </section>

          {canEdit && status !== 'resolved' && resolving ? (
            <form id="resolve-form" action={resolve} className="flex flex-col gap-2 border-t border-[#DCDCDC] pt-4">
              <input type="hidden" name="alertId" value={alertId} />
              <TextareaField id="resolution" name="note" label="Closing note" rows={3} placeholder="e.g. Invoice verified against the supply contract; payment was expected." defaultValue={resolveState.values?.note ?? ''} error={fieldError(resolveState, resolvePending, 'note')} />
              <button type="button" onClick={() => setResolving(false)} className="self-start text-sm text-[#7C7C7C] hover:text-[#292929]">
                Back to notes
              </button>
            </form>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
