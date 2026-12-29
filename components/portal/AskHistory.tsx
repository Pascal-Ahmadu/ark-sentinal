'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChatBubbleLeftRightIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

export interface HistoryItem {
  id: string;
  prompt: string;
  /** Pre-formatted "29 Dec 2026, 12:49 WAT". */
  when: string;
  href: string;
  /** One-line result, e.g. the answer headline. */
  summary: string;
}

/** A "View history" button that opens the person's recent questions in a modal; picking one reopens its answer. */
export function AskHistoryButton({ items, currentId }: { items: HistoryItem[]; currentId: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-9 items-center gap-2 rounded bg-[#F1F1F1] px-3 text-sm text-[#292929] transition-colors hover:bg-[#E5E5E5]">
        <ClockIcon className="h-4 w-4" aria-hidden />
        View history
      </button>
      <Modal open={open} onClose={() => setOpen(false)} icon={ClockIcon} title="Your recent questions" description="Newest first. Open one to see its answer again." width={560} actions={<Button type="button" variant="secondary" size="md" onClick={() => setOpen(false)}>Close</Button>}>
        {items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-[#7C7C7C]">
            <ChatBubbleLeftRightIcon className="h-5 w-5" aria-hidden /> Nothing asked yet.
          </p>
        ) : (
          <ul className="flex w-full min-w-0 flex-col gap-0.5">
            {items.map((h) => (
              <li key={h.id}>
                <Link href={h.href} onClick={() => setOpen(false)} aria-current={currentId === h.id ? 'page' : undefined} className={`block rounded-lg px-3 py-2.5 transition-colors hover:bg-[#F6F6F6] ${currentId === h.id ? 'bg-[#F6F6F6]' : ''}`}>
                  <span className="block truncate text-sm font-medium text-[#292929]">{h.prompt}</span>
                  <span className="block truncate text-xs text-[#7C7C7C]">
                    {h.summary} · {h.when}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}
