/**
 * Per-request composition root for the Next.js adapter. Builds the Store,
 * MonitoringApp, AuthService and the intelligence service over the Cloudflare
 * D1 binding once per request (React cache) so every server component and
 * action shares them.
 */

import 'server-only';
import { cache } from 'react';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createAnthropic, readModelConfig } from '@/lib/ai/client';
import { createIntelligence, type Intelligence } from '@/lib/ai/service';
import type { MonitoringApp } from '@/lib/app/contract';
import { createMonitoringApp } from '@/lib/app/monitoring-app';
import type { Store } from '@/lib/app/ports';
import { randomIds, systemClock } from '@/lib/app/runtime';
import { hashPassword } from '@/lib/auth/password';
import { type AuthService, createAuthService } from '@/lib/auth/session';
import { createD1Store } from '@/lib/db/d1';
import { createEmailNotifier } from '@/lib/notify/email';
import { readServerEnv, type ServerEnv } from './env';

export interface Services {
  store: Store;
  app: MonitoringApp;
  auth: AuthService;
  intelligence: Intelligence;
  env: ServerEnv;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

/** 14 characters from an unambiguous alphabet plus a symbol, so it passes the 8-character minimum comfortably. */
function temporaryPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return `${[...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('')}!`;
}

export const getServices = cache(async (): Promise<Services> => {
  const { env: cfEnv } = await getCloudflareContext({ async: true });
  const env = await readServerEnv();
  const store = createD1Store(cfEnv.DB);
  const app = createMonitoringApp({ store, clock: systemClock, ids: randomIds, notifier: createEmailNotifier(env), hashPassword, randomPassword: temporaryPassword });
  const model = readModelConfig(env);
  return {
    store,
    app,
    auth: createAuthService({ store, clock: systemClock }),
    intelligence: createIntelligence({ app, store, client: createAnthropic(model), model: model.model }),
    env,
  };
});
