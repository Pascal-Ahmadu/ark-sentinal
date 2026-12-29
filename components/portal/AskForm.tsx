'use client';

import { useActionState, useRef, useState } from 'react';
import { ArrowRightIcon, MagnifyingGlassIcon } from '@heroicons/react/20/solid';
import { askQuestionAction } from '@/app/(portal)/officer/intelligence-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import type { ActionState } from '@/lib/server/actions';

/**
 * The page's one call to action: a single search-style field with the Ask
 * button inside it. Enter submits; the example chips fill the field and
 * submit in one click. The field stays enabled while a question runs but
 * the button is disabled, so a double submit cannot happen.
 */
export function AskForm({ initial, examples }: { initial: string; examples: string[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(askQuestionAction, {});
  const [question, setQuestion] = useState(initial);
  const formRef = useRef<HTMLFormElement>(null);
  const ready = question.trim().length >= 3 && !pending;
  const error = pending ? undefined : state.fieldErrors?.question;

  return (
    <ActionFeedback state={state} pending={pending}>
      <form ref={formRef} action={formAction} className="flex flex-col gap-4">
        <label htmlFor="question" className="text-sm font-medium text-[#292929]">
          Ask about the transactions
        </label>
        <div className={`flex h-14 items-center gap-2 rounded-lg border bg-white pl-4 pr-2 shadow-xs transition-colors focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-100 ${error ? 'border-error-500' : 'border-[#DCDCDC]'}`}>
          <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-[#7C7C7C]" aria-hidden />
          <input
            id="question"
            name="question"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Which company had the largest outflows last week, and to whom?"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'question-error' : 'question-hint'}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-[#292929] placeholder:text-[#BDBDBD] focus:outline-none"
          />
          <button type="submit" disabled={!ready} aria-busy={pending} className="inline-flex h-10 shrink-0 items-center gap-2 rounded bg-brand-600 px-4 text-sm font-bold text-[#FDFDFD] transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50">
            {pending ? 'Working…' : 'Ask'}
            {pending ? null : <ArrowRightIcon className="h-4 w-4" aria-hidden />}
          </button>
        </div>
        {error ? (
          <p id="question-error" role="alert" className="text-sm text-error-600">
            {error}
          </p>
        ) : (
          <p id="question-hint" className="text-sm text-[#7C7C7C]" aria-live="polite">
            {pending ? 'Planning the filter, running it against the register and checking every citation. A few seconds.' : 'Company, type, category, dates and references are understood. Press Enter to ask.'}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-[#7C7C7C]">Try</span>
          {examples.map((e) => (
            <button
              key={e}
              type="button"
              disabled={pending}
              onClick={() => {
                setQuestion(e);
                requestAnimationFrame(() => formRef.current?.requestSubmit());
              }}
              className="h-9 cursor-pointer rounded-[80px] border border-[#DCDCDC] bg-white px-3 text-sm text-[#292929] transition-colors hover:border-[#BDBDBD] hover:bg-[#F6F6F6] disabled:opacity-50"
            >
              {e}
            </button>
          ))}
        </div>
      </form>
    </ActionFeedback>
  );
}
