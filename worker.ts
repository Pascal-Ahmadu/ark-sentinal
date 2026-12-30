/**
 * The deployed Worker. OpenNext builds the Next.js request handler into
 * .open-next/worker.js; this file wraps it so the same Worker also takes
 * the two events a Next app cannot receive on its own:
 *
 * - `scheduled` (cron, see wrangler.jsonc `triggers`): re-runs the risk
 *   rules so time-based conditions fire without waiting for an import.
 * - `email` (Cloudflare Email Routing): a notification forwarded to the
 *   Worker's address is imported straight away through the same
 *   idempotent pipeline as an upload, no mailbox polling, no third party.
 *
 * Both call the app's own HTTP routes in-process with the inbox secret, so
 * authentication, auditing and error handling stay in one place.
 */

/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore built by `opennextjs-cloudflare build`; absent on a fresh checkout
import openNext from './.open-next/worker.js';
// @ts-ignore built by `opennextjs-cloudflare build`; absent on a fresh checkout
export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from './.open-next/worker.js';
/* eslint-enable @typescript-eslint/ban-ts-comment */

interface Env {
  INBOX_WEBHOOK_SECRET?: string;
  INBOX_ALLOWED_SENDERS?: string;
  [key: string]: unknown;
}

interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

/** Cloudflare's ForwardableEmailMessage, structurally. */
interface EmailMessage {
  readonly from: string;
  readonly to: string;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
}

const INTERNAL_ORIGIN = 'https://ark-sentinel.internal';

async function callApp(env: Env, ctx: Ctx, path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${env.INBOX_WEBHOOK_SECRET ?? ''}`);
  return openNext.fetch(new Request(`${INTERNAL_ORIGIN}${path}`, { ...init, headers }), env, ctx) as Promise<Response>;
}

const worker = {
  fetch: openNext.fetch as (request: Request, env: Env, ctx: Ctx) => Promise<Response>,

  async scheduled(_event: { cron: string; scheduledTime: number }, env: Env, ctx: Ctx): Promise<void> {
    const res = await callApp(env, ctx, '/api/jobs/risk-check', { method: 'POST' });
    console.log(JSON.stringify({ event: 'cron.risk_check', status: res.status, body: (await res.text()).slice(0, 300) }));
  },

  async email(message: EmailMessage, env: Env, ctx: Ctx): Promise<void> {
    if (!env.INBOX_WEBHOOK_SECRET) {
      message.setReject('Inbox integration is not configured.');
      return;
    }
    const allowed = (env.INBOX_ALLOWED_SENDERS ?? '').split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
    const domain = (/@([A-Za-z0-9.-]+)/.exec(message.from)?.[1] ?? '').toLowerCase();
    if (allowed.length > 0 && !allowed.some((d) => domain === d || domain.endsWith(`.${d}`))) {
      console.log(JSON.stringify({ event: 'email.refused', from: message.from }));
      message.setReject('Sender not allowed.');
      return;
    }
    const raw = await new Response(message.raw).text();
    const res = await callApp(env, ctx, '/api/ingest/email', { method: 'POST', headers: { 'content-type': 'message/rfc822' }, body: raw });
    console.log(JSON.stringify({ event: 'email.ingested', from: message.from, to: message.to, status: res.status, body: (await res.text()).slice(0, 300) }));
    if (res.status >= 500) message.setReject('The platform could not process this notification right now.');
  },
};

export default worker;
