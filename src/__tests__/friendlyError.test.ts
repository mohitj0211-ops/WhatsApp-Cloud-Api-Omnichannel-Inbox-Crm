import { byStatus, connectorError, friendlySso, NETWORK } from '@/lib/friendlyError';

describe('plain-language errors', () => {
  it('sign-in: the cases seen on the partner panels', () => {
    expect(friendlySso(403, undefined, 'captcha failed', '/auth/forgot-password')).toMatch(/security check/);
    expect(friendlySso(401, 'A404', undefined, '/auth/login')).toMatch(/No WA Starbuz account uses this email/);
    expect(friendlySso(400, undefined, 'P404 Profile Missing', '/auth/forgot-password')).toMatch(/No WA Starbuz account/);
    expect(friendlySso(401, undefined, undefined, '/auth/login')).toMatch(/Wrong email or password/);
    expect(friendlySso(403, undefined, undefined, '/auth/login')).toMatch(/can't sign in here right now/);
    expect(friendlySso(401, 'A403', 'Account access revoked', '/me')).toMatch(/switched off/);
    expect(friendlySso(429, undefined, undefined, '/auth/login')).toMatch(/Too many tries/);
    expect(friendlySso(400, undefined, 'Invalid OTP', '/auth/2fa')).toMatch(/code is not right/);
    expect(friendlySso(undefined, undefined, 'Failed to fetch', '/auth/login')).toBe(NETWORK);
    expect(friendlySso(502, undefined, '<html>Bad gateway</html>', '/auth/login')).toMatch(/sign-in service/);
  });

  it('never shows a bare status', () => {
    for (const s of [0, 400, 401, 402, 403, 404, 408, 409, 413, 418, 422, 429, 500, 502, 503]) expect(byStatus(s)).not.toMatch(/\(\d{3}\)|Request failed/);
  });

  it('connector: own message, then shared, then by status', () => {
    expect(connectorError(400, 'not_published', { not_published: 'Publish first.' }, 'bots')).toBe('Publish first.');
    expect(connectorError(403, 'origin_not_allowed', {}, 'bots')).toMatch(/Update the app/);
    expect(connectorError(503, 'weird_code', {}, 'bots')).toMatch(/server had a problem \(bots\)/);
  });
});
