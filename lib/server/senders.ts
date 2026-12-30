/**
 * Optional sender allowlist for the automated inbox. When INBOX_ALLOWED_SENDERS
 * names domains, mail from anyone else is refused before it reaches the import
 * pipeline, so a stranger cannot fill the set-aside list. Unset, every sender
 * is accepted and unrecognised banks are set aside as before.
 */

export function parseAllowedSenders(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
}

/** The domain of a mailbox, from "Name <user@host>" or a bare address; '' when unreadable. */
export function senderDomain(from: string): string {
  const m = /@([A-Za-z0-9.-]+)/.exec(from);
  return m ? m[1].toLowerCase() : '';
}

/** True when the allowlist is empty or the sender's domain (or a parent domain) is on it. */
export function senderAllowed(from: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true;
  const domain = senderDomain(from);
  return allowed.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/** Every From header in a raw message or mbox batch that the allowlist refuses. */
export function refusedSenders(content: string, allowed: string[]): string[] {
  if (allowed.length === 0) return [];
  const froms = [...content.matchAll(/^From:\s*(.+)$/gim)].map((m) => m[1].trim());
  return [...new Set(froms.filter((f) => !senderAllowed(f, allowed)))];
}
