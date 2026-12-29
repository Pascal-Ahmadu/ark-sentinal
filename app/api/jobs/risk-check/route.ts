import { NextResponse, type NextRequest } from 'next/server';
import { SYSTEM_SESSION } from '@/lib/app/contract';
import { getServices } from '@/lib/server/context';

/**
 * Scheduled re-evaluation of the risk rules. The Worker's cron trigger
 * (see worker.ts and wrangler.jsonc) calls this nightly so conditions that
 * depend on the calendar, such as a loan instalment passing its grace
 * period, raise alerts without waiting for the next import. The same call
 * can be made by hand with the inbox secret.
 */
export async function POST(request: NextRequest) {
  const { app, env } = await getServices();
  if (!env.INBOX_WEBHOOK_SECRET) return NextResponse.json({ error: 'Scheduled jobs are not configured (INBOX_WEBHOOK_SECRET).' }, { status: 503 });
  const auth = request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !timingSafeEqual(token, env.INBOX_WEBHOOK_SECRET)) return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 });
  try {
    const result = await app.runRiskCheck(SYSTEM_SESSION);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Risk check failed.' }, { status: 500 });
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
