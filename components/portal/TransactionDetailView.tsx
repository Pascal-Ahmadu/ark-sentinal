import Link from 'next/link';
import type { TransactionDetail } from '@/lib/app/contract';
import { accountLabel } from '@/lib/app/monitoring-app';
import { Badge, toneFor } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { formatDateTime } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import type { PortalPaths } from '@/lib/server/portal';
import { PageHeader } from './PageHeader';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:grid sm:grid-cols-[200px_1fr] sm:gap-4">
      <dt className="text-sm text-neutral-600">{label}</dt>
      <dd className="text-sm text-neutral-900">{children}</dd>
    </div>
  );
}

/** One transaction with its running balance, the account it posted to and the original email behind it. */
export function TransactionDetailView({ detail, paths }: { detail: TransactionDetail; paths: PortalPaths }) {
  const { transaction: t, company, account, email, importRun } = detail;
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Transactions', href: paths.transactions }, { label: t.reference }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono">{t.reference}</span>
            <Badge tone={toneFor.direction[t.direction]}>{t.direction === 'credit' ? 'Credit' : 'Debit'}</Badge>
          </span>
        }
        description={`${t.direction === 'credit' ? '+' : '−'}${formatNaira(t.amountKobo)} on ${formatDateTime(t.occurredAt)} · ${company.name} · ${accountLabel(account)}`}
      />
      <Container>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Transaction" description="Fields extracted from the bank notification and validated before posting." />
            <CardBody>
              <dl className="divide-y divide-[#DCDCDC]">
                <Row label="Company">
                  <Link href={paths.company(company.id)} className="font-medium text-brand-700 hover:underline">
                    {company.name}
                  </Link>
                </Row>
                <Row label="Bank and account">{accountLabel(account)}</Row>
                <Row label="Date and time">{formatDateTime(t.occurredAt)}</Row>
                <Row label="Amount">
                  <span className="font-medium tabular-nums">{formatNaira(t.amountKobo)}</span>
                </Row>
                <Row label="Type">{t.direction === 'credit' ? 'Credit (money in)' : 'Debit (money out)'}</Row>
                <Row label="Description">{t.description || '—'}</Row>
                <Row label="Counterparty">{t.counterparty ?? <span className="text-neutral-500">Not named by the bank</span>}</Row>
                <Row label="Reference">
                  <span className="font-mono">{t.reference}</span>
                </Row>
                <Row label="Reported bank balance">
                  {t.reportedBalanceKobo === null ? <span className="text-neutral-500">Not stated in this notification</span> : <span className="tabular-nums">{formatNaira(t.reportedBalanceKobo)}</span>}
                </Row>
                <Row label="Estimated balance after">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">{formatNaira(detail.balanceAfterKobo)}</span>
                    <Badge tone="brand">Estimated</Badge>
                    {t.reportedBalanceKobo !== null ? (
                      detail.mismatch ? (
                        <Badge tone="error">Differs from reported</Badge>
                      ) : (
                        <Badge tone="success">Matches reported</Badge>
                      )
                    ) : null}
                  </span>
                </Row>
                <Row label="Posted">
                  {formatDateTime(t.postedAt)}
                  {importRun && paths.role === 'officer' ? (
                    <>
                      {' · '}
                      <Link href={paths.importRun(importRun.id)} className="text-brand-700 hover:underline">
                        import of {importRun.fileName}
                      </Link>
                    </>
                  ) : null}
                </Row>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Original notification" description="The email exactly as exported. Nothing here is edited." />
            <CardBody className="flex flex-col gap-4">
              <dl className="grid grid-cols-[90px_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-neutral-600">From</dt>
                <dd className="truncate text-neutral-900">
                  {email.fromName ? `${email.fromName} <${email.fromAddress}>` : email.fromAddress}
                </dd>
                <dt className="text-neutral-600">To</dt>
                <dd className="truncate text-neutral-900">{email.toAddress}</dd>
                <dt className="text-neutral-600">Received</dt>
                <dd className="text-neutral-900">{formatDateTime(email.receivedAt)}</dd>
                <dt className="text-neutral-600">Subject</dt>
                <dd className="text-neutral-900">{email.subject}</dd>
                <dt className="text-neutral-600">Message-ID</dt>
                <dd className="truncate font-mono text-xs text-neutral-700">{email.messageId}</dd>
                <dt className="text-neutral-600">Format</dt>
                <dd className="text-neutral-900">{email.contentType}</dd>
              </dl>
              <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-4 font-mono text-xs leading-5 text-neutral-800">{email.bodyText}</pre>
              {email.contentType.includes('html') ? (
                <details className="text-sm">
                  <summary className="cursor-pointer text-brand-700">Show raw HTML source</summary>
                  <pre className="mt-2 max-h-[320px] overflow-auto whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-4 font-mono text-xs leading-5 text-neutral-700">{email.body}</pre>
                </details>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </Container>
    </>
  );
}
