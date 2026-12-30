/**
 * Server-side configuration, read in one place. On Cloudflare the values are
 * Worker secrets/vars (wrangler secret put, or .dev.vars locally); in Node
 * they come from process.env. Nothing here is ever sent to the browser.
 */

import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';

export interface ServerEnv {
  ANTHROPIC_API_KEY?: string;
  AI_MODEL?: string;
  INBOX_WEBHOOK_SECRET?: string;
  /** Comma-separated sender domains the inbox accepts; empty means any sender (unrecognised banks are set aside anyway). */
  INBOX_ALLOWED_SENDERS?: string;
  RESEND_API_KEY?: string;
  ALERT_EMAIL_FROM?: string;
  APP_BASE_URL?: string;
}

const KEYS: (keyof ServerEnv)[] = ['ANTHROPIC_API_KEY', 'AI_MODEL', 'INBOX_WEBHOOK_SECRET', 'INBOX_ALLOWED_SENDERS', 'RESEND_API_KEY', 'ALERT_EMAIL_FROM', 'APP_BASE_URL'];

export async function readServerEnv(): Promise<ServerEnv> {
  let cf: Record<string, unknown> = {};
  try {
    cf = (await getCloudflareContext({ async: true })).env as unknown as Record<string, unknown>;
  } catch {
    cf = {};
  }
  const out: ServerEnv = {};
  for (const k of KEYS) {
    const v = cf[k] ?? process.env[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}
