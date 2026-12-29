import Link from 'next/link';
import { ChatBubbleLeftRightIcon, ShieldCheckIcon, SparklesIcon } from '@heroicons/react/24/outline';
import type { Insight } from '@/lib/domain/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { formatDateTime } from '@/lib/utils/format';
import type { PortalPaths } from '@/lib/server/portal';
import { queryString } from '@/lib/utils/search-params';
import { AskForm } from './AskForm';
import { InsightPanel } from './InsightPanel';
import { PageHeader } from './PageHeader';

const EXAMPLES = ['Largest debits for Alpha Commodities', 'How much did Horizon Trading receive from Global Trading Ltd?', 'Total outflows on fuel and logistics', 'Show credits for Horizon Trading last week'];

/**
 * Ask the register. The search field is the page's single call to action;
 * the answer is the primary content beneath it; history and a short "what
 * it can do" note sit in a side column on wide screens and below on phones.
 */
export function AskView({ paths, current, history, aiConfigured }: { paths: PortalPaths; current: Insight | null; history: Insight[]; aiConfigured: boolean }) {
  const ask = `${paths.home}/ask`;
  const noMatches = current?.content.headline.startsWith('0 matching');
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Ask the register' }]}
        title="Ask the register"
        description="Plain-language questions, answered from the posted transactions with the rows cited."
        actions={<Badge tone={aiConfigured ? 'success' : 'neutral'}>{aiConfigured ? 'Model answers, citation-checked' : 'Keyword mode (no model configured)'}</Badge>}
      />
      <Container>
        <Card>
          <CardBody className="py-6">
            <AskForm initial={current?.prompt ?? ''} examples={EXAMPLES} />
          </CardBody>
        </Card>
      </Container>
      <Container>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0">
            {current ? (
              <Card>
                <CardHeader title={current.prompt ?? 'Answer'} description={`Answered ${formatDateTime(current.createdAt)} · ${current.model}`} action={<Link href={`${paths.transactions}${queryString({ q: current.prompt?.match(/\b(TXN|HB)[A-Z0-9]+\b/i)?.[0] })}`} className="text-sm font-semibold text-brand-700 hover:underline">Open the register</Link>} />
                <CardBody className="py-6">
                  <InsightPanel insight={current} stale={false} refBase={`${paths.transactions}?q=`} title="Answer" compact hideHeader />
                  <p className="mt-6 flex items-start gap-2 border-t border-[#DCDCDC] pt-4 text-xs leading-5 text-[#7C7C7C]">
                    <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10A957]" aria-hidden />
                    The question became a filter the register ran; totals are computed by code, every cited row exists, and unsupported claims were removed.
                  </p>
                  {noMatches ? (
                    <div className="mt-6 rounded-lg border border-[#DCDCDC] bg-[#F6F6F6] px-4 py-3 text-sm text-[#525252]">
                      <p className="font-medium text-[#292929]">No rows matched. Try one of these:</p>
                      <ul className="mt-1 list-disc pl-5">
                        <li>Name the company as it appears in the portfolio (for example “Alpha Commodities”).</li>
                        <li>Say “debits” or “credits”, or a category such as “fuel” or “logistics”.</li>
                        <li>Quote a reference like TXN034 or HB081 to find a single transaction.</li>
                      </ul>
                    </div>
                  ) : null}
                </CardBody>
              </Card>
            ) : (
              <Card>
                <CardBody className="flex flex-col items-center gap-3 py-12 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-[#F6F6F6] text-[#C9A227]" aria-hidden>
                    <SparklesIcon className="h-6 w-6" />
                  </span>
                  <p className="text-base font-medium text-[#292929]">Ask your first question</p>
                  <p className="max-w-md text-sm text-[#7C7C7C]">Totals, largest movements, a counterparty’s history, or what happened on a date. The answer cites the transactions it rests on.</p>
                </CardBody>
              </Card>
            )}
          </div>
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader title="Recent questions" description="Newest first. Open one to see its answer again." />
              {history.length === 0 ? (
                <CardBody>
                  <p className="flex items-center gap-2 text-sm text-[#7C7C7C]">
                    <ChatBubbleLeftRightIcon className="h-5 w-5" aria-hidden /> Nothing asked yet.
                  </p>
                </CardBody>
              ) : (
                <ul className="divide-y divide-[#DCDCDC]">
                  {history.slice(0, 8).map((h) => (
                    <li key={h.id}>
                      <Link href={`${ask}${queryString({ insight: h.id })}`} className={`flex flex-col gap-1 px-6 py-4 transition-colors hover:bg-[#F6F6F6] ${current?.id === h.id ? 'bg-[#F6F6F6]' : ''}`}>
                        <span className="block truncate text-sm font-medium leading-6 text-[#292929]">{h.prompt}</span>
                        <span className="block truncate text-xs leading-5 text-[#7C7C7C]">
                          {h.content.headline} · {formatDateTime(h.createdAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </Container>
    </>
  );
}
