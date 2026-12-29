/**
 * The one shape every export format is read into. Both the .mbox and the
 * .csv export carry the same emails; the extractor only ever sees this.
 */

export interface EmailMessage {
  messageId: string;
  fromName: string;
  fromAddress: string;
  toAddress: string;
  /** Raw Date header as exported. */
  date: string;
  subject: string;
  contentType: string;
  /** Verbatim body (HTML or text). */
  body: string;
}

/** "Bank A Alerts <alerts@bank-a.example>" → { name, address }. */
export function parseMailbox(value: string): { name: string; address: string } {
  const trimmed = value.trim();
  const angle = trimmed.match(/^(.*?)\s*<([^>]+)>\s*$/);
  if (angle) return { name: angle[1].replace(/^"|"$/g, '').trim(), address: angle[2].trim().toLowerCase() };
  return { name: '', address: trimmed.toLowerCase() };
}

/** RFC 2822 date → ISO 8601 UTC, or null when unreadable. */
export function headerDateToIso(value: string): string | null {
  const ms = Date.parse(value.trim());
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** Strips a leading "Fwd:" / "FW:" / "Re:" chain from a subject. */
export function stripForwardPrefix(subject: string): string {
  return subject.replace(/^\s*((fwd?|re)\s*:\s*)+/i, '').trim();
}

/** SHA-256 hex of a string, via Web Crypto so it runs on Workers, Node and the test runner. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
