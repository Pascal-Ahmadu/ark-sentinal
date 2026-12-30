'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from 'react';
import { BellAlertIcon } from '@heroicons/react/24/outline';
import { markNotificationsReadAction } from '@/app/(portal)/officer/intelligence-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { formatDateTime } from '@/lib/utils/format';

export interface PopupAlert {
  id: string;
  title: string;
  message: string;
  href: string;
  at: string;
}

const SEEN_KEY = 'ark_alert_popup_seen';
const POLL_MS = 60_000;

// Dismissed ids live in localStorage; useSyncExternalStore reads them without a
// set-state-in-effect, and renders nothing on the server so hydration matches.
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
};
const getSnapshot = (): string => {
  try {
    return localStorage.getItem(SEEN_KEY) ?? '[]';
  } catch {
    return '[]';
  }
};
const getServerSnapshot = (): string | null => null;
const writeSeen = (ids: Set<string>) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-200)));
  } catch {
    /* private window or storage blocked: the modal simply shows again next time */
  }
  listeners.forEach((cb) => cb());
};

/**
 * A modal that opens whenever a risk alert notification exists that this
 * person has not dismissed in this browser, so a new alert cannot be missed
 * behind the bell. Starts from the alerts the server rendered, then polls
 * for new ones every minute while the tab is open. "Dismiss" marks the
 * notifications read on the server and remembers the ids locally.
 */
export function AlertPopup({ initial }: { initial: PopupAlert[] }) {
  const [alerts, setAlerts] = useState<PopupAlert[]>(initial);
  const seenRaw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const seen = useMemo<Set<string> | null>(() => {
    if (seenRaw === null) return null;
    try {
      return new Set(JSON.parse(seenRaw) as string[]);
    } catch {
      return new Set();
    }
  }, [seenRaw]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch('/api/notifications?unread=1&kind=alert_raised', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { notifications: PopupAlert[] };
        if (!cancelled) setAlerts(data.notifications);
      } catch {
        /* offline or signed out: keep what we have */
      }
    };
    const timer = setInterval(poll, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const fresh = useMemo(() => (seen ? alerts.filter((a) => !seen.has(a.id)) : []), [alerts, seen]);
  if (fresh.length === 0) return null;

  const dismiss = () => {
    const next = new Set(seen);
    for (const a of fresh) next.add(a.id);
    writeSeen(next);
    const ids = fresh.map((a) => a.id);
    startTransition(() => {
      void markNotificationsReadAction(ids);
    });
  };

  return (
    <Modal
      open
      onClose={dismiss}
      icon={BellAlertIcon}
      iconTone="danger"
      title={fresh.length === 1 ? 'New risk alert' : `${fresh.length} new risk alerts`}
      description="Raised by the rules engine from the latest bank notifications. Open one to investigate, or dismiss to clear them from this pop-up; they stay in the bell and on the Alerts page."
      width={560}
      actions={
        <>
          <Button type="button" variant="secondary" size="md" onClick={dismiss} disabled={pending}>
            Dismiss
          </Button>
          <Link href={fresh[0].href} onClick={dismiss} className="inline-flex h-10 items-center justify-center rounded-lg border border-brand-600 bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">
            {fresh.length === 1 ? 'Open the alert' : 'Open the latest'}
          </Link>
        </>
      }
    >
      <ul className="-mx-1 max-h-[360px] overflow-y-auto">
        {fresh.slice(0, 8).map((a) => (
          <li key={a.id}>
            <Link href={a.href} onClick={dismiss} className="block rounded-lg px-3 py-2.5 hover:bg-[#F6F6F6]">
              <span className="flex items-center gap-2">
                <Badge tone="error">Alert</Badge>
                <span className="truncate text-sm font-medium text-[#292929]">{a.title}</span>
              </span>
              <span className="mt-1 block text-sm text-[#525252]">{a.message}</span>
              <span className="block text-xs text-[#7C7C7C]">{formatDateTime(a.at)}</span>
            </Link>
          </li>
        ))}
        {fresh.length > 8 ? <li className="px-3 py-2 text-xs text-[#7C7C7C]">and {fresh.length - 8} more on the Alerts page</li> : null}
      </ul>
    </Modal>
  );
}
