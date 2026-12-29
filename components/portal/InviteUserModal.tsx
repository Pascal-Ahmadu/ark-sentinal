'use client';

import { UserPlusIcon } from '@heroicons/react/24/outline';
import { inviteUserAction } from '@/app/(portal)/officer/intelligence-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { InputField } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SelectField } from '@/components/ui/select';
import { useActionModal } from '@/components/ui/use-action-modal';
import { fieldError } from '@/lib/utils/form-errors';

/** Invite a colleague or a company contact. The temporary password is shown once in the success toast. */
export function InviteUserModal({ companies }: { companies: { id: string; name: string }[] }) {
  const modal = useActionModal(inviteUserAction);
  const err = (name: string) => fieldError(modal.state, modal.pending, name);
  return (
    <>
      <button type="button" onClick={modal.show} className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded bg-brand-600 px-3 text-sm font-bold leading-5 text-[#FDFDFD] hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100">
        <UserPlusIcon className="h-4 w-4" aria-hidden />
        Invite user
      </button>
      <ActionFeedback state={modal.state} pending={modal.pending} successTitle="User invited" />
      <Modal
        open={modal.visible}
        onClose={modal.hide}
        icon={UserPlusIcon}
        title="Invite a user"
        description="Officers see everything and can act; managers see everything read-only; company users see only their own company."
        width={560}
        actions={
          <>
            <Button type="button" variant="secondary" size="md" onClick={modal.hide} disabled={modal.pending}>
              Cancel
            </Button>
            <Button type="submit" form="invite-form" size="md" disabled={modal.pending} aria-busy={modal.pending}>
              {modal.pending ? 'Inviting…' : 'Create account'}
            </Button>
          </>
        }
      >
        <form id="invite-form" action={modal.formAction} className="flex flex-col gap-4">
          <InputField id="i-name" name="name" label="Full name" defaultValue={modal.values?.name ?? ''} error={err('name')} required />
          <InputField id="i-email" name="email" type="email" label="Email" defaultValue={modal.values?.email ?? ''} error={err('email')} required />
          <SelectField id="i-role" name="role" label="Role" defaultValue={modal.values?.role ?? 'officer'} options={[{ value: 'officer', label: 'Monitoring officer' }, { value: 'manager', label: 'Portfolio manager (read-only)' }, { value: 'company', label: 'Company finance contact' }]} />
          <SelectField id="i-party" name="partyId" label="Company (for company contacts)" placeholder="None" defaultValue={modal.values?.partyId ?? ''} options={[{ value: '', label: 'None' }, ...companies.map((c) => ({ value: c.id, label: c.name }))]} error={err('partyId')} />
          {modal.message ? <p className="text-sm text-error-600">{modal.message}</p> : null}
        </form>
      </Modal>
    </>
  );
}
