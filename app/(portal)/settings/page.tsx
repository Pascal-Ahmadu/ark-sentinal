import type { Metadata } from 'next';
import { Badge } from '@/components/ui/badge';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { Container } from '@/components/ui/container';
import { FormSection } from '@/components/ui/form-card';
import { ORGANISATION } from '@/components/ui/logo';
import { getServices } from '@/lib/server/context';
import { homeFor, requireSession, ROLE_LABEL } from '@/lib/server/session';
import { ChangePasswordForm } from './_components/ChangePasswordForm';
import { ProfileForm } from './_components/ProfileForm';
import { InviteUserModal } from '@/components/portal/InviteUserModal';

export const metadata: Metadata = { title: 'Settings' };

/**
 * Settings: 640px-wide sections on neutral-50. Personal info and password are
 * editable; the account's role and organisation are read-only because Ark
 * Capital controls access.
 */
export default async function SettingsPage() {
  const session = await requireSession();
  const { store, env } = await getServices();
  const user = await store.users.get(session.userId);
  const companies = session.role === 'officer' ? (await store.companies.all()).map((c) => ({ id: c.id, name: c.name })) : [];
  const company = session.partyId ? await store.companies.get(session.partyId) : null;
  const [firstName = '', ...rest] = (user?.name ?? '').split(/\s+/).filter(Boolean);
  const lastName = rest.join(' ');

  return (
    <div className="-mb-12 -mt-8 flex flex-1 flex-col gap-8 bg-neutral-50 pb-12 pt-8 lg:-mb-24 lg:-mt-12 lg:pb-24 lg:pt-12">
      <Container>
        <Breadcrumbs home={{ href: homeFor(session.role), label: 'Home' }} items={[{ label: 'Settings' }]} />
      </Container>

      <Container>
        <FormSection title="Personal info" description="Update your name and the email you sign in with.">
          <ProfileForm firstName={firstName} lastName={lastName} email={user?.email ?? ''} />
        </FormSection>
      </Container>

      <Container>
        <FormSection title="Access" description={`Granted by ${ORGANISATION}. Contact your monitoring officer to change it.`}>
          <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3 rounded-xl bg-white p-6 shadow-sm ring-1 ring-neutral-200/60">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-neutral-700">Role</span>
              <Badge tone="brand">{ROLE_LABEL[session.role]}</Badge>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-neutral-700">Organisation</span>
              <span className="text-sm text-neutral-900">{company?.name ?? ORGANISATION}</span>
            </div>
          </div>
        </FormSection>
      </Container>

      {session.role === 'officer' ? (
        <>
          <Container>
            <FormSection title="Team access" description="Invite monitoring officers, read-only portfolio managers or a company's finance contact. A temporary password is shown once.">
              <div className="mx-auto flex w-full max-w-[640px] items-center justify-between gap-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-neutral-200/60">
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-neutral-700">Invite a user</span>
                  <span className="text-xs text-neutral-500">Every invitation is recorded in the audit log.</span>
                </span>
                <InviteUserModal companies={companies} />
              </div>
            </FormSection>
          </Container>
          <Container>
            <FormSection title="Automated inbox" description="Forward bank notifications to the ingestion endpoint and they are imported like an upload: parsed, validated, deduplicated and audited.">
              <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3 rounded-xl bg-white p-6 text-sm shadow-sm ring-1 ring-neutral-200/60">
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-neutral-700">Status</span>
                  <Badge tone={env.INBOX_WEBHOOK_SECRET ? 'success' : 'neutral'}>{env.INBOX_WEBHOOK_SECRET ? 'Configured' : 'Not configured'}</Badge>
                </div>
                <p className="text-neutral-600">
                  POST the raw email, an mbox batch, or <code className="rounded bg-neutral-100 px-1">{'{ fileName, content }'}</code> to <code className="rounded bg-neutral-100 px-1">/api/ingest/email</code> with <code className="rounded bg-neutral-100 px-1">Authorization: Bearer INBOX_WEBHOOK_SECRET</code>. Works with Cloudflare Email Routing, a Gmail or Outlook rule through Zapier or Make, or a scheduled IMAP poller.
                </p>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-neutral-700">AI model</span>
                  <Badge tone={env.ANTHROPIC_API_KEY ? 'success' : 'neutral'}>{env.ANTHROPIC_API_KEY ? (env.AI_MODEL ?? 'claude-opus-5') : 'Not configured (rule-based narratives)'}</Badge>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-neutral-700">Email alerts</span>
                  <Badge tone={env.RESEND_API_KEY && env.ALERT_EMAIL_FROM ? 'success' : 'neutral'}>{env.RESEND_API_KEY && env.ALERT_EMAIL_FROM ? 'Configured' : 'In-app only'}</Badge>
                </div>
              </div>
            </FormSection>
          </Container>
        </>
      ) : null}

      <Container>
        <FormSection title="Password" description="Choose a new password for this account. You stay signed in on this device.">
          <ChangePasswordForm />
        </FormSection>
      </Container>
    </div>
  );
}
