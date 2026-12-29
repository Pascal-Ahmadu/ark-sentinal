/**
 * Email delivery for high-severity alerts through Resend's HTTP API (works
 * on Cloudflare Workers with plain fetch). Configured with RESEND_API_KEY and
 * ALERT_EMAIL_FROM; without them, delivery is logged and skipped, and alerts
 * still reach users in-app.
 */

import type { Notifier } from '@/lib/app/monitoring-app';

export function createEmailNotifier(env: { RESEND_API_KEY?: string; ALERT_EMAIL_FROM?: string; APP_BASE_URL?: string }): Notifier | undefined {
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL_FROM) return undefined;
  const { RESEND_API_KEY, ALERT_EMAIL_FROM, APP_BASE_URL } = env;
  return {
    async send({ to, subject, text }) {
      const body = APP_BASE_URL ? `${text}\n\n${APP_BASE_URL}` : text;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: ALERT_EMAIL_FROM, to, subject, text: body }),
      });
      if (!res.ok) console.error(JSON.stringify({ event: 'email.failed', status: res.status, subject }));
    },
  };
}
