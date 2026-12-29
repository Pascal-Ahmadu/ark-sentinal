/**
 * RFC 4180 CSV reader for the raw email export (one row per email, quoted
 * multi-line bodies). No third-party parser: the format is small and the
 * edge cases (embedded quotes, newlines inside quotes, BOM) are handled here.
 */

import type { EmailMessage } from './message';
import { parseMailbox } from './message';

export function parseCsvRows(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

const REQUIRED = ['message-id', 'from', 'to', 'date', 'subject', 'content-type', 'body'] as const;

export class CsvFormatError extends Error {}

export function parseEmailCsv(text: string): EmailMessage[] {
  const rows = parseCsvRows(text);
  if (rows.length === 0) throw new CsvFormatError('The CSV file is empty.');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const index = new Map(header.map((h, i) => [h, i] as const));
  const missing = REQUIRED.filter((k) => !index.has(k));
  if (missing.length > 0) throw new CsvFormatError(`The CSV is missing the column(s): ${missing.join(', ')}.`);
  const col = (r: string[], key: (typeof REQUIRED)[number]) => r[index.get(key)!] ?? '';

  return rows.slice(1).map((r) => {
    const from = parseMailbox(col(r, 'from'));
    const to = parseMailbox(col(r, 'to'));
    return {
      messageId: col(r, 'message-id').trim(),
      fromName: from.name,
      fromAddress: from.address,
      toAddress: to.address,
      date: col(r, 'date').trim(),
      subject: col(r, 'subject').trim(),
      contentType: col(r, 'content-type').split(';')[0].trim().toLowerCase() || 'text/plain',
      body: col(r, 'body'),
    };
  });
}
