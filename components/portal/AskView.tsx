import Link from 'next/link';
import { ArrowTopRightOnSquareIcon, PencilSquareIcon, ShieldCheckIcon, SparklesIcon } from '@heroicons/react/24/outline';
import type { Insight } from '@/lib/domain/types';
import { Badge } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { formatDateTime } from '@/lib/utils/format';
import type { PortalPaths } from '@/lib/server/portal';
import { queryString } from '@/lib/utils/search-params';
import { AskForm } from './AskForm';
import { AskHistoryButton } from './AskHistory';
import { InsightPanel } from './InsightPanel';

const EXAMPLES = ['Largest debits for Alpha Commodities', 'How much did Horizon Trading receive from Global Trading Ltd?', 'Total outflows on fuel and logistics', 'Show credits for Horizon Trading last week'];

/**
 * Ask the register as a chat. A new chat is a centred greeting with one big
 * composer and suggestions; an answered question is a short transcript (the
 * question, then the checked answer) with the composer pinned beneath it.
 * A slim toolbar holds New chat and a View history button that opens the
 * recent questions in a modal, so nothing but the conversation stays on
 * screen; the panel fills the viewport between the header and the footer.
 */
export function AskView({ paths, current, history, aiConfigured, greetingName }: { paths: PortalPaths; current: Insight | null; history: Insight[]; aiConfigured: boolean; greetingName?: string }) {
  const ask = `${paths.home}/ask`;
  // The register filtered the way the planner filtered it; older answers fall back to a reference search.
  const registerHref = current ? `${paths.transactions}${current.content.registerQuery ?? queryString({ q: current.prompt?.match(/\b(TXN|HB)[A-Z0-9]+\b/i)?.[0] })}` : paths.transactions;
  const noMatches = current?.content.headline.startsWith('0 matching');

  return (
    <Container>
      <div className="flex min-h-[520px] flex-col overflow-hidden rounded-2xl border border-[#DCDCDC] bg-[#FDFDFD] shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08),0_4px_6px_-2px_rgba(36,36,36,0.03)] lg:h-[calc(100dvh-346px)]">
        {/* Toolbar: mode on the left, New chat and View history on the right */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCDCDC] px-4 py-3 sm:px-6">
          <Badge tone={aiConfigured ? 'success' : 'neutral'}>{aiConfigured ? 'Model answers, citation-checked' : 'Keyword mode (no model)'}</Badge>
          <div className="flex items-center gap-2">
            <AskHistoryButton items={history.slice(0, 20).map((h) => ({ id: h.id, prompt: h.prompt ?? 'Question', when: formatDateTime(h.createdAt), href: `${ask}${queryString({ insight: h.id })}`, summary: h.content.headline }))} currentId={current?.id ?? null} />
            <Link href={ask} className="inline-flex h-9 items-center gap-2 rounded bg-brand-600 px-3 text-sm font-bold text-[#FDFDFD] transition-colors hover:bg-brand-700">
              <PencilSquareIcon className="h-4 w-4" aria-hidden />
              New chat
            </Link>
          </div>
        </div>

        {/* Chat area */}
        <section className="flex min-h-0 flex-1 flex-col" aria-label="Chat">
          {current ? (
            <>
              <h1 className="sr-only">Ask the register</h1>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
                <div className="mx-auto flex max-w-[760px] flex-col gap-6">
                  {/* The question */}
                  <div className="flex justify-end">
                    <p className="max-w-[80%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-3 text-base leading-6 text-[#FDFDFD]">{current.prompt}</p>
                  </div>
                  {/* The answer */}
                  <div className="flex gap-3">
                    <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F6F6F6] text-[#C9A227]" aria-hidden>
                      <SparklesIcon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1 pt-1">
                      <InsightPanel insight={current} stale={false} refBase={`${paths.transactions}?q=`} title="Answer" compact hideHeader />
                      {noMatches ? (
                        <div className="mt-4 rounded-lg bg-[#F6F6F6] px-4 py-3 text-sm text-[#525252]">
                          <p className="font-medium text-[#292929]">No rows matched. Try:</p>
                          <ul className="mt-1 list-disc pl-5">
                            <li>Name the company as it appears in the portfolio (for example “Alpha Commodities”).</li>
                            <li>Say “debits” or “credits”, or a category such as “fuel” or “logistics”.</li>
                            <li>Quote a reference like TXN034 or HB081 to find a single transaction.</li>
                          </ul>
                        </div>
                      ) : null}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCDCDC] pt-3 text-xs text-[#7C7C7C]">
                        <span className="flex items-center gap-1.5">
                          <ShieldCheckIcon className="h-4 w-4 text-[#10A957]" aria-hidden />
                          {current.model.startsWith('rules') ? 'Rule-based' : current.model} · {formatDateTime(current.createdAt)} · totals computed by code, every cited row checked
                        </span>
                        <Link href={registerHref} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                          Open the register <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="border-t border-[#DCDCDC] bg-[#FDFDFD] px-4 py-4 sm:px-8">
                <div className="mx-auto max-w-[760px]">
                  <AskForm initial="" examples={EXAMPLES} variant="composer" />
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
              <div className="flex w-full max-w-[760px] flex-col items-center gap-8">
                <div className="flex flex-col items-center gap-3 text-center">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-[#F6F6F6] text-[#C9A227]" aria-hidden>
                    <SparklesIcon className="h-7 w-7" />
                  </span>
                  <h1 className="text-3xl font-semibold tracking-tight text-[#292929]">{greetingName ? `Hi ${greetingName}, what do you want to know?` : 'What do you want to know?'}</h1>
                  <p className="max-w-md text-base text-[#7C7C7C]">Ask about totals, largest movements, a counterparty’s history or a single reference. Every answer cites the transactions it rests on.</p>
                </div>
                <AskForm initial="" examples={EXAMPLES} variant="hero" />
              </div>
            </div>
          )}
        </section>
      </div>
    </Container>
  );
}
