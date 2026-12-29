'use client';

import { useActionState, useRef, useState } from 'react';
import { ArrowUpIcon } from '@heroicons/react/20/solid';
import { askQuestionAction } from '@/app/(portal)/officer/intelligence-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import type { ActionState } from '@/lib/server/actions';

/**
 * The chat composer. "hero" is the large centred field of a new chat with
 * suggestion chips beneath it; "composer" is the compact bar pinned under a
 * transcript. Enter submits; chips fill the field and submit in one click.
 * The button is disabled while a question runs, so a double submit cannot
 * happen.
 */
export function AskForm({ initial, examples, variant = 'hero' }: { initial: string; examples: string[]; variant?: 'hero' | 'composer' }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(askQuestionAction, {});
  const [question, setQuestion] = useState(initial);
  const formRef = useRef<HTMLFormElement>(null);
  const ready = question.trim().length >= 3 && !pending;
  const error = pending ? undefined : state.fieldErrors?.question;
  const hero = variant === 'hero';

  return (
    <ActionFeedback state={state} pending={pending}>
      <form ref={formRef} action={formAction} className="flex w-full flex-col gap-3">
        <label htmlFor="question" className="sr-only">
          Ask about the transactions
        </label>
        <div className={`flex items-end gap-2 rounded-2xl border bg-white shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08),0_4px_6px_-2px_rgba(36,36,36,0.03)] transition-colors focus-within:border-[#292929] ${hero ? 'p-3 pl-5' : 'p-2 pl-4'} ${error ? 'border-error-500' : 'border-[#DCDCDC]'}`}>
          <textarea
            id="question"
            name="question"
            rows={hero ? 2 : 1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (ready) formRef.current?.requestSubmit();
              }
            }}
            placeholder={hero ? 'Ask anything about the register, for example “largest outflows for Horizon last week”' : 'Ask a follow-up…'}
            autoComplete="off"
            maxLength={500}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'question-error' : 'question-hint'}
            className={`min-w-0 flex-1 resize-none bg-transparent text-[#292929] placeholder:text-[#BDBDBD] focus:outline-none ${hero ? 'py-2 text-lg leading-7' : 'py-2 text-base leading-6'}`}
          />
          <button type="submit" disabled={!ready} aria-busy={pending} aria-label={pending ? 'Working' : 'Ask'} className={`grid shrink-0 place-items-center rounded-full bg-brand-600 text-[#FDFDFD] transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-[#DCDCDC] ${hero ? 'h-11 w-11' : 'h-10 w-10'}`}>
            {pending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden /> : <ArrowUpIcon className="h-5 w-5" aria-hidden />}
          </button>
        </div>
        {error ? (
          <p id="question-error" role="alert" className="px-1 text-sm text-error-600">
            {error}
          </p>
        ) : (
          <p id="question-hint" className="px-1 text-xs text-[#7C7C7C]" aria-live="polite">
            {pending ? 'Planning the filter, running it against the register and checking every citation…' : hero ? 'Company, type, category, dates and references are understood. Enter to ask, Shift+Enter for a new line.' : 'Enter to ask. Every answer is checked against the register.'}
          </p>
        )}
        {hero ? (
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {examples.map((e) => (
              <button
                key={e}
                type="button"
                disabled={pending}
                onClick={() => {
                  setQuestion(e);
                  requestAnimationFrame(() => formRef.current?.requestSubmit());
                }}
                className="h-9 cursor-pointer rounded-[80px] border border-[#DCDCDC] bg-white px-3.5 text-sm text-[#525252] transition-colors hover:border-[#BDBDBD] hover:bg-[#F6F6F6] hover:text-[#292929] disabled:opacity-50"
              >
                {e}
              </button>
            ))}
          </div>
        ) : null}
      </form>
    </ActionFeedback>
  );
}
