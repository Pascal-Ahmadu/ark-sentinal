'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { MAX_IMPORT_BYTES } from '@/lib/app/monitoring-app';
import { type ActionState, formValues, requiredNumber, stateFromError, str } from '@/lib/server/actions';
import { getServices } from '@/lib/server/context';
import { requireSession } from '@/lib/server/session';
import { watLocalToIso } from '@/lib/utils/wat';

/** Reads the uploaded export and runs the import pipeline; lands on the import report. */
export async function importAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Choose a .mbox or .csv export to import.', fieldErrors: { file: 'Choose a file.' } };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, message: `The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`, fieldErrors: { file: 'File too large.' } };
  let runId: string;
  try {
    const { app } = await getServices();
    const report = await app.importNotifications(session, { fileName: file.name, content: await file.text() });
    runId = report.run.id;
  } catch (error) {
    return stateFromError(error);
  }
  revalidatePath('/', 'layout');
  redirect(`/officer/imports/${runId}`);
}

/** Reads an uploaded bank statement CSV, reconciles it against the register, and lands on the statement. */
export async function importStatementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Choose a .csv bank statement to reconcile.', fieldErrors: { file: 'Choose a file.' } };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, message: `The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`, fieldErrors: { file: 'File too large.' } };
  const accountId = str(formData, 'accountId');
  if (!accountId) return { ok: false, message: 'Choose the account this statement belongs to.', fieldErrors: { accountId: 'Choose the account this statement belongs to.' } };
  let statementId: string;
  try {
    const { app } = await getServices();
    const view = await app.importStatement(session, { accountId, fileName: file.name, content: await file.text() });
    statementId = view.statement.id;
  } catch (error) {
    return stateFromError(error);
  }
  revalidatePath('/', 'layout');
  redirect(`/officer/statements/${statementId}`);
}

export async function updateThresholdsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const values = formValues(formData, ['companyId', 'liquidityFloor', 'largeTransferThreshold']);
  try {
    const { app } = await getServices();
    await app.updateThresholds(session, str(formData, 'companyId'), {
      liquidityFloorKobo: Math.round(requiredNumber(formData, 'liquidityFloor') * 100),
      largeTransferThresholdKobo: Math.round(requiredNumber(formData, 'largeTransferThreshold') * 100),
    });
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Alerts were re-evaluated against the new thresholds.', values };
  } catch (error) {
    return stateFromError(error, values);
  }
}

export async function acknowledgeAlertAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  try {
    const { app } = await getServices();
    await app.acknowledgeAlert(session, str(formData, 'alertId'));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Alert acknowledged. It stays open until you resolve it.' };
  } catch (error) {
    return stateFromError(error);
  }
}

export async function resolveAlertAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const values = formValues(formData, ['note']);
  try {
    const { app } = await getServices();
    await app.resolveAlert(session, str(formData, 'alertId'), str(formData, 'note'));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Alert resolved and the note recorded.' };
  } catch (error) {
    return stateFromError(error, values);
  }
}

export async function reopenAlertAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  try {
    const { app } = await getServices();
    await app.reopenAlert(session, str(formData, 'alertId'));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Alert reopened.' };
  } catch (error) {
    return stateFromError(error);
  }
}

export async function addObservationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const values = formValues(formData, ['text']);
  try {
    const { app } = await getServices();
    await app.addObservation(session, str(formData, 'alertId'), str(formData, 'text'));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Observation recorded.' };
  } catch (error) {
    return stateFromError(error, values);
  }
}

const optionalNaira = (formData: FormData, name: string): number | null => {
  const raw = str(formData, name).trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/** Posts a set-aside email with the officer's corrected fields. */
export async function postExceptionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const values = formValues(formData, ['bank', 'accountSuffix', 'reference', 'direction', 'amount', 'occurredAt', 'description', 'counterparty', 'reportedBalance']);
  try {
    const { app } = await getServices();
    const bank = str(formData, 'bank');
    const direction = str(formData, 'direction');
    const occurredAt = watLocalToIso(str(formData, 'occurredAt'));
    const counterparty = str(formData, 'counterparty').trim();
    const transaction = await app.postException(session, str(formData, 'exceptionId'), {
      bank: bank === 'bank_b' ? 'bank_b' : 'bank_a',
      accountSuffix: str(formData, 'accountSuffix').trim(),
      reference: str(formData, 'reference').trim(),
      direction: direction === 'credit' ? 'credit' : 'debit',
      amountKobo: Math.round(requiredNumber(formData, 'amount') * 100),
      occurredAt: occurredAt ?? str(formData, 'occurredAt'),
      description: str(formData, 'description').trim(),
      counterparty: counterparty || null,
      reportedBalanceKobo: optionalNaira(formData, 'reportedBalance'),
    });
    revalidatePath('/', 'layout');
    return { ok: true, message: `${transaction.reference} is now in the register and the company's alerts were re-evaluated.`, values };
  } catch (error) {
    return stateFromError(error, values);
  }
}

/** Closes a set-aside email without posting, keeping the reason. */
export async function dismissExceptionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireSession('officer');
  const values = formValues(formData, ['note']);
  try {
    const { app } = await getServices();
    await app.dismissException(session, str(formData, 'exceptionId'), str(formData, 'note'));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'The email is closed; the reason is in the audit log.', values };
  } catch (error) {
    return stateFromError(error, values);
  }
}
