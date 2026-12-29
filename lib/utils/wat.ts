/**
 * West Africa Time (UTC+01:00, no daylight saving) for <input type="datetime-local">,
 * which carries no zone of its own. Officers enter bank times as printed, in WAT.
 */

const WAT_OFFSET_MS = 60 * 60_000;

/** ISO instant → "YYYY-MM-DDTHH:mm" in WAT, or '' when unreadable. */
export function isoToWatLocal(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms + WAT_OFFSET_MS).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm[:ss]" entered as WAT → ISO instant in UTC, or null when unreadable. */
export function watLocalToIso(local: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(local.trim());
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}:${m[3] ?? '00'}+01:00`);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}
