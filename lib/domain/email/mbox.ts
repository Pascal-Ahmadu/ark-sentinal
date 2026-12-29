/**
 * Minimal mbox reader. Messages are separated by a line starting with
 * "From " (the mbox envelope line); headers run until the first blank line;
 * folded headers (continuation lines starting with whitespace) are joined.
 * Bodies are decoded from quoted-printable or base64 when the export says so.
 */

import type { EmailMessage } from './message';
import { parseMailbox } from './message';

interface RawSection {
  headers: Map<string, string>;
  body: string;
}

function splitMessages(text: string): string[] {
  const normalised = text.replace(/\r\n/g, '\n');
  const parts: string[] = [];
  let current: string[] = [];
  for (const line of normalised.split('\n')) {
    if (line.startsWith('From ') && current.length > 0) {
      parts.push(current.join('\n'));
      current = [];
    }
    current.push(line);
  }
  if (current.length > 0) parts.push(current.join('\n'));
  return parts.filter((p) => p.trim().length > 0);
}

function parseSection(raw: string): RawSection {
  const lines = raw.split('\n');
  // Drop the envelope line.
  if (lines[0]?.startsWith('From ')) lines.shift();
  const headers = new Map<string, string>();
  let i = 0;
  let lastKey: string | null = null;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line === '') {
      i++;
      break;
    }
    if (/^\s/.test(line) && lastKey) {
      headers.set(lastKey, `${headers.get(lastKey) ?? ''} ${line.trim()}`);
      continue;
    }
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    lastKey = line.slice(0, colon).trim().toLowerCase();
    headers.set(lastKey, line.slice(colon + 1).trim());
  }
  const body = lines.slice(i).join('\n').replace(/\n+$/, '\n');
  return { headers, body };
}

function decodeQuotedPrintable(text: string): string {
  const bytes: number[] = [];
  const unfolded = text.replace(/=\r?\n/g, '');
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...new TextEncoder().encode(ch));
    }
  }
  return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
}

function decodeBase64(text: string): string {
  const clean = text.replace(/\s+/g, '');
  try {
    const bin = atob(clean);
    return new TextDecoder('utf-8').decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return text;
  }
}

function decodeBody(body: string, encoding: string | undefined): string {
  const enc = (encoding ?? '').toLowerCase();
  if (enc === 'quoted-printable') return decodeQuotedPrintable(body);
  if (enc === 'base64') return decodeBase64(body);
  return body;
}

export function parseMbox(text: string): EmailMessage[] {
  return splitMessages(text).map((raw) => {
    const { headers, body } = parseSection(raw);
    const from = parseMailbox(headers.get('from') ?? '');
    const to = parseMailbox(headers.get('to') ?? '');
    return {
      messageId: (headers.get('message-id') ?? '').trim(),
      fromName: from.name,
      fromAddress: from.address,
      toAddress: to.address,
      date: headers.get('date') ?? '',
      subject: headers.get('subject') ?? '',
      contentType: (headers.get('content-type') ?? 'text/plain').split(';')[0].trim().toLowerCase(),
      body: decodeBody(body, headers.get('content-transfer-encoding')),
    };
  });
}
