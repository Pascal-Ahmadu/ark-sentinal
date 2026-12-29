import { beforeEach, describe, expect, it } from 'vitest';
import { createAuthService, type AuthService, type LoginResult } from '@/lib/auth/session';

/** Narrows a login result to the success shape, failing loudly otherwise. */
const ok = (r: Awaited<ReturnType<AuthService['login']>>): LoginResult => {
  if (!r.ok) throw new Error(`login failed: ${r.reason}`);
  return r;
};
import { createInMemoryStore, FixedClock } from '../support/in-memory-store';

const NOW = '2026-12-23T12:00:00Z';

let auth: AuthService;
let clock: FixedClock;
let store: ReturnType<typeof createInMemoryStore>;

beforeEach(async () => {
  store = createInMemoryStore();
  clock = new FixedClock(NOW);
  auth = createAuthService({ store, clock, ttlHours: 12, randomToken: () => 'fixed-token' });
  await store.users.insert({ id: 'u-inv-a', email: 'investor.a@test', name: 'Investor A', role: 'manager', partyId: 'inv-a' });
  await auth.setPassword('u-inv-a', 'InvestorA!2026');
});

describe('login', () => {
  it('returns a token and a role-scoped session for valid credentials', async () => {
    const result = ok(await auth.login('investor.a@test', 'InvestorA!2026'));
    expect(result.token).toBe('fixed-token');
    expect(result.session).toEqual({ userId: 'u-inv-a', role: 'manager', partyId: 'inv-a' });
    expect(result.expiresAt).toBe('2026-12-24T00:00:00.000Z');
  });

  it('is case- and whitespace-insensitive on email', async () => {
    expect((await auth.login('  Investor.A@TEST ', 'InvestorA!2026')).ok).toBe(true);
  });

  it('returns null for a wrong password', async () => {
    expect(await auth.login('investor.a@test', 'wrong-password')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('returns null for an unknown email without throwing', async () => {
    expect(await auth.login('nobody@test', 'InvestorA!2026')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('never stores the raw token, only its hash', async () => {
    await auth.login('investor.a@test', 'InvestorA!2026');
    const rows = await store.sessions.all();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).not.toBe('fixed-token');
    expect(rows[0].id).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('login throttling', () => {
  it('locks the email after five failures inside the window and lifts the lock afterwards', async () => {
    for (let i = 0; i < 4; i++) expect(await auth.login('investor.a@test', 'wrong')).toEqual({ ok: false, reason: 'invalid' });
    const fifth = await auth.login('investor.a@test', 'wrong');
    expect(fifth).toEqual({ ok: false, reason: 'locked', retryAt: '2026-12-23T12:15:00.000Z' });
    // Even the right password is refused while locked.
    expect((await auth.login('investor.a@test', 'InvestorA!2026')).ok).toBe(false);
    clock.set('2026-12-23T12:16:00Z');
    expect((await auth.login('investor.a@test', 'InvestorA!2026')).ok).toBe(true);
    // A success clears the counter.
    expect((await store.loginAttempts.get('investor.a@test'))?.failures).toBe(0);
  });

  it('counts failures per email, so one account cannot lock another', async () => {
    for (let i = 0; i < 5; i++) await auth.login('investor.a@test', 'wrong');
    expect(await auth.login('nobody@test', 'wrong')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('starts a fresh window once the old failures are stale', async () => {
    for (let i = 0; i < 4; i++) await auth.login('investor.a@test', 'wrong');
    clock.set('2026-12-23T12:20:00Z');
    expect(await auth.login('investor.a@test', 'wrong')).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('authenticate', () => {
  it('resolves a live token to its session', async () => {
    const { token } = ok(await auth.login('investor.a@test', 'InvestorA!2026'));
    expect(await auth.authenticate(token)).toEqual({ userId: 'u-inv-a', role: 'manager', partyId: 'inv-a' });
  });

  it('rejects garbage, empty and missing tokens', async () => {
    expect(await auth.authenticate('not-a-token')).toBeNull();
    expect(await auth.authenticate('')).toBeNull();
    expect(await auth.authenticate(null)).toBeNull();
    expect(await auth.authenticate(undefined)).toBeNull();
  });

  it('rejects an expired session', async () => {
    const { token } = ok(await auth.login('investor.a@test', 'InvestorA!2026'));
    clock.set('2026-12-24T00:00:00.000Z');
    expect(await auth.authenticate(token)).toBeNull();
  });

  it('still accepts a session one second before expiry', async () => {
    const { token } = ok(await auth.login('investor.a@test', 'InvestorA!2026'));
    clock.set('2026-12-23T23:59:59.000Z');
    expect(await auth.authenticate(token)).not.toBeNull();
  });
});

describe('logout', () => {
  it('invalidates the token immediately', async () => {
    const { token } = ok(await auth.login('investor.a@test', 'InvestorA!2026'));
    await auth.logout(token);
    expect(await auth.authenticate(token)).toBeNull();
  });

  it('is a no-op for unknown tokens', async () => {
    await expect(auth.logout('unknown')).resolves.toBeUndefined();
  });
});

describe('setPassword', () => {
  it('replaces an existing password', async () => {
    await auth.setPassword('u-inv-a', 'NewPassword!2027');
    expect((await auth.login('investor.a@test', 'InvestorA!2026')).ok).toBe(false);
    expect((await auth.login('investor.a@test', 'NewPassword!2027')).ok).toBe(true);
  });
});

describe('revokeOtherSessions', () => {
  it('expires every other live session of the user and keeps the current one', async () => {
    let n = 0;
    const multi = createAuthService({ store, clock, ttlHours: 12, randomToken: () => `token-${++n}` });
    const a = ok(await multi.login('investor.a@test', 'InvestorA!2026'));
    const b = ok(await multi.login('investor.a@test', 'InvestorA!2026'));
    const c = ok(await multi.login('investor.a@test', 'InvestorA!2026'));
    expect(await multi.revokeOtherSessions('u-inv-a', b.token)).toBe(2);
    expect(await multi.authenticate(a.token)).toBeNull();
    expect(await multi.authenticate(b.token)).not.toBeNull();
    expect(await multi.authenticate(c.token)).toBeNull();
  });

  it('does nothing for a user with no other sessions', async () => {
    const result = ok(await auth.login('investor.a@test', 'InvestorA!2026'));
    expect(await auth.revokeOtherSessions('u-inv-a', result.token)).toBe(0);
    expect(await auth.authenticate(result.token)).not.toBeNull();
  });
});
