import type { ReactNode } from 'react';

/**
 * Tag per the design system's "Tag" spec: 18px pill (80px radius), 1px
 * border in the tone colour, pale fill, a 6px dot, 12/18 text in the tone
 * colour. Used for statuses, severities and the "Estimated" marker.
 */
export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'error' | 'info';

const tones: Record<Tone, { border: string; bg: string; text: string; dot: string }> = {
  neutral: { border: 'border-[#BDBDBD]', bg: 'bg-[#F6F6F6]', text: 'text-[#525252]', dot: 'bg-[#525252]' },
  brand: { border: 'border-[#8B5CF6]', bg: 'bg-[#F7F3FF]', text: 'text-[#8B5CF6]', dot: 'bg-[#8B5CF6]' },
  success: { border: 'border-[#10A957]', bg: 'bg-[#EFFEF5]', text: 'text-[#10A957]', dot: 'bg-[#10A957]' },
  warning: { border: 'border-[#FE9239]', bg: 'bg-[#FFF6EE]', text: 'text-[#D9731A]', dot: 'bg-[#FE9239]' },
  error: { border: 'border-[#FF5E5E]', bg: 'bg-[#FFF0F0]', text: 'text-[#FF5E5E]', dot: 'bg-[#FF5E5E]' },
  info: { border: 'border-[#1886FE]', bg: 'bg-[#EEF5FF]', text: 'text-[#1886FE]', dot: 'bg-[#1886FE]' },
};

export function Badge({ tone = 'neutral', children, className = '', dot = true }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  const t = tones[tone];
  return (
    <span className={`inline-flex h-[18px] items-center gap-1 whitespace-nowrap rounded-[80px] border px-2 text-xs leading-[18px] ${t.border} ${t.bg} ${t.text} ${className}`}>
      {dot ? <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} aria-hidden /> : null}
      {children}
    </span>
  );
}

/** Tone mapping for domain states so every page colours them the same way. */
export const toneFor = {
  alertStatus: { open: 'error', acknowledged: 'warning', resolved: 'success' } as const,
  severity: { low: 'neutral', medium: 'warning', high: 'error' } as const,
  direction: { credit: 'success', debit: 'neutral' } as const,
  importStatus: { completed: 'success', failed: 'error' } as const,
  statementLine: { matched: 'success', mismatched: 'warning', statement_only: 'error' } as const,
  reason: {
    duplicate: 'info',
    not_a_transaction: 'neutral',
    unreadable_amount: 'warning',
    failed_attempt: 'warning',
    unknown_account: 'error',
    missing_reference: 'warning',
    invalid_date: 'warning',
    unparseable: 'error',
  } as const,
};
