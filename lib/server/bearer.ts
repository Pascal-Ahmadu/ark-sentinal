/**
 * Bearer-secret check for the machine endpoints (inbox webhook, scheduled
 * jobs). Constant-time comparison so a wrong secret takes the same time
 * whatever its first differing byte.
 */
export function bearerMatches(request: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const auth = request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return false;
  const enc = new TextEncoder();
  const x = enc.encode(token);
  const y = enc.encode(secret);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
