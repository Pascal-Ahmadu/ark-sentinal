/**
 * Email + password login and server-side sessions over the Store port.
 * The bearer token is random and only its SHA-256 is persisted, so a leaked
 * sessions table cannot be replayed.
 */

import type { Clock, Store } from '@/lib/app/ports';
import type { Session } from '@/lib/domain/types';
import { hashPassword, verifyPassword } from './password';

export interface AuthDeps {
  store: Pick<Store, 'users' | 'credentials' | 'sessions' | 'loginAttempts'>;
  clock: Clock;
  /** Session lifetime. Default 12 hours. */
  ttlHours?: number;
  /** Failed attempts allowed per email inside `windowMinutes` before a `lockMinutes` lock. Defaults 5 / 15 / 15. */
  throttle?: { maxFailures?: number; windowMinutes?: number; lockMinutes?: number };
  /** Injected for tests; defaults to 32 random bytes, base64url. */
  randomToken?: () => string;
}

export interface LoginResult {
  ok: true;
  token: string;
  session: Session;
  expiresAt: string;
}

/** Why a login did not produce a session. `locked` carries when the next attempt may be made. */
export type LoginFailure = { ok: false; reason: 'invalid' } | { ok: false; reason: 'locked'; retryAt: string };

export interface AuthService {
  login(email: string, password: string): Promise<LoginResult | LoginFailure>;
  authenticate(token: string | null | undefined): Promise<Session | null>;
  logout(token: string): Promise<void>;
  setPassword(userId: string, password: string): Promise<void>;
  /** Expires every session of the user except the one holding `keepToken` (e.g. after a password change). */
  revokeOtherSessions(userId: string, keepToken: string | null | undefined): Promise<number>;
}

const DEFAULT_TTL_HOURS = 12;

/** A valid hash of an unguessable value, verified against when the email is unknown so timing does not reveal account existence. */
const DUMMY_HASH_PROMISE = hashPassword(crypto.randomUUID() + crypto.randomUUID());

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function defaultRandomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function tokenId(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export function createAuthService({ store, clock, ttlHours = DEFAULT_TTL_HOURS, randomToken = defaultRandomToken, throttle = {} }: AuthDeps): AuthService {
  const maxFailures = throttle.maxFailures ?? 5;
  const windowMs = (throttle.windowMinutes ?? 15) * 60_000;
  const lockMs = (throttle.lockMinutes ?? 15) * 60_000;

  /** Counts a failure for the email; returns the lock time if this one tipped it over. */
  const recordFailure = async (key: string): Promise<string | null> => {
    const now = clock.now();
    const row = await store.loginAttempts.get(key);
    const inWindow = row && Date.parse(now) - Date.parse(row.firstFailureAt) < windowMs;
    const failures = inWindow ? row.failures + 1 : 1;
    const lockedUntil = failures >= maxFailures ? new Date(Date.parse(now) + lockMs).toISOString() : null;
    const next = { failures, firstFailureAt: inWindow ? row.firstFailureAt : now, lockedUntil };
    if (row) await store.loginAttempts.update(key, next);
    else await store.loginAttempts.insert({ id: key, ...next });
    return lockedUntil;
  };

  return {
    async login(email, password) {
      const key = normaliseEmail(email);
      const attempt = await store.loginAttempts.get(key);
      if (attempt?.lockedUntil && attempt.lockedUntil > clock.now()) return { ok: false, reason: 'locked', retryAt: attempt.lockedUntil };

      const [user] = await store.users.where({ email: key });
      const credential = user ? await store.credentials.get(user.id) : null;
      const storedHash = credential?.passwordHash ?? (await DUMMY_HASH_PROMISE);
      const ok = await verifyPassword(password, storedHash);
      if (!user || !credential || !ok) {
        const lockedUntil = await recordFailure(key);
        return lockedUntil ? { ok: false, reason: 'locked', retryAt: lockedUntil } : { ok: false, reason: 'invalid' };
      }
      if (attempt && attempt.failures > 0) await store.loginAttempts.update(key, { failures: 0, firstFailureAt: clock.now(), lockedUntil: null });

      const token = randomToken();
      const now = clock.now();
      const expiresAt = new Date(Date.parse(now) + ttlHours * 3_600_000).toISOString();
      await store.sessions.insert({ id: await tokenId(token), userId: user.id, createdAt: now, expiresAt });
      return { ok: true, token, session: { userId: user.id, role: user.role, partyId: user.partyId }, expiresAt };
    },

    async authenticate(token) {
      if (!token) return null;
      const row = await store.sessions.get(await tokenId(token));
      if (!row || row.expiresAt <= clock.now()) return null;
      const user = await store.users.get(row.userId);
      if (!user) return null;
      return { userId: user.id, role: user.role, partyId: user.partyId };
    },

    async logout(token) {
      const id = await tokenId(token);
      // Expire rather than delete: the Table port has no delete, and an expired row is inert.
      if (await store.sessions.get(id)) await store.sessions.update(id, { expiresAt: clock.now() });
    },

    async setPassword(userId, password) {
      const passwordHash = await hashPassword(password);
      if (await store.credentials.get(userId)) await store.credentials.update(userId, { passwordHash });
      else await store.credentials.insert({ id: userId, passwordHash });
    },

    async revokeOtherSessions(userId, keepToken) {
      const keep = keepToken ? await tokenId(keepToken) : null;
      const now = clock.now();
      const live = (await store.sessions.where({ userId })).filter((row) => row.id !== keep && row.expiresAt > now);
      await Promise.all(live.map((row) => store.sessions.update(row.id, { expiresAt: now })));
      return live.length;
    },
  };
}
