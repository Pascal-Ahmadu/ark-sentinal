import { NextResponse, type NextRequest } from 'next/server';
import { SYSTEM_SESSION } from '@/lib/app/contract';
import { getServices } from '@/lib/server/context';

/**
 * Automated inbox integration. Any forwarder that can POST an email delivers
 * here: Cloudflare Email Routing (an Email Worker forwards the raw message),
 * a Gmail/Outlook rule through Zapier or Make, or a cron that pulls an IMAP
 * mailbox and posts the batch. The body is either the raw RFC 822 message
 * (one email), an mbox batch, or JSON { fileName, content }.
 *
 * Authentication: `Authorization: Bearer <INBOX_WEBHOOK_SECRET>`. Imports run
 * as the system principal and are audited and idempotent like any upload.
 */
export async function POST(request: NextRequest) {
  const { app, env } = await getServices();
  if (!env.INBOX_WEBHOOK_SECRET) return NextResponse.json({ error: 'Inbox integration is not configured (INBOX_WEBHOOK_SECRET).' }, { status: 503 });
  const auth = request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !timingSafeEqual(token, env.INBOX_WEBHOOK_SECRET)) return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 });

  const type = request.headers.get('content-type') ?? '';
  let fileName = `inbox-${new Date().toISOString().replace(/[:.]/g, '-')}.mbox`;
  let content: string;
  if (type.includes('application/json')) {
    const body = (await request.json().catch(() => null)) as { fileName?: string; content?: string } | null;
    if (!body?.content) return NextResponse.json({ error: 'Expected JSON { fileName, content }.' }, { status: 400 });
    content = body.content;
    if (body.fileName) fileName = body.fileName;
  } else {
    content = await request.text();
    // A single RFC 822 message has no mbox envelope line; add one so the mbox reader accepts it.
    if (!content.startsWith('From ')) content = `From inbox@ark-sentinel ${new Date().toUTCString()}\n${content}`;
  }
  if (!content.trim()) return NextResponse.json({ error: 'Empty body.' }, { status: 400 });

  try {
    const report = await app.importNotifications(SYSTEM_SESSION, { fileName, content, format: fileName.endsWith('.csv') ? 'csv' : 'mbox' });
    return NextResponse.json({ runId: report.run.id, emailsRead: report.run.emailsRead, posted: report.run.posted, duplicates: report.run.duplicates, setAside: report.run.setAside, alertsRaised: report.alertsRaised });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Import failed.' }, { status: 422 });
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
