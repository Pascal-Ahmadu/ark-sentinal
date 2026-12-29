'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { SparklesIcon } from '@heroicons/react/24/outline';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { Insight, ObservationKind } from '@/lib/domain/types';
import type { ActionState } from '@/lib/server/actions';
import { formatDateTime } from '@/lib/utils/format';

const DOT: Record<ObservationKind, string> = { summary: 'bg-[#525252]', trend: 'bg-[#1886FE]', anomaly: 'bg-[#FE9239]', risk: 'bg-[#FF5E5E]', recommendation: 'bg-[#8B5CF6]' };
const LABEL: Record<ObservationKind, string> = { summary: 'Summary', trend: 'Trend', anomaly: 'Unusual', risk: 'Risk', recommendation: 'Next step' };

export interface InsightPanelProps {
  insight: Insight | null;
  /** True when a later import changed the figures the insight was built on. */
  stale: boolean;
  /** URL prefix a cited reference is appended to (the register filtered to that reference). */
  refBase: string;
  /** Present when the viewer may generate; absent for read-only roles. */
  action?: { run: (prev: ActionState, formData: FormData) => Promise<ActionState>; fields: Record<string, string>; label: string };
  title?: string;
  emptyText?: string;
  compact?: boolean;
  /** Hide the title/meta row when the surrounding card already states it. */
  hideHeader?: boolean;
}

/**
 * One stored insight, kept quiet: a headline, then one line per observation
 * with its citations inline. A coloured dot carries the kind; a label is
 * spelled out only for risks and next steps; confidence is shown only when
 * the model was unsure. Flags (stale, needs review, claims removed) sit in
 * the header, once.
 */
export function InsightPanel({ insight, stale, refBase, action, title = 'AI insight', emptyText = 'No insight generated yet.', compact = false, hideHeader = false }: InsightPanelProps) {
  const noop = async (prev: ActionState) => prev;
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action?.run ?? noop, {});
  const c = insight?.content ?? null;
  return (
    <div className="flex flex-col gap-4">
      {hideHeader && !action && !stale && !c?.needsHumanReview && !(insight && insight.droppedCount > 0) ? null : (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C7C7C]">
          {hideHeader ? null : (
            <>
              <SparklesIcon className="h-4 w-4 text-[#C9A227]" aria-hidden />
              <span className="text-sm font-medium text-[#292929]">{title}</span>
              {insight ? <span>{insight.model.startsWith('rules') ? 'rule-based' : insight.model} · {formatDateTime(insight.createdAt)}</span> : null}
            </>
          )}
          {stale ? <Badge tone="warning">Figures changed since</Badge> : null}
          {c?.needsHumanReview ? <Badge tone="error">Needs human review</Badge> : null}
          {insight && insight.droppedCount > 0 ? <Badge tone="neutral">{insight.droppedCount} unsupported claim{insight.droppedCount === 1 ? '' : 's'} removed</Badge> : null}
        </div>
        {action ? (
          <ActionFeedback state={state} pending={pending} successTitle="Insight ready">
            <form action={formAction}>
              {Object.entries(action.fields).map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              <Button type="submit" size="md" variant={insight ? 'secondary' : 'primary'} disabled={pending} aria-busy={pending}>
                {pending ? 'Generating…' : insight ? 'Regenerate' : action.label}
              </Button>
            </form>
          </ActionFeedback>
        ) : null}
      </div>
      )}
      {pending ? (
        <p className="flex items-center gap-2 rounded-lg bg-[#F6F6F6] px-4 py-3 text-sm text-[#525252]" role="status" aria-live="polite">
          <Spinner className="text-[#C9A227]" />
          Reading the current figures, writing the note and checking every citation against the register. Usually 10 to 20 seconds.
        </p>
      ) : null}
      {c ? (
        <div className="flex flex-col gap-4">
          <p className={`${compact ? 'text-base' : 'text-lg'} font-semibold leading-7 text-[#292929]`}>{c.headline}</p>
          <ul className="flex flex-col gap-3">
            {c.observations.map((o, i) => (
              <li key={i} className="flex gap-3 text-sm leading-7 text-[#292929]">
                <span className={`mt-3 h-1.5 w-1.5 shrink-0 rounded-full ${DOT[o.kind]}`} aria-hidden />
                <span className="min-w-0">
                  {o.kind === 'risk' || o.kind === 'recommendation' ? <span className="mr-1.5 font-medium text-[#7C7C7C]">{LABEL[o.kind]}:</span> : null}
                  {o.claim}
                  {o.transactionRefs.map((r) => (
                    <Link key={r} href={`${refBase}${encodeURIComponent(r)}`} className="ml-1.5 inline-block rounded bg-[#F1F1F1] px-1.5 align-middle font-mono text-xs leading-5 text-[#292929] hover:bg-[#E5E5E5]">
                      {r}
                    </Link>
                  ))}
                  {o.confidence < 0.8 ? <span className="ml-1.5 text-xs text-[#BDBDBD]">{Math.round(o.confidence * 100)}% confident</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-[#7C7C7C]">{emptyText}</p>
      )}
    </div>
  );
}
