'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowDownIcon } from '@heroicons/react/20/solid';

export type SortDir = 'asc' | 'desc';

/**
 * Clickable column header that sorts the table through the URL: the first
 * click sorts ascending, the next flips it, and the page resets to 1. Every
 * other query value is kept, so filters, tabs and search survive a sort.
 * Per the table spec the header carries one 16px arrow in #525252; it points
 * down for descending, up for ascending, and sits faint on inactive columns.
 */
export function SortHeader({ columnKey, children, align = 'left' }: { columnKey: string; children: ReactNode; align?: 'left' | 'right' }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const activeKey = params.get('sort');
  const dir: SortDir = params.get('dir') === 'desc' ? 'desc' : 'asc';
  const active = activeKey === columnKey;
  const nextDir: SortDir = active && dir === 'asc' ? 'desc' : 'asc';

  const next = new URLSearchParams(params.toString());
  next.set('sort', columnKey);
  next.set('dir', nextDir);
  next.delete('page');
  const href = `${pathname}?${next.toString()}`;

  return (
    <Link
      href={href}
      scroll={false}
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
      aria-label={`Sort by ${typeof children === 'string' ? children : columnKey}, ${nextDir === 'asc' ? 'ascending' : 'descending'}`}
      className={`group inline-flex items-center gap-1 rounded hover:text-[#292929] ${align === 'right' ? 'flex-row-reverse' : ''} ${active ? 'text-[#292929]' : ''}`}
    >
      {children}
      <ArrowDownIcon className={`h-4 w-4 shrink-0 transition-transform ${active && dir === 'asc' ? 'rotate-180' : ''} ${active ? 'text-[#525252]' : 'text-[#BDBDBD] group-hover:text-[#525252]'}`} aria-hidden />
    </Link>
  );
}
